import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middleware/auth';
import { stripVehiclePricingForEmployee } from '../../middleware/rbac';
import { AppError } from '../../middleware/errorHandler';
import { sumMoney } from '../../utils/money';
import {
  indianAadhaarSchema,
  indianPanSchema,
  indianRegSchema,
  positiveMoneySchema,
} from '@motorledger/shared';

export const vehiclesRouter = Router();
vehiclesRouter.use(requireAuth);

const DOC_TYPES = ['rcBook', 'insurance', 'puc', 'bankNoc', 'form35', 'rtoSet'] as const;

const ownerSchema = z.object({
  ownerOrder: z.number().int().positive(),
  name: z.string().min(1),
  contact: z.string().min(6),
  pan: indianPanSchema.default(''),
  aadhaar: indianAadhaarSchema.default(''),
  address: z.string().default(''),
  transferPapers: z
    .object({
      status: z.enum(['received', 'pending']).default('pending'),
      referenceNo: z.string().default(''),
      transferDate: z.string().default(''),
      notes: z.string().default(''),
      fileId: z.string().optional().nullable(),
    })
    .optional(),
});

const documentItemSchema = z.object({
  docType: z.enum(DOC_TYPES),
  status: z.enum(['received', 'pending']).default('pending'),
  fileId: z.string().optional().nullable(),
});

const outgoingPaymentSchema = z.object({
  stageLabel: z.string().min(1),
  amount: positiveMoneySchema,
  paymentDate: z.string().min(1),
  mode: z.enum(['Cash', 'Cheque']),
  bankName: z.string().default(''),
  referenceNo: z.string().default(''),
  notes: z.string().optional(),
});

const baseVehicleFields = {
  carNumber: indianRegSchema,
  make: z.string().min(1),
  model: z.string().min(1),
  variant: z.string().default(''),
  year: z.number().int().min(1980).max(2035),
  fuelType: z.enum(['Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid']),
  color: z.string().min(1),
  odometerKm: z.number().int().nonnegative(),
  isHypothecated: z.boolean().default(false),
  purchaseDate: z.string().min(1),
  purchaseSource: z.enum(['direct', 'agent']),
  agentId: z.string().optional().nullable(),
  photoFileId: z.string().optional().nullable(),
  owners: z.array(ownerSchema).min(1),
  documents: z.array(documentItemSchema).optional(),
};

const adminVehicleSchema = z.object({
  ...baseVehicleFields,
  purchasePrice: positiveMoneySchema,
  agentCommission: positiveMoneySchema.default(0),
  targetSellingPrice: positiveMoneySchema.default(0),
  outgoingPayments: z.array(outgoingPaymentSchema).optional(),
});

const employeeVehicleSchema = z.object({
  ...baseVehicleFields,
  purchasePrice: z.unknown().optional(),
  agentCommission: z.unknown().optional(),
  targetSellingPrice: z.unknown().optional(),
  outgoingPayments: z.unknown().optional(),
});

vehiclesRouter.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 20));
    const stage = typeof req.query.stage === 'string' && req.query.stage ? req.query.stage : undefined;
    const source = typeof req.query.source === 'string' && req.query.source ? req.query.source : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
    const balanceDueFilter =
      req.user!.role === 'Admin' && typeof req.query.balance_due === 'string'
        ? req.query.balance_due
        : undefined;

    const whereClause = {
      isDeleted: false,
      ...(stage ? { stage } : {}),
      ...(source ? { purchaseSource: source } : {}),
      ...(search
        ? {
            OR: [
              { carNumber: { contains: search, mode: 'insensitive' as const } },
              { make: { contains: search, mode: 'insensitive' as const } },
              { model: { contains: search, mode: 'insensitive' as const } },
              {
                owners: {
                  some: {
                    isDeleted: false,
                    name: { contains: search, mode: 'insensitive' as const },
                  },
                },
              },
            ],
          }
        : {}),
    };

    const allMatching = await prisma.vehicle.findMany({
      where: whereClause,
      include: {
        owners: {
          where: { isDeleted: false },
          orderBy: { ownerOrder: 'asc' },
          include: { transferPaper: { include: { file: true } } },
        },
        documents: { where: { isDeleted: false }, include: { file: true } },
        outgoingPayments: { where: { isDeleted: false } },
        agent: true,
        photoFile: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    const role = req.user!.role;
    const enriched = allMatching.map((v) => {
      const paidAmount = sumMoney(v.outgoingPayments.map((p) => Number(p.amount)));
      const purchasePrice = Number(v.purchasePrice);
      const balanceDue = Math.max(0, purchasePrice - paidAmount);
      return {
        rawBalanceDue: balanceDue,
        payload: stripVehiclePricingForEmployee(
          {
            ...v,
            purchasePrice,
            agentCommission: Number(v.agentCommission),
            targetSellingPrice: Number(v.targetSellingPrice),
            outgoingPaymentsTotal: paidAmount,
            paidAmount,
            balanceDue,
            outgoingPayments: v.outgoingPayments.map((p) => ({
              ...p,
              amount: Number(p.amount),
            })),
          },
          role
        ),
      };
    });

    const filtered =
      balanceDueFilter === 'due'
        ? enriched.filter((e) => e.rawBalanceDue > 0)
        : balanceDueFilter === 'settled'
          ? enriched.filter((e) => e.rawBalanceDue <= 0)
          : enriched;

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const sliced = filtered.slice((page - 1) * pageSize, page * pageSize).map((e) => e.payload);

    res.json({
      vehicles: sliced,
      pagination: { page, pageSize, total, totalPages },
    });
  } catch (err) {
    next(err);
  }
});

vehiclesRouter.get('/:id', async (req, res, next) => {
  try {
    const vehicle = await prisma.vehicle.findFirst({
      where: { id: String(req.params.id), isDeleted: false },
      include: {
        owners: {
          where: { isDeleted: false },
          orderBy: { ownerOrder: 'asc' },
          include: { transferPaper: { include: { file: true } } },
        },
        documents: { where: { isDeleted: false }, include: { file: true } },
        outgoingPayments: { where: { isDeleted: false } },
        refurbishments: { where: { isDeleted: false } },
        agent: true,
        photoFile: true,
      },
    });

    if (!vehicle) {
      throw new AppError('Vehicle not found', 404, 'NOT_FOUND');
    }

    const paidAmount = sumMoney(vehicle.outgoingPayments.map((p) => Number(p.amount)));
    const purchasePrice = Number(vehicle.purchasePrice);

    res.json({
      vehicle: stripVehiclePricingForEmployee(
        {
          ...vehicle,
          purchasePrice,
          agentCommission: Number(vehicle.agentCommission),
          targetSellingPrice: Number(vehicle.targetSellingPrice),
          outgoingPaymentsTotal: paidAmount,
          paidAmount,
          balanceDue: Math.max(0, purchasePrice - paidAmount),
          outgoingPayments: vehicle.outgoingPayments.map((p) => ({
            ...p,
            amount: Number(p.amount),
          })),
        },
        req.user!.role
      ),
    });
  } catch (err) {
    next(err);
  }
});

vehiclesRouter.post('/', async (req, res, next) => {
  try {
    const isEmployee = req.user!.role === 'Employee';
    const data = isEmployee
      ? employeeVehicleSchema.parse(req.body)
      : adminVehicleSchema.parse(req.body);

    const purchasePrice = isEmployee ? 0 : (data as z.infer<typeof adminVehicleSchema>).purchasePrice;
    const agentCommission = isEmployee ? 0 : (data as z.infer<typeof adminVehicleSchema>).agentCommission ?? 0;
    const targetSellingPrice = isEmployee ? 0 : (data as z.infer<typeof adminVehicleSchema>).targetSellingPrice ?? 0;
    const outgoingPayments = isEmployee ? [] : (data as z.infer<typeof adminVehicleSchema>).outgoingPayments ?? [];

    const created = await prisma.$transaction(async (tx) => {
      const vehicle = await tx.vehicle.create({
        data: {
          carNumber: data.carNumber,
          make: data.make,
          model: data.model,
          variant: data.variant,
          year: data.year,
          fuelType: data.fuelType,
          color: data.color,
          odometerKm: data.odometerKm,
          isHypothecated: data.isHypothecated,
          purchaseDate: new Date(data.purchaseDate),
          purchasePrice,
          purchaseSource: data.purchaseSource,
          agentId: data.agentId || null,
          agentCommission,
          targetSellingPrice,
          photoFileId: data.photoFileId || null,
          stage: 'purchased',
          approvalStatus: 'not_submitted',
        },
      });

      for (const owner of data.owners) {
        const createdOwner = await tx.vehicleOwner.create({
          data: {
            vehicleId: vehicle.id,
            ownerOrder: owner.ownerOrder,
            name: owner.name,
            contact: owner.contact,
            pan: owner.pan,
            aadhaar: owner.aadhaar,
            address: owner.address,
          },
        });

        if (owner.ownerOrder > 1 && owner.transferPapers) {
          await tx.ownerTransferPaper.create({
            data: {
              ownerId: createdOwner.id,
              status: owner.transferPapers.status,
              referenceNo: owner.transferPapers.referenceNo,
              transferDate: owner.transferPapers.transferDate,
              notes: owner.transferPapers.notes,
              fileId: owner.transferPapers.fileId ?? null,
            },
          });
        }
      }

      const incomingDocsMap = new Map(
        (data.documents ?? []).map((d) => [d.docType, d])
      );
      await tx.vehicleDocument.createMany({
        data: DOC_TYPES.map((docType) => {
          const item = incomingDocsMap.get(docType);
          return {
            vehicleId: vehicle.id,
            docType,
            status: item?.status ?? 'pending',
            fileId: item?.fileId ?? null,
          };
        }),
      });

      if (outgoingPayments.length > 0) {
        await tx.outgoingPayment.createMany({
          data: outgoingPayments.map((p) => ({
            vehicleId: vehicle.id,
            stageLabel: p.stageLabel,
            amount: p.amount,
            paymentDate: new Date(p.paymentDate),
            mode: p.mode,
            bankName: p.bankName,
            referenceNo: p.referenceNo,
            notes: p.notes ?? null,
          })),
        });
      }

      return vehicle;
    });

    res.status(201).json({
      vehicle: stripVehiclePricingForEmployee(
        {
          ...created,
          purchasePrice: Number(created.purchasePrice),
          agentCommission: Number(created.agentCommission),
          targetSellingPrice: Number(created.targetSellingPrice),
        },
        req.user!.role
      ),
    });
  } catch (err) {
    next(err);
  }
});

vehiclesRouter.put('/:id', async (req, res, next) => {
  try {
    const vehicleId = String(req.params.id);
    const existing = await prisma.vehicle.findFirst({
      where: { id: vehicleId, isDeleted: false },
    });
    if (!existing) {
      throw new AppError('Vehicle not found', 404, 'NOT_FOUND');
    }

    const isEmployee = req.user!.role === 'Employee';
    const data = isEmployee
      ? employeeVehicleSchema.parse(req.body)
      : adminVehicleSchema.parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const vehicle = await tx.vehicle.update({
        where: { id: vehicleId },
        data: {
          carNumber: data.carNumber,
          make: data.make,
          model: data.model,
          variant: data.variant,
          year: data.year,
          fuelType: data.fuelType,
          color: data.color,
          odometerKm: data.odometerKm,
          isHypothecated: data.isHypothecated,
          purchaseDate: new Date(data.purchaseDate),
          purchaseSource: data.purchaseSource,
          agentId: data.agentId || null,
          photoFileId: data.photoFileId || null,
          purchasePrice: isEmployee
            ? existing.purchasePrice
            : (data as z.infer<typeof adminVehicleSchema>).purchasePrice,
          agentCommission: isEmployee
            ? existing.agentCommission
            : (data as z.infer<typeof adminVehicleSchema>).agentCommission ?? 0,
          targetSellingPrice: isEmployee
            ? existing.targetSellingPrice
            : (data as z.infer<typeof adminVehicleSchema>).targetSellingPrice ?? 0,
        },
      });

      // Replace active owners cleanly inside transaction
      await tx.vehicleOwner.updateMany({
        where: { vehicleId, isDeleted: false },
        data: { isDeleted: true, deletedAt: new Date() },
      });

      for (const owner of data.owners) {
        const createdOwner = await tx.vehicleOwner.create({
          data: {
            vehicleId,
            ownerOrder: owner.ownerOrder,
            name: owner.name,
            contact: owner.contact,
            pan: owner.pan,
            aadhaar: owner.aadhaar,
            address: owner.address,
          },
        });

        if (owner.ownerOrder > 1 && owner.transferPapers) {
          await tx.ownerTransferPaper.create({
            data: {
              ownerId: createdOwner.id,
              status: owner.transferPapers.status,
              referenceNo: owner.transferPapers.referenceNo,
              transferDate: owner.transferPapers.transferDate,
              notes: owner.transferPapers.notes,
              fileId: owner.transferPapers.fileId ?? null,
            },
          });
        }
      }

      if (data.documents) {
        for (const doc of data.documents) {
          await tx.vehicleDocument.upsert({
            where: { vehicleId_docType: { vehicleId, docType: doc.docType } },
            update: { status: doc.status, fileId: doc.fileId ?? null, isDeleted: false, deletedAt: null },
            create: { vehicleId, docType: doc.docType, status: doc.status, fileId: doc.fileId ?? null },
          });
        }
      }

      if (!isEmployee) {
        const payments = (data as z.infer<typeof adminVehicleSchema>).outgoingPayments;
        if (payments) {
          await tx.outgoingPayment.updateMany({
            where: { vehicleId, isDeleted: false },
            data: { isDeleted: true, deletedAt: new Date() },
          });
          if (payments.length > 0) {
            await tx.outgoingPayment.createMany({
              data: payments.map((p) => ({
                vehicleId,
                stageLabel: p.stageLabel,
                amount: p.amount,
                paymentDate: new Date(p.paymentDate),
                mode: p.mode,
                bankName: p.bankName,
                referenceNo: p.referenceNo,
                notes: p.notes ?? null,
              })),
            });
          }
        }
      }

      return vehicle;
    });

    res.json({
      vehicle: stripVehiclePricingForEmployee(
        {
          ...updated,
          purchasePrice: Number(updated.purchasePrice),
          agentCommission: Number(updated.agentCommission),
          targetSellingPrice: Number(updated.targetSellingPrice),
        },
        req.user!.role
      ),
    });
  } catch (err) {
    next(err);
  }
});

vehiclesRouter.delete('/:id', async (req, res, next) => {
  try {
    const updated = await prisma.vehicle.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ success: true, id: updated.id });
  } catch (err) {
    next(err);
  }
});
