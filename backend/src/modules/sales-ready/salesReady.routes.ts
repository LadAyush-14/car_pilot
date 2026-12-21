import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middleware/auth';
import { requireAdmin, requireApprover } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { recordAuditLog } from '../../utils/audit';
import { sumMoney } from '../../utils/money';

export const salesReadyRouter = Router();
salesReadyRouter.use(requireAuth, requireAdmin);

const submitSchema = z.object({
  targetSellingPrice: z.number().nonnegative(),
  approvalNotes: z.string().optional(),
});

const approveSchema = z.object({
  targetSellingPrice: z.number().nonnegative(),
  approvedBy: z.string().optional(),
  approvalNotes: z.string().optional(),
});

salesReadyRouter.get('/', async (_req, res, next) => {
  try {
    const [vehicles, approvers] = await Promise.all([
      prisma.vehicle.findMany({
        where: { isDeleted: false, stage: { in: ['refurbishment', 'sales_ready'] } },
        include: {
          refurbishments: { where: { isDeleted: false }, select: { amount: true } },
          generalVouchers: {
            where: { isDeleted: false, category: { not: 'Commission Payout' } },
            select: { amount: true },
          },
        },
        orderBy: { updatedAt: 'desc' },
      }),
      prisma.approver.findMany({
        where: { isDeleted: false, isActive: true },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    const items = vehicles.map((v) => {
      const refurbTotal = sumMoney(v.refurbishments.map((r) => Number(r.amount)));
      const allocatedExpenses = sumMoney(v.generalVouchers.map((g) => Number(g.amount)));
      const purchasePrice = Number(v.purchasePrice);
      const commission = Number(v.agentCommission);
      const landedCost = sumMoney([purchasePrice, refurbTotal, allocatedExpenses, commission]);
      const targetPrice = Number(v.targetSellingPrice);
      const estimatedProfit = targetPrice > 0 ? targetPrice - landedCost : 0;
      const marginPercent = targetPrice > 0 ? (estimatedProfit / targetPrice) * 100 : 0;

      return {
        id: v.id,
        carNumber: v.carNumber,
        make: v.make,
        model: v.model,
        variant: v.variant,
        year: v.year,
        stage: v.stage,
        approvalStatus: v.approvalStatus,
        approvedBy: v.approvedBy,
        approvedAt: v.approvedAt,
        approvalNotes: v.approvalNotes,
        purchasePrice,
        refurbTotal,
        allocatedExpenses,
        agentCommission: commission,
        landedCost,
        targetSellingPrice: targetPrice,
        estimatedProfit,
        marginPercent: Math.round(marginPercent * 100) / 100,
      };
    });

    res.json({ items, approvers });
  } catch (err) {
    next(err);
  }
});

salesReadyRouter.post(
  '/:id/submit',
  validateBody(submitSchema),
  async (req, res, next) => {
    try {
      const updated = await prisma.vehicle.update({
        where: { id: String(req.params.id) },
        data: {
          approvalStatus: 'pending_approval',
          targetSellingPrice: req.body.targetSellingPrice,
          approvalNotes: req.body.approvalNotes ?? null,
        },
      });
      res.json({ vehicle: updated });
    } catch (err) {
      next(err);
    }
  }
);

salesReadyRouter.post(
  '/:id/approve',
  requireApprover,
  validateBody(approveSchema),
  async (req, res, next) => {
    try {
      const updated = await prisma.vehicle.update({
        where: { id: String(req.params.id) },
        data: {
          stage: 'sales_ready',
          approvalStatus: 'approved',
          approvedBy: req.body.approvedBy?.trim() || req.user!.name,
          approvedAt: new Date(),
          targetSellingPrice: req.body.targetSellingPrice,
          approvalNotes: req.body.approvalNotes ?? null,
        },
      });
      await recordAuditLog({
        userId: req.user?.id,
        action: 'approval',
        entity: 'vehicle',
        entityId: updated.id,
        details: { approvedBy: updated.approvedBy, targetSellingPrice: Number(updated.targetSellingPrice) },
      });
      res.json({ vehicle: updated });
    } catch (err) {
      next(err);
    }
  }
);
