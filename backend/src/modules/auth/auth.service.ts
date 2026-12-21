import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '../../config/db';
import { hashSessionToken } from '../../middleware/auth';
import { AppError } from '../../middleware/errorHandler';
import { recordAuditLog } from '../../utils/audit';
import { AuthUserDTO, StaffAccessScope, StaffAccountStatus, StaffRole } from '@motorledger/shared';

const SESSION_TTL_DAYS = 7;

export async function loginStaff(
  userIdInput: string,
  password: string,
  userAgent?: string,
  ipAddress?: string
): Promise<{ token: string; expiresAt: Date; user: AuthUserDTO }> {
  const normalized = userIdInput.trim().toLowerCase();
  const staff = await prisma.staffUser.findFirst({
    where: {
      OR: [{ userId: normalized }, { email: normalized }],
    },
  });

  if (!staff || staff.isDeleted) {
    throw new AppError('Invalid User ID or password', 401, 'INVALID_CREDENTIALS');
  }

  if (staff.status !== 'Active') {
    throw new AppError('Account is suspended. Contact Admin.', 403, 'ACCOUNT_SUSPENDED');
  }

  const valid = await bcrypt.compare(password, staff.passwordHash);
  if (!valid) {
    throw new AppError('Invalid User ID or password', 401, 'INVALID_CREDENTIALS');
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await prisma.session.create({
    data: {
      staffId: staff.id,
      tokenHash,
      expiresAt,
      userAgent: userAgent ?? null,
      ipAddress: ipAddress ?? null,
    },
  });

  await recordAuditLog({
    userId: staff.id,
    action: 'login',
    entity: 'auth',
    entityId: staff.id,
    details: { userId: staff.userId, role: staff.role },
  });

  return {
    token: rawToken,
    expiresAt,
    user: {
      id: staff.id,
      userId: staff.userId,
      name: staff.name,
      email: staff.email,
      phone: staff.phone,
      role: staff.role as StaffRole,
      accessScope: staff.accessScope as StaffAccessScope,
      branch: staff.branch,
      status: staff.status as StaffAccountStatus,
      canApproveSalesReady: staff.canApproveSalesReady,
    },
  };
}

export async function logoutSession(sessionId: string): Promise<void> {
  await prisma.session.update({
    where: { id: sessionId },
    data: { revokedAt: new Date() },
  });
}
