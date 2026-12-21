import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { AuthUserDTO, StaffAccessScope, StaffAccountStatus, StaffRole } from '@motorledger/shared';
import { prisma } from '../config/db';
import { env } from '../config/env';
import { AppError } from './errorHandler';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUserDTO;
      sessionId?: string;
    }
  }
}

export function hashSessionToken(rawToken: string): string {
  return crypto
    .createHmac('sha256', env.SESSION_SECRET)
    .update(rawToken)
    .digest('hex');
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError('Authentication required', 401, 'UNAUTHORIZED');
    }

    const rawToken = authHeader.slice('Bearer '.length).trim();
    if (!rawToken) {
      throw new AppError('Invalid authorization token', 401, 'UNAUTHORIZED');
    }

    const tokenHash = hashSessionToken(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: { staff: true },
    });

    if (!session || session.revokedAt || session.expiresAt < new Date()) {
      throw new AppError('Session expired or revoked', 401, 'SESSION_EXPIRED');
    }

    if (session.staff.isDeleted || session.staff.status !== 'Active') {
      throw new AppError('Account is suspended or inactive', 403, 'ACCOUNT_INACTIVE');
    }

    req.sessionId = session.id;
    req.user = {
      id: session.staff.id,
      userId: session.staff.userId,
      name: session.staff.name,
      email: session.staff.email,
      phone: session.staff.phone,
      role: session.staff.role as StaffRole,
      accessScope: session.staff.accessScope as StaffAccessScope,
      branch: session.staff.branch,
      status: session.staff.status as StaffAccountStatus,
      canApproveSalesReady: session.staff.canApproveSalesReady,
    };

    next();
  } catch (err) {
    next(err);
  }
}
