import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';
import { validateBody } from '../../middleware/validate';
import { AppError } from '../../middleware/errorHandler';
import { fromPaise, toPaise } from '../../utils/money';
import { nextSequenceNumber } from '../../utils/sequence';
import {
  indianAadhaarSchema,
  indianPanSchema,
  indianPhoneSchema,
  positiveMoneySchema,
} from '@motorledger/shared';

export const dealsRouter = Router();
dealsRouter.use(requireAuth, requireAdmin);

const createDealSchema = z.object({
  vehicleId: z.string().min(1),
  leadId: z.string().optional().nullable(),
  dealDate: z.string().min(1),
  buyerName: z.string().min(1),
  buyerPhone: indianPhoneSchema,
  buyerPan: indianPanSchema.default(''),
  buyerAadhaar: indianAadhaarSchema.default(''),
  buyerAddress: z.string().default(''),
  agreedSellingPrice: positiveMoneySchema,
  discount: positiveMoneySchema.default(0),
  gstRate: z.number().min(0).max(28).default(18),
  // Privacy rule: only resulting appliedGstAmount is stored; custom basis amount is NEVER stored
  appliedGstAmount: positiveMoneySchema.optional().nullable(),
  tokenAmount: positiveMoneySchema.default(0),
  isFinanced: z.boolean().default(false),
  paymentEntries: z
    .array(
      z.object({
        mode: z.enum(['Cash', 'UPI', 'Netbanking', 'Bank Transfer', 'Cheque', 'Card']),
        amount: positiveMoneySchema,
        reference: z.string().optional(),
      })
    )
    .default([]),
  bankLoan: z
    .object({
      bankName: z.string().min(1),
      loanAmount: positiveMoneySchema,
      downPayment: positiveMoneySchema,
      sanctionStatus: z.enum(['Applied', 'Sanctioned', 'Disbursed']),
      dsaName: z.string().default(''),
      loanRefNo: z.string().default(''),
    })
    .optional()
    .nullable(),
  ownershipTransfer: z
    .object({
      status: z
        .enum(['not_started', 'rto_submitted', 'in_process', 'transferred'])
        .default('not_started'),
      rtoApplicationNo: z.string().default(''),
      rtoOffice: z.string().default(''),
      submittedDate: z.string().default(''),
      notes: z.string().default(''),
    })
    .optional(),
});

dealsRouter.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 12));
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const financing = typeof req.query.financing === 'string' ? req.query.financing : 'all';
    const transferStatus = typeof req.query.transferStatus === 'string' ? req.query.transferStatus : 'all';

    const where = {
      isDeleted: false,
      ...(financing === 'financed' ? { isFinanced: true } : financing === 'cash' ? { isFinanced: false } : {}),
      ...(transferStatus !== 'all' ? { ownershipTransfer: { status: transferStatus } } : {}),
      ...(search
        ? {
            OR: [
              { invoiceNumber: { contains: search, mode: 'insensitive' as const } },
              { buyerName: { contains: search, mode: 'insensitive' as const } },
              { buyerPan: { contains: search, mode: 'insensitive' as const } },
              { vehicle: { carNumber: { contains: search, mode: 'insensitive' as const } } },
            ],
          }
        : {}),
    };

    const [total, deals, profile] = await Promise.all([
      prisma.finalDeal.count({ where }),
      prisma.finalDeal.findMany({
        where,
        include: {
          vehicle: {
            select: {
              id: true,
              carNumber: true,
              make: true,
              model: true,
              variant: true,
              year: true,
              fuelType: true,
              color: true,
            },
          },
          paymentEntries: { where: { isDeleted: false } },
          bankLoan: true,
          ownershipTransfer: true,
        },
        orderBy: { dealDate: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.dealershipProfile.findFirst({ where: { isDeleted: false } }),
    ]);

    res.json({
      profile,
      deals: deals.map((d) => {
        const netSellingPrice = Number(d.agreedSellingPrice) - Number(d.discount);
        const gstAmount =
          d.appliedGstAmount !== null
            ? Number(d.appliedGstAmount)
            : Math.round(netSellingPrice * (Number(d.gstRate) / 100) * 100) / 100;
        const grandTotal = Math.round((netSellingPrice + gstAmount) * 100) / 100;

        return {
          ...d,
          agreedSellingPrice: Number(d.agreedSellingPrice),
          discount: Number(d.discount),
          gstRate: Number(d.gstRate),
          appliedGstAmount: d.appliedGstAmount !== null ? Number(d.appliedGstAmount) : null,
          computedGstAmount: gstAmount,
          grandTotal,
          tokenAmount: Number(d.tokenAmount),
          paymentEntries: d.paymentEntries.map((p) => ({ ...p, amount: Number(p.amount) })),
          bankLoan: d.bankLoan
            ? {
                ...d.bankLoan,
                loanAmount: Number(d.bankLoan.loanAmount),
                downPayment: Number(d.bankLoan.downPayment),
              }
            : null,
        };
      }),
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    });
  } catch (err) {
    next(err);
  }
});

dealsRouter.post('/', validateBody(createDealSchema), async (req, res, next) => {
  try {
    const data = req.body as z.infer<typeof createDealSchema>;

    // Reconcile Token + Payment Entries + Bank Loan against Net Selling Amount EXCLUDING GST
    const netSellingPaise = toPaise(data.agreedSellingPrice) - toPaise(data.discount);
    if (netSellingPaise <= 0) {
      throw new AppError('Net selling price must be greater than 0', 400, 'INVALID_PRICE');
    }

    const tokenPaise = toPaise(data.tokenAmount);
    const entriesPaise = data.paymentEntries.reduce((acc, e) => acc + toPaise(e.amount), 0);
    const loanPaise = data.isFinanced && data.bankLoan ? toPaise(data.bankLoan.loanAmount) : 0;
    const totalAllocatedPaise = tokenPaise + entriesPaise + loanPaise;

    if (totalAllocatedPaise !== netSellingPaise) {
      throw new AppError(
        `Payment reconciliation mismatch: allocated ₹${fromPaise(totalAllocatedPaise)} vs Net Selling Amount (excl. GST) ₹${fromPaise(netSellingPaise)}`,
        400,
        'PAYMENT_RECONCILIATION_MISMATCH'
      );
    }

    const deal = await prisma.$transaction(async (tx) => {
      const invoiceNumber = await nextSequenceNumber('INV', tx);

      const created = await tx.finalDeal.create({
        data: {
          vehicleId: data.vehicleId,
          leadId: data.leadId ?? null,
          invoiceNumber,
          dealDate: new Date(data.dealDate),
          buyerName: data.buyerName,
          buyerPhone: data.buyerPhone,
          buyerPan: data.buyerPan,
          buyerAadhaar: data.buyerAadhaar,
          buyerAddress: data.buyerAddress,
          agreedSellingPrice: data.agreedSellingPrice,
          discount: data.discount,
          gstRate: data.gstRate,
          appliedGstAmount: data.appliedGstAmount ?? null,
          tokenAmount: data.tokenAmount,
          isFinanced: data.isFinanced,
          paymentEntries: {
            create: data.paymentEntries.map((p) => ({
              mode: p.mode,
              amount: p.amount,
              reference: p.reference ?? null,
            })),
          },
          ...(data.isFinanced && data.bankLoan
            ? {
                bankLoan: {
                  create: data.bankLoan,
                },
              }
            : {}),
          ownershipTransfer: {
            create: data.ownershipTransfer ?? {
              status: 'not_started',
              rtoApplicationNo: '',
              rtoOffice: '',
              submittedDate: '',
              notes: '',
            },
          },
        },
        include: {
          paymentEntries: true,
          bankLoan: true,
          ownershipTransfer: true,
        },
      });

      // Mark vehicle as sold
      await tx.vehicle.update({
        where: { id: data.vehicleId },
        data: { stage: 'sold' },
      });

      // Mark linked CRM lead as closed_won
      if (data.leadId) {
        await tx.crmLead.update({
          where: { id: data.leadId },
          data: { stage: 'closed_won' },
        });
      }

      // Automatically sync an RTO RC Name Transfer task
      await tx.rtoWorkItem.create({
        data: {
          vehicleId: data.vehicleId,
          workType: 'RC Name Transfer',
          rtoOffice: data.ownershipTransfer?.rtoOffice || 'Local RTO',
          rtoAgentName: 'Assigned RTO Desk',
          govtFee: 0,
          serviceCharge: 0,
          status: 'Pending',
          submittedDate: new Date(data.dealDate),
          notes: `Auto-synced from Final Deal ${invoiceNumber} for buyer ${data.buyerName}`,
        },
      });

      return created;
    });

    res.status(201).json({ deal });
  } catch (err) {
    next(err);
  }
});

dealsRouter.put('/:id', validateBody(createDealSchema), async (req, res, next) => {
  try {
    const dealId = String(req.params.id);
    const data = req.body as z.infer<typeof createDealSchema>;

    const netSellingPaise = toPaise(data.agreedSellingPrice) - toPaise(data.discount);
    if (netSellingPaise <= 0) {
      throw new AppError('Net selling price must be greater than 0', 400, 'INVALID_PRICE');
    }

    const tokenPaise = toPaise(data.tokenAmount);
    const entriesPaise = data.paymentEntries.reduce((acc, e) => acc + toPaise(e.amount), 0);
    const loanPaise = data.isFinanced && data.bankLoan ? toPaise(data.bankLoan.loanAmount) : 0;
    const totalAllocatedPaise = tokenPaise + entriesPaise + loanPaise;

    if (totalAllocatedPaise !== netSellingPaise) {
      throw new AppError(
        `Payment reconciliation mismatch: allocated ₹${fromPaise(totalAllocatedPaise)} vs Net Selling Amount (excl. GST) ₹${fromPaise(netSellingPaise)}`,
        400,
        'PAYMENT_RECONCILIATION_MISMATCH'
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.dealPaymentEntry.updateMany({
        where: { dealId, isDeleted: false },
        data: { isDeleted: true, deletedAt: new Date() },
      });

      const deal = await tx.finalDeal.update({
        where: { id: dealId },
        data: {
          dealDate: new Date(data.dealDate),
          buyerName: data.buyerName,
          buyerPhone: data.buyerPhone,
          buyerPan: data.buyerPan,
          buyerAadhaar: data.buyerAadhaar,
          buyerAddress: data.buyerAddress,
          agreedSellingPrice: data.agreedSellingPrice,
          discount: data.discount,
          gstRate: data.gstRate,
          appliedGstAmount: data.appliedGstAmount ?? null,
          tokenAmount: data.tokenAmount,
          isFinanced: data.isFinanced,
          paymentEntries: {
            create: data.paymentEntries.map((p) => ({
              mode: p.mode,
              amount: p.amount,
              reference: p.reference ?? null,
            })),
          },
        },
        include: {
          paymentEntries: { where: { isDeleted: false } },
          bankLoan: true,
          ownershipTransfer: true,
        },
      });

      if (data.isFinanced && data.bankLoan) {
        await tx.bankLoanDetail.upsert({
          where: { dealId },
          update: { ...data.bankLoan, isDeleted: false, deletedAt: null },
          create: { dealId, ...data.bankLoan },
        });
      }

      if (data.ownershipTransfer) {
        await tx.buyerOwnershipTransfer.upsert({
          where: { dealId },
          update: { ...data.ownershipTransfer, isDeleted: false, deletedAt: null },
          create: { dealId, ...data.ownershipTransfer },
        });
      }

      return deal;
    });

    res.json({ deal: updated });
  } catch (err) {
    next(err);
  }
});

dealsRouter.delete('/:id', async (req, res, next) => {
  try {
    await prisma.finalDeal.update({
      where: { id: String(req.params.id) },
      data: { isDeleted: true, deletedAt: new Date() },
    });
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});
