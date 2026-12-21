import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { nextSequenceNumber } from '../../utils/sequence';
import { positiveMoneySchema } from '@motorledger/shared';

export const refurbishmentsRouter = Router();
refurbishmentsRouter.use(requireAuth);

const createRefurbSchema = z
  .object({
    vehicleId: z.string().min(1),
    category: z.enum(['Colour / Paint', 'Mechanic', 'A/C', 'Accessories', 'Tyres']),
    amount: positiveMoneySchema,
    entryDate: z.string().min(1),
    isOutsideRepair: z.boolean().default(false),
    externalWorkshop: z.string().optional(),
    externalMechanicName: z.string().optional(),
    externalMechanicPhone: z.string().optional(),
    description: z.string().min(1),
    paymentMode: z.enum(['Cash', 'Cheque']),
    bankName: z.string().optional(),
  })
  .superRefine((val, ctx) => {
    if (val.paymentMode === 'Cheque' && (!val.bankName || val.bankName.trim().length < 2)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['bankName'],
        message: 'Bank name is required when payment mode is Cheque',
      });
    }
  });

refurbishmentsRouter.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 12));
    const vehicleId = typeof req.query.vehicleId === 'string' && req.query.vehicleId ? req.query.vehicleId : undefined;
    const category = typeof req.query.category === 'string' && req.query.category !== 'all' && req.query.category ? req.query.category : undefined;
    const repairType = typeof req.query.repairType === 'string' ? req.query.repairType : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const where = {
      isDeleted: false,
      ...(vehicleId ? { vehicleId } : {}),
      ...(category ? { category } : {}),
      ...(repairType === 'in_house' ? { isOutsideRepair: false } : repairType === 'outside' ? { isOutsideRepair: true } : {}),
      ...(search
        ? {
            OR: [
              { voucherNo: { contains: search, mode: 'insensitive' as const } },
              { description: { contains: search, mode: 'insensitive' as const } },
              { externalWorkshop: { contains: search, mode: 'insensitive' as const } },
              { vehicle: { carNumber: { contains: search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [total, entries] = await Promise.all([
      prisma.refurbishmentEntry.count({ where }),
      prisma.refurbishmentEntry.findMany({
        where,
        include: {
          vehicle: {
            select: { id: true, carNumber: true, make: true, model: true, stage: true },
          },
        },
        orderBy: { entryDate: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    res.json({
      entries: entries.map((e) => ({ ...e, amount: Number(e.amount) })),
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (err) {
    next(err);
  }
});

refurbishmentsRouter.post('/', validateBody(createRefurbSchema), async (req, res, next) => {
  try {
    const data = req.body;
    const entry = await prisma.$transaction(async (tx) => {
      const voucherNo = await nextSequenceNumber('VCH', tx);

      const created = await tx.refurbishmentEntry.create({
        data: {
          vehicleId: data.vehicleId,
          voucherNo,
          category: data.category,
          amount: data.amount,
          entryDate: new Date(data.entryDate),
          isOutsideRepair: data.isOutsideRepair,
          externalWorkshop: data.externalWorkshop ?? null,
          externalMechanicName: data.externalMechanicName ?? null,
          externalMechanicPhone: data.externalMechanicPhone ?? null,
          description: data.description,
          paymentMode: data.paymentMode,
          bankName: data.bankName ?? null,
        },
      });

      await tx.vehicle.updateMany({
        where: { id: data.vehicleId, stage: 'purchased', isDeleted: false },
        data: { stage: 'refurbishment' },
      });

      return created;
    });

    res.status(201).json({ entry: { ...entry, amount: Number(entry.amount) } });
  } catch (err) {
    next(err);
  }
});

refurbishmentsRouter.put('/:id', validateBody(createRefurbSchema), async (req, res, next) => {
  try {
    const data = req.body;
    const updated = await prisma.refurbishmentEntry.update({
      where: { id: String(req.params.id) },
      data: {
        vehicleId: data.vehicleId,
        category: data.category,
        amount: data.amount,
        entryDate: new Date(data.entryDate),
        isOutsideRepair: data.isOutsideRepair,
        externalWorkshop: data.externalWorkshop ?? null,
        externalMechanicName: data.externalMechanicName ?? null,
        externalMechanicPhone: data.externalMechanicPhone ?? null,
        description: data.description,
        paymentMode: data.paymentMode,
        bankName: data.bankName ?? null,
      },
    });
    res.json({ entry: { ...updated, amount: Number(updated.amount) } });
  } catch (err) {
    next(err);
  }
});

refurbishmentsRouter.delete('/:id', async (req, res, next) => {
  try {
    await prisma.refurbishmentEntry.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});
