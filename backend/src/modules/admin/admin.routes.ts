import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../../config/db';
import { env } from '../../config/env';
import { requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../middleware/errorHandler';
import { recordAuditLog } from '../../utils/audit';
import { indianGstinSchema } from '@motorledger/shared';

const execFileAsync = promisify(execFile);

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

const updateProfileSchema = z.object({
  name: z.string().min(2),
  gstin: indianGstinSchema,
  address: z.string().min(3),
  phone: z.string().min(6),
  defaultGstRate: z.number().min(0).max(28),
});

const createStaffSchema = z.object({
  userId: z.string().trim().min(2).transform((v) => v.toLowerCase()),
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(6),
  role: z.enum(['Admin', 'Employee']),
  branch: z.string().min(2),
  password: z.string().min(6),
  canApproveSalesReady: z.boolean().default(false),
});

const updateStaffSchema = z.object({
  name: z.string().min(2),
  phone: z.string().min(6),
  role: z.enum(['Admin', 'Employee']),
  branch: z.string().min(2),
  canApproveSalesReady: z.boolean(),
});

adminRouter.get('/profile', async (_req, res, next) => {
  try {
    const profile = await prisma.dealershipProfile.findFirst({
      where: { isDeleted: false },
      include: {
        approvers: { where: { isDeleted: false, isActive: true }, orderBy: { name: 'asc' } },
      },
    });
    res.json({ profile });
  } catch (err) {
    next(err);
  }
});

adminRouter.put(
  '/profile',
  validateBody(updateProfileSchema),
  async (req, res, next) => {
    try {
      const existing = await prisma.dealershipProfile.findFirst({
        where: { isDeleted: false },
      });
      if (!existing) {
        throw new AppError('Dealership profile not found', 404, 'NOT_FOUND');
      }
      const updated = await prisma.dealershipProfile.update({
        where: { id: existing.id },
        data: req.body,
      });
      await recordAuditLog({
        userId: req.user?.id,
        action: 'update',
        entity: 'dealership_profile',
        entityId: updated.id,
      });
      res.json({ profile: updated });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.post('/approvers', async (req, res, next) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (name.length < 2) {
      throw new AppError('Approver name is required', 400, 'VALIDATION_ERROR');
    }
    const profile = await prisma.dealershipProfile.findFirst({ where: { isDeleted: false } });
    if (!profile) throw new AppError('Profile not found', 404, 'NOT_FOUND');

    const created = await prisma.approver.create({
      data: { profileId: profile.id, name, isActive: true },
    });
    res.status(201).json({ approver: created });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/approvers/:id', async (req, res, next) => {
  try {
    await prisma.approver.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: true, isActive: false, deletedAt: new Date() },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/staff', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 20));
    const where = { isDeleted: false };

    const [total, staff] = await Promise.all([
      prisma.staffUser.count({ where }),
      prisma.staffUser.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: {
          id: true,
          userId: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          accessScope: true,
          branch: true,
          status: true,
          canApproveSalesReady: true,
          createdAt: true,
        },
      }),
    ]);

    res.json({
      staff,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.post(
  '/staff',
  validateBody(createStaffSchema),
  async (req, res, next) => {
    try {
      const email = req.body.email.trim().toLowerCase();
      const passwordHash = await bcrypt.hash(req.body.password, 12);
      const accessScope = req.body.role === 'Admin' ? 'Full Admin' : 'Employee Entry';

      const created = await prisma.staffUser.create({
        data: {
          userId: req.body.userId,
          name: req.body.name,
          email,
          phone: req.body.phone,
          role: req.body.role,
          accessScope,
          branch: req.body.branch,
          passwordHash,
          status: 'Active',
          canApproveSalesReady: req.body.canApproveSalesReady,
        },
        select: {
          id: true,
          userId: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          accessScope: true,
          branch: true,
          status: true,
          canApproveSalesReady: true,
          createdAt: true,
        },
      });
      await recordAuditLog({
        userId: req.user?.id,
        action: 'create',
        entity: 'staff_user',
        entityId: created.id,
        details: { email: created.email, role: created.role },
      });
      res.status(201).json({ staff: created });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.put('/staff/:id', validateBody(updateStaffSchema), async (req, res, next) => {
  try {
    const targetId = String(req.params.id);
    if (targetId === req.user?.id && req.body.role !== 'Admin') {
      throw new AppError('You cannot demote your own Admin account', 400, 'CANNOT_DEMOTE_SELF');
    }

    const accessScope = req.body.role === 'Admin' ? 'Full Admin' : 'Employee Entry';
    const updated = await prisma.staffUser.update({
      where: { id: targetId },
      data: {
        name: req.body.name,
        phone: req.body.phone,
        role: req.body.role,
        accessScope,
        branch: req.body.branch,
        canApproveSalesReady: req.body.canApproveSalesReady,
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        accessScope: true,
        branch: true,
        status: true,
        canApproveSalesReady: true,
      },
    });
    res.json({ staff: updated });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/staff/:id/status', async (req, res, next) => {
  try {
    const targetId = String(req.params.id);
    const status = req.body?.status === 'Suspended' ? 'Suspended' : 'Active';

    if (targetId === req.user?.id && status === 'Suspended') {
      throw new AppError('You cannot suspend your own Admin account', 400, 'CANNOT_SUSPEND_SELF');
    }

    const updated = await prisma.staffUser.update({
      where: { id: targetId },
      data: { status },
      select: { id: true, status: true },
    });
    res.json({ staff: updated });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete('/staff/:id', async (req, res, next) => {
  try {
    const targetId = String(req.params.id);
    if (targetId === req.user?.id) {
      throw new AppError('You cannot delete your own Admin account', 400, 'CANNOT_DELETE_SELF');
    }
    await prisma.staffUser.update({
      where: { id: targetId },
      data: { isDeleted: true, deletedAt: new Date(), status: 'Suspended' },
    });
    await recordAuditLog({
      userId: req.user?.id,
      action: 'soft_delete',
      entity: 'staff_user',
      entityId: targetId,
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

adminRouter.get('/audit-logs', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 20));
    const [total, logs] = await Promise.all([
      prisma.auditLog.count(),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);
    res.json({
      logs,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/backup', async (req, res, next) => {
  try {
    const targetPath = typeof req.body?.targetPath === 'string' ? req.body.targetPath.trim() : '';
    if (!targetPath) {
      throw new AppError('targetPath is required for backup', 400, 'VALIDATION_ERROR');
    }

    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    await execFileAsync('pg_dump', ['--dbname', env.DATABASE_URL, '--file', targetPath, '--clean', '--if-exists']);

    await recordAuditLog({
      userId: req.user?.id,
      action: 'create',
      entity: 'database_backup',
      details: { targetPath },
    });

    res.json({ success: true, targetPath });
  } catch (err) {
    next(
      new AppError(
        `Backup failed (ensure pg_dump is installed on PATH): ${err instanceof Error ? err.message : String(err)}`,
        500,
        'BACKUP_FAILED'
      )
    );
  }
});

adminRouter.post('/restore', async (req, res, next) => {
  try {
    const sourcePath = typeof req.body?.sourcePath === 'string' ? req.body.sourcePath.trim() : '';
    if (!sourcePath || !fs.existsSync(sourcePath)) {
      throw new AppError('Valid backup .sql file path is required', 400, 'VALIDATION_ERROR');
    }

    await execFileAsync('psql', ['--dbname', env.DATABASE_URL, '--file', sourcePath]);

    await recordAuditLog({
      userId: req.user?.id,
      action: 'update',
      entity: 'database_restore',
      details: { sourcePath },
    });

    res.json({ success: true });
  } catch (err) {
    next(
      new AppError(
        `Restore failed (ensure psql is installed on PATH): ${err instanceof Error ? err.message : String(err)}`,
        500,
        'RESTORE_FAILED'
      )
    );
  }
});
