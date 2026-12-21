import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../middleware/errorHandler';
import { sumMoney } from '../../utils/money';
import { nextSequenceNumber } from '../../utils/sequence';
import { indianPanSchema, indianPhoneSchema } from '@motorledger/shared';

export const agentsRouter = Router();
agentsRouter.use(requireAuth, requireAdmin);

const agentBodySchema = z.object({
  name: z.string().min(1),
  agencyName: z.string().min(1),
  phone: indianPhoneSchema,
  city: z.string().min(1),
  pan: indianPanSchema.default(''),
  defaultCommissionNote: z.string().default(''),
});

agentsRouter.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 12));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
    const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'name';
    const sortDir = req.query.sortDir === 'desc' ? 'desc' : 'asc';

    const agents = await prisma.agent.findMany({
      where: {
        isDeleted: false,
        ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: 'insensitive' } },
                { agencyName: { contains: search, mode: 'insensitive' } },
                { phone: { contains: search, mode: 'insensitive' } },
                { pan: { contains: search, mode: 'insensitive' } },
                { city: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        vehicles: {
          where: { isDeleted: false },
          select: {
            id: true,
            carNumber: true,
            make: true,
            model: true,
            agentCommission: true,
            agentCommissionPaid: true,
            agentCommissionVoucherNo: true,
          },
        },
      },
    });

    const enriched = agents.map((a) => {
      const vehicles = a.vehicles.map((v) => ({
        ...v,
        agentCommission: Number(v.agentCommission),
      }));
      const totalBrokerage = sumMoney(vehicles.map((v) => v.agentCommission));
      const totalPaid = sumMoney(
        vehicles.filter((v) => v.agentCommissionPaid).map((v) => v.agentCommission)
      );
      const totalOwed = Math.max(0, totalBrokerage - totalPaid);
      return {
        ...a,
        vehicles,
        totalBrokerage,
        totalPaid,
        totalOwed,
      };
    });

    enriched.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'totalOwed') cmp = a.totalOwed - b.totalOwed;
      else if (sortBy === 'totalPaid') cmp = a.totalPaid - b.totalPaid;
      else cmp = a.name.localeCompare(b.name);
      return sortDir === 'asc' ? cmp : -cmp;
    });

    const total = enriched.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const paged = enriched.slice((page - 1) * pageSize, page * pageSize);

    res.json({
      agents: paged,
      pagination: { page, pageSize, total, totalPages },
    });
  } catch (err) {
    next(err);
  }
});

agentsRouter.post('/', validateBody(agentBodySchema), async (req, res, next) => {
  try {
    const created = await prisma.agent.create({ data: req.body });
    res.status(201).json({ agent: created });
  } catch (err) {
    next(err);
  }
});

agentsRouter.put('/:id', validateBody(agentBodySchema), async (req, res, next) => {
  try {
    const updated = await prisma.agent.update({
      where: { id: String(req.params.id) },
      data: req.body,
    });
    res.json({ agent: updated });
  } catch (err) {
    next(err);
  }
});

agentsRouter.delete('/:id', async (req, res, next) => {
  try {
    await prisma.agent.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

agentsRouter.post('/payout/:vehicleId', async (req, res, next) => {
  try {
    const vehicleId = String(req.params.vehicleId);
    const paymentMode = req.body?.paymentMode === 'Cheque' ? 'Cheque' : 'Cash';
    const bankName = typeof req.body?.bankName === 'string' ? req.body.bankName.trim() : '';

    if (paymentMode === 'Cheque' && bankName.length < 2) {
      throw new AppError('Bank name is required when payment mode is Cheque', 400, 'VALIDATION_ERROR');
    }

    const result = await prisma.$transaction(async (tx) => {
      const vehicle = await tx.vehicle.findUnique({
        where: { id: vehicleId },
        include: { agent: true },
      });

      if (!vehicle || vehicle.isDeleted) {
        throw new AppError('Vehicle not found', 404, 'NOT_FOUND');
      }
      if (vehicle.agentCommissionPaid) {
        throw new AppError('Commission is already settled for this vehicle', 400, 'ALREADY_SETTLED');
      }

      const voucherNo = await nextSequenceNumber('VCH', tx);
      await tx.generalExpenseVoucher.create({
        data: {
          voucherNo,
          voucherDate: new Date(),
          category: 'Commission Payout',
          payee: vehicle.agent?.name ?? 'Sourcing Agent',
          amount: vehicle.agentCommission,
          paymentMode,
          bankName: paymentMode === 'Cheque' ? bankName : null,
          vehicleId: vehicle.id,
          description: `Brokerage payout for ${vehicle.carNumber}`,
        },
      });

      return tx.vehicle.update({
        where: { id: vehicle.id },
        data: {
          agentCommissionPaid: true,
          agentCommissionVoucherNo: voucherNo,
        },
      });
    });

    res.json({ vehicle: result });
  } catch (err) {
    next(err);
  }
});
