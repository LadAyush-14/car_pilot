import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../middleware/errorHandler';
import { indianPhoneSchema, positiveMoneySchema } from '@motorledger/shared';

export const crmRouter = Router();
crmRouter.use(requireAuth);

const leadBodySchema = z.object({
  name: z.string().min(1),
  phone: indianPhoneSchema,
  source: z.enum(['Walk-in', 'Referral', 'Call', 'Online Portal', 'WhatsApp']),
  stage: z
    .enum(['lead_generation', 'follow_up', 'final_visit', 'closed_won', 'dropped'])
    .default('lead_generation'),
  budget: positiveMoneySchema.default(0),
  nextFollowUpDate: z.string().min(1),
  visitDate: z.string().optional().nullable(),
  assignedTo: z.string().min(1),
  notes: z.string().default(''),
  interestedVehicleIds: z.array(z.string()).default([]),
});

crmRouter.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 12));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const stage = typeof req.query.stage === 'string' && req.query.stage ? req.query.stage : undefined;
    const source = typeof req.query.source === 'string' && req.query.source ? req.query.source : undefined;
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'nextFollowUpDate';
    const sortDir = req.query.sortDir === 'desc' ? 'desc' : 'asc';

    const where = {
      isDeleted: false,
      ...(stage ? { stage } : {}),
      ...(source ? { source } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' as const } },
              { phone: { contains: search, mode: 'insensitive' as const } },
              { assignedTo: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const orderBy =
      sortBy === 'budget'
        ? { budget: sortDir as 'asc' | 'desc' }
        : sortBy === 'createdAt'
          ? { createdAt: sortDir as 'asc' | 'desc' }
          : { nextFollowUpDate: sortDir as 'asc' | 'desc' };

    const [total, leads] = await Promise.all([
      prisma.crmLead.count({ where }),
      prisma.crmLead.findMany({
        where,
        include: {
          interestedVehicles: {
            include: {
              vehicle: {
                select: { id: true, carNumber: true, make: true, model: true, stage: true },
              },
            },
          },
        },
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    res.json({
      leads: leads.map((l) => ({ ...l, budget: Number(l.budget) })),
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (err) {
    next(err);
  }
});

crmRouter.post('/', validateBody(leadBodySchema), async (req, res, next) => {
  try {
    const data = req.body;
    if (req.user!.role !== 'Admin' && data.stage === 'closed_won') {
      throw new AppError('Only Admin can mark a lead as Closed Won / Close Deal', 403, 'FORBIDDEN');
    }

    const created = await prisma.crmLead.create({
      data: {
        name: data.name,
        phone: data.phone,
        source: data.source,
        stage: data.stage,
        budget: data.budget,
        nextFollowUpDate: new Date(data.nextFollowUpDate),
        visitDate: data.visitDate ? new Date(data.visitDate) : null,
        assignedTo: data.assignedTo,
        notes: data.notes,
        interestedVehicles: {
          create: data.interestedVehicleIds.map((vehicleId: string) => ({ vehicleId })),
        },
      },
    });
    res.status(201).json({ lead: { ...created, budget: Number(created.budget) } });
  } catch (err) {
    next(err);
  }
});

crmRouter.put('/:id', validateBody(leadBodySchema), async (req, res, next) => {
  try {
    const leadId = String(req.params.id);
    const data = req.body;
    if (req.user!.role !== 'Admin' && data.stage === 'closed_won') {
      throw new AppError('Only Admin can mark a lead as Closed Won / Close Deal', 403, 'FORBIDDEN');
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.leadInterestedVehicle.deleteMany({ where: { leadId } });
      return tx.crmLead.update({
        where: { id: leadId },
        data: {
          name: data.name,
          phone: data.phone,
          source: data.source,
          stage: data.stage,
          budget: data.budget,
          nextFollowUpDate: new Date(data.nextFollowUpDate),
          visitDate: data.visitDate ? new Date(data.visitDate) : null,
          assignedTo: data.assignedTo,
          notes: data.notes,
          interestedVehicles: {
            create: data.interestedVehicleIds.map((vehicleId: string) => ({ vehicleId })),
          },
        },
      });
    });

    res.json({ lead: { ...updated, budget: Number(updated.budget) } });
  } catch (err) {
    next(err);
  }
});

crmRouter.patch('/:id/stage', async (req, res, next) => {
  try {
    const stage = String(req.body.stage);
    if (req.user!.role !== 'Admin' && stage === 'closed_won') {
      throw new AppError('Only Admin can close deals', 403, 'FORBIDDEN');
    }

    const updated = await prisma.crmLead.update({
      where: { id: String(req.params.id) },
      data: { stage },
    });
    res.json({ lead: updated });
  } catch (err) {
    next(err);
  }
});

crmRouter.delete('/:id', async (req, res, next) => {
  try {
    await prisma.crmLead.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});
