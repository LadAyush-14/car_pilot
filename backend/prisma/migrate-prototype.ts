import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { INITIAL_DEALERSHIP_STATE } from '../../../src/data/seedData';

const prisma = new PrismaClient();

function parseMaxSeq(codes: string[], prefix: string, year: number): number {
  let maxVal = 0;
  const tag = `${prefix}-${year}-`;
  for (const code of codes) {
    if (code.startsWith(tag)) {
      const n = Number(code.slice(tag.length));
      if (Number.isFinite(n) && n > maxVal) maxVal = n;
    }
  }
  return maxVal;
}

async function main() {
  const data = INITIAL_DEALERSHIP_STATE;

  // 1. Update Dealership Profile & Approvers
  const existingProfile = await prisma.dealershipProfile.findFirst({
    where: { isDeleted: false },
  });

  const profile = existingProfile
    ? await prisma.dealershipProfile.update({
        where: { id: existingProfile.id },
        data: {
          name: data.profile.name,
          gstin: data.profile.gstin,
          address: data.profile.address,
          phone: data.profile.phone,
          defaultGstRate: data.profile.defaultGstRate,
        },
      })
    : await prisma.dealershipProfile.create({
        data: {
          name: data.profile.name,
          gstin: data.profile.gstin,
          address: data.profile.address,
          phone: data.profile.phone,
          defaultGstRate: data.profile.defaultGstRate,
        },
      });

  for (const approverName of data.profile.approvers) {
    const exists = await prisma.approver.findFirst({
      where: { profileId: profile.id, name: approverName, isDeleted: false },
    });
    if (!exists) {
      await prisma.approver.create({
        data: { profileId: profile.id, name: approverName, isActive: true },
      });
    }
  }

  // 2. Agents
  for (const a of data.agents) {
    await prisma.agent.upsert({
      where: { id: a.id },
      update: {},
      create: {
        id: a.id,
        name: a.name,
        agencyName: a.agencyName,
        phone: a.phone,
        city: a.city,
        pan: a.pan,
        defaultCommissionNote: a.defaultCommissionNote,
      },
    });
  }

  // 3. Vehicles, Owners, Documents & Outgoing Payments
  for (const v of data.vehicles) {
    const existingVeh = await prisma.vehicle.findUnique({ where: { id: v.id } });
    if (!existingVeh) {
      await prisma.vehicle.create({
        data: {
          id: v.id,
          carNumber: v.carNumber.replace(/[\s-]/g, '').toUpperCase(),
          make: v.make,
          model: v.model,
          variant: v.variant,
          year: v.year,
          fuelType: v.fuelType,
          color: v.color,
          odometerKm: v.odometerKm,
          isHypothecated: v.isHypothecated,
          purchaseDate: new Date(v.purchaseDate),
          purchasePrice: v.purchasePrice,
          purchaseSource: v.purchaseSource,
          agentId: v.agentId ?? null,
          agentCommission: v.agentCommission,
          agentCommissionPaid: v.agentCommissionPaid,
          agentCommissionVoucherNo: v.agentCommissionVoucherNo ?? null,
          stage: v.stage,
          approvalStatus: v.approvalStatus,
          approvedBy: v.approvedBy ?? null,
          approvedAt: v.approvedAt ? new Date(v.approvedAt) : null,
          approvalNotes: v.approvalNotes ?? null,
          targetSellingPrice: v.targetSellingPrice,
        },
      });

      for (let i = 0; i < v.owners.length; i++) {
        const o = v.owners[i];
        await prisma.vehicleOwner.create({
          data: {
            id: o.id,
            vehicleId: v.id,
            ownerOrder: i + 1,
            name: o.name,
            contact: o.contact,
            pan: o.pan,
            aadhaar: o.aadhaar.replace(/\s+/g, ''),
            address: o.address,
          },
        });
        if (o.transferPapers) {
          await prisma.ownerTransferPaper.create({
            data: {
              ownerId: o.id,
              status: o.transferPapers.status,
              referenceNo: o.transferPapers.referenceNo,
              transferDate: o.transferPapers.transferDate,
              notes: o.transferPapers.notes,
            },
          });
        }
      }

      const docEntries = Object.entries(v.documents) as Array<[string, string]>;
      for (const [docType, status] of docEntries) {
        await prisma.vehicleDocument.create({
          data: { vehicleId: v.id, docType, status },
        });
      }

      for (const p of v.outgoingPayments) {
        await prisma.outgoingPayment.create({
          data: {
            id: p.id,
            vehicleId: v.id,
            stageLabel: p.stageLabel,
            amount: p.amount,
            paymentDate: new Date(p.date),
            mode: p.mode,
            bankName: p.bankName,
            referenceNo: p.referenceNo,
            notes: p.notes ?? null,
          },
        });
      }
    }
  }

  // 4. Refurbishments
  for (const r of data.refurbishments) {
    await prisma.refurbishmentEntry.upsert({
      where: { id: r.id },
      update: {},
      create: {
        id: r.id,
        vehicleId: r.vehicleId,
        voucherNo: r.voucherNo,
        category: r.category,
        amount: r.amount,
        entryDate: new Date(r.date),
        isOutsideRepair: r.isOutsideRepair,
        externalWorkshop: r.externalWorkshop ?? null,
        externalMechanicName: r.externalMechanicName ?? null,
        externalMechanicPhone: r.externalMechanicPhone ?? null,
        description: r.description,
        paymentMode: r.paymentMode,
        bankName: r.bankName ?? null,
      },
    });
  }

  // 5. General Expense Vouchers
  for (const g of data.generalVouchers) {
    await prisma.generalExpenseVoucher.upsert({
      where: { id: g.id },
      update: {},
      create: {
        id: g.id,
        voucherNo: g.voucherNo,
        voucherDate: new Date(g.date),
        category: g.category,
        payee: g.payee,
        amount: g.amount,
        paymentMode: g.paymentMode,
        bankName: g.bankName ?? null,
        vehicleId: g.vehicleId ?? null,
        description: g.description,
      },
    });
  }

  // 6. CRM Leads
  for (const l of data.leads) {
    const existingLead = await prisma.crmLead.findUnique({ where: { id: l.id } });
    if (!existingLead) {
      await prisma.crmLead.create({
        data: {
          id: l.id,
          name: l.name,
          phone: l.phone,
          source: l.source,
          stage: l.stage,
          budget: l.budget,
          nextFollowUpDate: new Date(l.nextFollowUpDate),
          visitDate: l.visitDate ? new Date(l.visitDate) : null,
          assignedTo: l.assignedTo,
          notes: l.notes,
          interestedVehicles: {
            create: l.interestedVehicleIds.map((vehicleId) => ({ vehicleId })),
          },
        },
      });
    }
  }

  // 7. Final Deals
  for (const d of data.deals) {
    const existingDeal = await prisma.finalDeal.findUnique({ where: { id: d.id } });
    if (!existingDeal) {
      await prisma.finalDeal.create({
        data: {
          id: d.id,
          vehicleId: d.vehicleId,
          leadId: d.leadId ?? null,
          invoiceNumber: d.invoiceNumber,
          dealDate: new Date(d.dealDate),
          buyerName: d.buyerName,
          buyerPhone: d.buyerPhone,
          buyerPan: d.buyerPan,
          buyerAadhaar: d.buyerAadhaar.replace(/\s+/g, ''),
          buyerAddress: d.buyerAddress,
          agreedSellingPrice: d.agreedSellingPrice,
          discount: d.discount ?? 0,
          gstRate: d.gstRate,
          appliedGstAmount: d.appliedGstAmount ?? null,
          tokenAmount: d.tokenAmount ?? 0,
          isFinanced: d.isFinanced,
          paymentEntries: {
            create: (d.paymentEntries ?? []).map((p) => ({
              id: p.id,
              mode: p.mode,
              amount: p.amount,
              reference: p.reference ?? null,
            })),
          },
          ...(d.isFinanced && d.bankLoan
            ? { bankLoan: { create: d.bankLoan } }
            : {}),
          ownershipTransfer: {
            create: {
              status: d.ownershipTransfer.status,
              rtoApplicationNo: d.ownershipTransfer.rtoApplicationNo,
              rtoOffice: d.ownershipTransfer.rtoOffice,
              submittedDate: d.ownershipTransfer.submittedDate,
              completedDate: d.ownershipTransfer.completedDate ?? null,
              notes: d.ownershipTransfer.notes,
            },
          },
        },
      });
    }
  }

  // 8. References, RTO Tasks, Insurance Tasks
  for (const ref of data.references) {
    await prisma.referenceRecord.upsert({
      where: { id: ref.id },
      update: {},
      create: {
        id: ref.id,
        rfCode: ref.rfCode,
        referrerName: ref.referrerName,
        referrerPhone: ref.referrerPhone,
        context: ref.context,
        linkedVehicleId: ref.linkedVehicleId ?? null,
        linkedLeadId: ref.linkedLeadId ?? null,
        referralFee: ref.referralFee,
        status: ref.status,
        recordDate: new Date(ref.date),
        notes: ref.notes,
      },
    });
  }

  for (const rto of data.rtoTasks) {
    await prisma.rtoWorkItem.upsert({
      where: { id: rto.id },
      update: {},
      create: {
        id: rto.id,
        vehicleId: rto.vehicleId,
        workType: rto.workType,
        rtoOffice: rto.rtoOffice,
        rtoAgentName: rto.rtoAgentName,
        govtFee: rto.govtFee,
        serviceCharge: rto.serviceCharge,
        status: rto.status,
        submittedDate: new Date(rto.submittedDate),
        notes: rto.notes,
      },
    });
  }

  for (const ins of data.insuranceTasks) {
    await prisma.insuranceWorkItem.upsert({
      where: { id: ins.id },
      update: {},
      create: {
        id: ins.id,
        vehicleId: ins.vehicleId,
        workType: ins.workType,
        insurer: ins.insurer,
        policyNumber: ins.policyNumber,
        expiryDate: new Date(ins.expiryDate),
        premiumAmount: ins.premiumAmount,
        status: ins.status,
        notes: ins.notes,
      },
    });
  }

  // 9. Sync Sequences
  const year = 2026;
  const maxVch = parseMaxSeq(
    [...data.refurbishments.map((r) => r.voucherNo), ...data.generalVouchers.map((g) => g.voucherNo)],
    'VCH',
    year
  );
  const maxInv = parseMaxSeq(data.deals.map((d) => d.invoiceNumber), 'INV', year);
  const maxRf = parseMaxSeq(data.references.map((r) => r.rfCode), 'RF', year);

  for (const [prefix, lastValue] of [
    ['VCH', maxVch],
    ['INV', maxInv],
    ['RF', maxRf],
  ] as const) {
    await prisma.sequence.upsert({
      where: { prefix_year: { prefix, year } },
      update: { lastValue },
      create: { prefix, year, lastValue },
    });
  }

  console.log(
    `Prototype data migrated: ${data.agents.length} agents, ${data.vehicles.length} vehicles, ${data.refurbishments.length} refurbs, ${data.generalVouchers.length} general vouchers, ${data.leads.length} leads, ${data.deals.length} deals, ${data.references.length} references, ${data.rtoTasks.length} RTO tasks, ${data.insuranceTasks.length} insurance tasks.`
  );
}

main()
  .catch((err) => {
    console.error('Prototype migration failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
