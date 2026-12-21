import { Prisma } from '@prisma/client';
import { prisma } from '../config/db';
import { logger } from './logger';

export type AuditAction = 'create' | 'update' | 'soft_delete' | 'approval' | 'login';

export async function recordAuditLog(params: {
  userId?: string | null;
  action: AuditAction;
  entity: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.userId ?? null,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId ?? null,
        details: params.details
          ? (params.details as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });
  } catch (err) {
    // Non-blocking audit logging
    logger.warn('Failed to write audit log', {
      error: err instanceof Error ? err.message : String(err),
      entity: params.entity,
      action: params.action,
    });
  }
}
