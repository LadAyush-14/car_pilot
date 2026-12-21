import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { nextSequenceNumber } from '../../utils/sequence';
import { indianPhoneSchema, positiveMoneySchema } from '@motorledger/shared';

export const rtoInsuranceRouter = Router();
rtoInsuranceRouter.use(requireAuth);

const createRtoSchema = z.object({
  vehicleId: z.string().min(1),
  workType: z.enum([
    'RC Name Transfer',
    'HP Termination (Form 35)',
    'NOC Issuance',
    'Duplicate RC',
    'Re-registration',
  ]),
  rtoOffice: z.string().min(1),
  rtoAgentName: z.string().min(1),
  govtFee: positiveMoneySchema,
  serviceCharge: positiveMoneySchema,
  status: z.enum(['Pending', 'Submitted', 'Completed']).default('Pending'),
  submittedDate: z.string().min(1),
  notes: z.string().default(''),
  fileId: z.string().optional().nullable(),
});

const createInsuranceSchema = z.object({
  vehicleId: z.string().min(1),
  workType: z.enum([
    'Policy Renewal',
    'Name Transfer',
    'New Comprehensive',
    'Third-Party Only',
  ]),
  insurer: z.string().min(1),
  policyNumber: z.string().min(1),
  expiryDate: z.string().min(1),
  premiumAmount: positiveMoneySchema,
  status: z.enum(['Pending', 'In Progress', 'Active']).default('Pending'),
  notes: z.string().default(''),
  fileId: z.string().optional().nullable(),
});

const createReferenceSchema = z.object({
  referrerName: z.string().min(1),
  referrerPhone: indianPhoneSchema,
  context: z.enum(['Purchase Sourcing', 'Buyer Referral']),
  linkedVehicleId: z.string().optional().nullable(),
  linkedLeadId: z.string().optional().nullable(),
  referralFee: positiveMoneySchema,
  status: z.enum(['Pending', 'Paid']).default('Pending'),
  recordDate: z.string().min(1),
  notes: z.string().default(''),
  fileId: z.string().optional().nullable(),
});

rtoInsuranceRouter.get('/rto', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 12));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const sortDir = req.query.sortDir === 'asc' ? 'asc' : 'desc';

    const where = {
      isDeleted: false,
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { rtoOffice: { contains: search, mode: 'insensitive' as const } },
              { rtoAgentName: { contains: search, mode: 'insensitive' as const } },
              { workType: { contains: search, mode: 'insensitive' as const } },
              { vehicle: { carNumber: { contains: search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.rtoWorkItem.count({ where }),
      prisma.rtoWorkItem.findMany({
        where,
        include: { vehicle: { select: { carNumber: true, make: true, model: true } }, file: true },
        orderBy: { submittedDate: sortDir },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    res.json({
      items: items.map((t) => ({
        ...t,
        govtFee: Number(t.govtFee),
        serviceCharge: Number(t.serviceCharge),
      })),
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (err) {
    next(err);
  }
});

rtoInsuranceRouter.get('/insurance', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 12));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const sortDir = req.query.sortDir === 'desc' ? 'desc' : 'asc';

    const where = {
      isDeleted: false,
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { insurer: { contains: search, mode: 'insensitive' as const } },
              { policyNumber: { contains: search, mode: 'insensitive' as const } },
              { vehicle: { carNumber: { contains: search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.insuranceWorkItem.count({ where }),
      prisma.insuranceWorkItem.findMany({
        where,
        include: { vehicle: { select: { carNumber: true, make: true, model: true } }, file: true },
        orderBy: { expiryDate: sortDir },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const now = Date.now();
    const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;

    res.json({
      items: items.map((i) => ({
        ...i,
        premiumAmount: Number(i.premiumAmount),
        isExpiringSoon: i.expiryDate.getTime() - now <= thirtyDaysMs,
      })),
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (err) {
    next(err);
  }
});

rtoInsuranceRouter.get('/references', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 12));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : undefined;
    const sortDir = req.query.sortDir === 'asc' ? 'asc' : 'desc';

    const where = {
      isDeleted: false,
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { rfCode: { contains: search, mode: 'insensitive' as const } },
              { referrerName: { contains: search, mode: 'insensitive' as const } },
              { referrerPhone: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      prisma.referenceRecord.count({ where }),
      prisma.referenceRecord.findMany({
        where,
        include: {
          linkedVehicle: { select: { carNumber: true } },
          linkedLead: { select: { name: true } },
          file: true,
        },
        orderBy: { recordDate: sortDir },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    res.json({
      items: items.map((r) => ({ ...r, referralFee: Number(r.referralFee) })),
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (err) {
    next(err);
  }
});

rtoInsuranceRouter.post('/rto', validateBody(createRtoSchema), async (req, res, next) => {
  try {
    const created = await prisma.rtoWorkItem.create({
      data: {
        ...req.body,
        submittedDate: new Date(req.body.submittedDate),
      },
    });
    res.status(201).json({ rtoTask: created });
  } catch (err) {
    next(err);
  }
});

rtoInsuranceRouter.put('/rto/:id', validateBody(createRtoSchema), async (req, res, next) => {
  try {
    const updated = await prisma.rtoWorkItem.update({
      where: { id: String(req.params.id) },
      data: {
        ...req.body,
        submittedDate: new Date(req.body.submittedDate),
      },
    });
    res.json({ rtoTask: updated });
  } catch (err) {
    next(err);
  }
});

rtoInsuranceRouter.patch('/rto/:id/status', async (req, res, next) => {
  try {
    const updated = await prisma.rtoWorkItem.update({
      where: { id: String(req.params.id) },
      data: { status: String(req.body.status) },
    });
    res.json({ rtoTask: updated });
  } catch (err) {
    next(err);
  }
});

rtoInsuranceRouter.delete('/rto/:id', async (req, res, next) => {
  try {
    await prisma.rtoWorkItem.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

rtoInsuranceRouter.post('/insurance', validateBody(createInsuranceSchema), async (req, res, next) => {
  try {
    const created = await prisma.insuranceWorkItem.create({
      data: {
        ...req.body,
        expiryDate: new Date(req.body.expiryDate),
      },
    });
    res.status(201).json({ insuranceTask: created });
  } catch (err) {
    next(err);
  }
});

rtoInsuranceRouter.put('/insurance/:id', validateBody(createInsuranceSchema), async (req, res, next) => {
  try {
    const updated = await prisma.insuranceWorkItem.update({
      where: { id: String(req.params.id) },
      data: {
        ...req.body,
        expiryDate: new Date(req.body.expiryDate),
      },
    });
    res.json({ insuranceTask: updated });
  } catch (err) {
    next(err);
  }
});

rtoInsuranceRouter.patch('/insurance/:id/status', async (req, res, next) => {
  try {
    const updated = await prisma.insuranceWorkItem.update({
      where: { id: String(req.params.id) },
      data: { status: String(req.body.status) },
    });
    res.json({ insuranceTask: updated });
  } catch (err) {
    next(err);
  }
});

rtoInsuranceRouter.delete('/insurance/:id', async (req, res, next) => {
  try {
    await prisma.insuranceWorkItem.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

rtoInsuranceRouter.post('/references', validateBody(createReferenceSchema), async (req, res, next) => {
  try {
    const created = await prisma.$transaction(async (tx) => {
      const rfCode = await nextSequenceNumber('RF', tx);
      return tx.referenceRecord.create({
        data: {
          ...req.body,
          rfCode,
          recordDate: new Date(req.body.recordDate),
        },
      });
    });
    res.status(201).json({ reference: created });
  } catch (err) {
    next(err);
  }
});

rtoInsuranceRouter.put('/references/:id', validateBody(createReferenceSchema), async (req, res, next) => {
  try {
    const updated = await prisma.referenceRecord.update({
      where: { id: String(req.params.id) },
      data: {
        ...req.body,
        recordDate: new Date(req.body.recordDate),
      },
    });
    res.json({ reference: updated });
  } catch (err) {
    next(err);
  }
});

rtoInsuranceRouter.patch('/references/:id/status', async (req, res, next) => {
  try {
    const updated = await prisma.referenceRecord.update({
      where: { id: String(req.params.id) },
      data: { status: String(req.body.status) },
    });
    res.json({ reference: updated });
  } catch (err) {
    next(err);
  }
});

rtoInsuranceRouter.delete('/references/:id', async (req, res, next) => {
  try {
    await prisma.referenceRecord.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});
