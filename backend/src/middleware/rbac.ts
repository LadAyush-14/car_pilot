import { NextFunction, Request, Response } from 'express';
import { StaffRole } from '@motorledger/shared';
import { AppError } from './errorHandler';

export function requireRole(...roles: StaffRole[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }
    if (!roles.includes(req.user.role)) {
      return next(
        new AppError(
          'You do not have permission to access this resource',
          403,
          'FORBIDDEN'
        )
      );
    }
    next();
  };
}

export const requireAdmin = requireRole('Admin');

export function requireApprover(req: Request, _res: Response, next: NextFunction) {
  if (!req.user) {
    return next(new AppError('Authentication required', 401, 'UNAUTHORIZED'));
  }
  if (req.user.role !== 'Admin' && !req.user.canApproveSalesReady) {
    return next(
      new AppError(
        'Sales-Ready approval permission required',
        403,
        'FORBIDDEN'
      )
    );
  }
  next();
}

/**
 * Strips sensitive purchase/profit pricing fields and outgoing payment totals
 * from vehicle payloads when requested by an Employee (non-Admin) user.
 */
export function stripVehiclePricingForEmployee<T extends Record<string, unknown>>(
  vehicle: T,
  role: StaffRole
): T {
  if (role === 'Admin') return vehicle;

  const sanitized: Record<string, unknown> = { ...vehicle };
  delete sanitized.purchasePrice;
  delete sanitized.targetSellingPrice;
  delete sanitized.agentCommission;
  delete sanitized.agentCommissionPaid;
  delete sanitized.agentCommissionVoucherNo;
  delete sanitized.outgoingPaymentsTotal;
  delete sanitized.paidAmount;
  delete sanitized.balanceDue;
  delete sanitized.landedCost;
  delete sanitized.estimatedProfit;
  delete sanitized.marginPercent;

  if (Array.isArray(sanitized.outgoingPayments)) {
    sanitized.outgoingPayments = sanitized.outgoingPayments.map((p) => {
      if (p && typeof p === 'object') {
        const copy = { ...(p as Record<string, unknown>) };
        delete copy.amount;
        return copy;
      }
      return p;
    });
  }

  return sanitized as T;
}
