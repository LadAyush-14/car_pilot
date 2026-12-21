import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { nextSequenceNumber } from '../../utils/sequence';
import { positiveMoneySchema } from '@motorledger/shared';

export const vouchersRouter = Router();
vouchersRouter.use(requireAuth);

const createVoucherSchema = z
  .object({
    voucherDate: z.string().min(1),
    category: z.enum([
      'Showroom Rent',
      'Fuel & Towing',
      'Detailing Supplies',
      'Staff Conveyance',
      'RTO & Legal Fee',
      'Commission Payout',
      'Other Expense',
    ]),
    payee: z.string().min(1),
    amount: positiveMoneySchema,
    paymentMode: z.enum(['Cash', 'Cheque']),
    bankName: z.string().optional(),
    vehicleId: z.string().optional().nullable(),
    description: z.string().min(1),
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

vouchersRouter.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 15));
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const typeFilter = typeof req.query.type === 'string' ? req.query.type : 'all'; // 'all' | 'general' | 'refurbishment'
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'date';
    const sortDir = req.query.sortDir === 'asc' ? 'asc' : 'desc';

    const [general, refurbishments] = await Promise.all([
      typeFilter === 'refurbishment'
        ? Promise.resolve([])
        : prisma.generalExpenseVoucher.findMany({
            where: { isDeleted: false },
            include: { vehicle: { select: { carNumber: true } } },
          }),
      typeFilter === 'general'
        ? Promise.resolve([])
        : prisma.refurbishmentEntry.findMany({
            where: { isDeleted: false },
            include: { vehicle: { select: { carNumber: true } } },
          }),
    ]);

    const unified = [
      ...general.map((g) => ({
        id: g.id,
        sourceType: 'general' as const,
        voucherNo: g.voucherNo,
        date: g.voucherDate.toISOString(),
        category: g.category,
        payee: g.payee,
        amount: Number(g.amount),
        paymentMode: g.paymentMode,
        bankName: g.bankName,
        vehicleId: g.vehicleId,
        carNumber: g.vehicle?.carNumber ?? null,
        description: g.description,
      })),
      ...refurbishments.map((r) => ({
        id: r.id,
        sourceType: 'refurbishment' as const,
        voucherNo: r.voucherNo,
        date: r.entryDate.toISOString(),
        category: `Refurb: ${r.category}`,
        payee: r.isOutsideRepair ? r.externalWorkshop || 'Outside Workshop' : 'In-House Workshop',
        amount: Number(r.amount),
        paymentMode: r.paymentMode,
        bankName: r.bankName,
        vehicleId: r.vehicleId,
        carNumber: r.vehicle?.carNumber ?? null,
        description: r.description,
      })),
    ];

    const filtered = unified.filter((item) => {
      if (category && item.category !== category) return false;
      if (search) {
        const hay = `${item.voucherNo} ${item.payee} ${item.description} ${item.carNumber ?? ''} ${item.category}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'amount') {
        cmp = a.amount - b.amount;
      } else if (sortBy === 'voucherNo') {
        cmp = a.voucherNo.localeCompare(b.voucherNo);
      } else {
        cmp = new Date(a.date).getTime() - new Date(b.date).getTime();
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const items = filtered.slice((page - 1) * pageSize, page * pageSize);

    res.json({
      vouchers: items,
      pagination: { page, pageSize, total, totalPages },
    });
  } catch (err) {
    next(err);
  }
});

vouchersRouter.post('/', validateBody(createVoucherSchema), async (req, res, next) => {
  try {
    const data = req.body;
    const voucher = await prisma.$transaction(async (tx) => {
      const voucherNo = await nextSequenceNumber('VCH', tx);
      return tx.generalExpenseVoucher.create({
        data: {
          voucherNo,
          voucherDate: new Date(data.voucherDate),
          category: data.category,
          payee: data.payee,
          amount: data.amount,
          paymentMode: data.paymentMode,
          bankName: data.bankName ?? null,
          vehicleId: data.vehicleId ?? null,
          description: data.description,
        },
      });
    });

    res.status(201).json({ voucher: { ...voucher, amount: Number(voucher.amount) } });
  } catch (err) {
    next(err);
  }
});

vouchersRouter.put('/:id', validateBody(createVoucherSchema), async (req, res, next) => {
  try {
    const data = req.body;
    const updated = await prisma.generalExpenseVoucher.update({
      where: { id: String(req.params.id) },
      data: {
        voucherDate: new Date(data.voucherDate),
        category: data.category,
        payee: data.payee,
        amount: data.amount,
        paymentMode: data.paymentMode,
        bankName: data.bankName ?? null,
        vehicleId: data.vehicleId ?? null,
        description: data.description,
      },
    });
    res.json({ voucher: { ...updated, amount: Number(updated.amount) } });
  } catch (err) {
    next(err);
  }
});

vouchersRouter.delete('/:id', async (req, res, next) => {
  try {
    const id = String(req.params.id);
    const sourceType = req.query.sourceType === 'refurbishment' ? 'refurbishment' : 'general';
    if (sourceType === 'refurbishment') {
      await prisma.refurbishmentEntry.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date() },
      });
    } else {
      await prisma.generalExpenseVoucher.update({
        where: { id },
        data: { isDeleted: true, deletedAt: new Date() },
      });
    }
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});
