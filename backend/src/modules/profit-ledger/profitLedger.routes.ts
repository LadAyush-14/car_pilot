import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';

export const profitLedgerRouter = Router();

// Admin-only Profit & Margin GST ledger
profitLedgerRouter.use(requireAuth, requireAdmin);

interface ProfitRowRaw {
  vehicle_id: string;
  car_number: string;
  make: string;
  model: string;
  variant: string;
  year: number;
  stage: string;
  invoice_number: string | null;
  deal_date: Date | null;
  buyer_name: string | null;
  purchase_price: Prisma.Decimal;
  refurb_total: Prisma.Decimal;
  other_expenses: Prisma.Decimal;
  agent_commission: Prisma.Decimal;
  total_landed_cost: Prisma.Decimal;
  selling_price: Prisma.Decimal;
  profit_amount: Prisma.Decimal;
  gst_amount: Prisma.Decimal;
  profit_net_income: Prisma.Decimal;
}

interface SummaryRaw {
  total_count: number;
  total_selling_price: Prisma.Decimal;
  total_profit_amount: Prisma.Decimal;
  total_gst_amount: Prisma.Decimal;
  total_profit_net_income: Prisma.Decimal;
}

profitLedgerRouter.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 15));
    const filter =
      req.query.filter === 'sold' || req.query.filter === 'active'
        ? req.query.filter
        : 'all';
    const search =
      typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const gstRateRaw = Number(req.query.gstRate);
    const gstRate =
      Number.isFinite(gstRateRaw) && gstRateRaw >= 0 && gstRateRaw <= 50
        ? gstRateRaw
        : 18;

    const stageCondition =
      filter === 'sold'
        ? Prisma.sql`AND v.stage = 'sold'`
        : filter === 'active'
          ? Prisma.sql`AND v.stage <> 'sold'`
          : Prisma.empty;

    const searchPattern = `%${search}%`;
    const searchCondition = search
      ? Prisma.sql`AND (v.car_number ILIKE ${searchPattern} OR v.make ILIKE ${searchPattern} OR v.model ILIKE ${searchPattern})`
      : Prisma.empty;

    const offset = (page - 1) * pageSize;

    const baseCte = Prisma.sql`
      WITH refurb_agg AS (
        SELECT vehicle_id, COALESCE(SUM(amount), 0) AS refurb_total
        FROM refurbishment_entries
        WHERE is_deleted = false
        GROUP BY vehicle_id
      ),
      voucher_agg AS (
        SELECT vehicle_id, COALESCE(SUM(amount), 0) AS other_expenses
        FROM general_expense_vouchers
        WHERE is_deleted = false AND category <> 'Commission Payout' AND vehicle_id IS NOT NULL
        GROUP BY vehicle_id
      ),
      deal_agg AS (
        SELECT DISTINCT ON (vehicle_id)
          vehicle_id,
          invoice_number,
          deal_date,
          buyer_name,
          (agreed_selling_price - discount) AS net_taxable_amount
        FROM final_deals
        WHERE is_deleted = false
        ORDER BY vehicle_id, deal_date DESC
      ),
      vehicle_profit AS (
        SELECT
          v.id AS vehicle_id,
          v.car_number,
          v.make,
          v.model,
          v.variant,
          v.year,
          v.stage,
          d.invoice_number,
          d.deal_date,
          d.buyer_name,
          v.purchase_price,
          COALESCE(r.refurb_total, 0) AS refurb_total,
          COALESCE(gv.other_expenses, 0) AS other_expenses,
          v.agent_commission,
          (
            v.purchase_price
            + COALESCE(r.refurb_total, 0)
            + COALESCE(gv.other_expenses, 0)
            + v.agent_commission
          ) AS total_landed_cost,
          CASE
            WHEN v.stage = 'sold' AND d.net_taxable_amount IS NOT NULL THEN d.net_taxable_amount
            ELSE v.target_selling_price
          END AS selling_price
        FROM vehicles v
        LEFT JOIN refurb_agg r ON r.vehicle_id = v.id
        LEFT JOIN voucher_agg gv ON gv.vehicle_id = v.id
        LEFT JOIN deal_agg d ON d.vehicle_id = v.id
        WHERE v.is_deleted = false
        ${stageCondition}
        ${searchCondition}
      ),
      computed AS (
        SELECT
          *,
          (selling_price - total_landed_cost) AS profit_amount,
          CASE
            WHEN (selling_price - total_landed_cost) > 0 AND ${gstRate}::numeric > 0
              THEN ROUND(((selling_price - total_landed_cost) * ${gstRate}::numeric) / (100.0 + ${gstRate}::numeric))
            ELSE 0
          END AS gst_amount
        FROM vehicle_profit
      ),
      final_rows AS (
        SELECT
          *,
          (profit_amount - gst_amount) AS profit_net_income
        FROM computed
      )
    `;

    const [summaryRows, pagedRows] = await Promise.all([
      prisma.$queryRaw<SummaryRaw[]>`
        ${baseCte}
        SELECT
          COUNT(*)::int AS total_count,
          COALESCE(SUM(selling_price), 0) AS total_selling_price,
          COALESCE(SUM(profit_amount), 0) AS total_profit_amount,
          COALESCE(SUM(gst_amount), 0) AS total_gst_amount,
          COALESCE(SUM(profit_net_income), 0) AS total_profit_net_income
        FROM final_rows
      `,
      prisma.$queryRaw<ProfitRowRaw[]>`
        ${baseCte}
        SELECT *
        FROM final_rows
        ORDER BY COALESCE(deal_date, CURRENT_TIMESTAMP) DESC, car_number ASC
        LIMIT ${pageSize} OFFSET ${offset}
      `,
    ]);

    const sumRow = summaryRows[0];
    const total = sumRow?.total_count ?? 0;
    const totalSellingPrice = Number(sumRow?.total_selling_price ?? 0);
    const totalProfitAmount = Number(sumRow?.total_profit_amount ?? 0);
    const totalGstAmount = Number(sumRow?.total_gst_amount ?? 0);
    const totalProfitNetIncome = Number(sumRow?.total_profit_net_income ?? 0);
    const portfolioNetMarginPct =
      totalSellingPrice > 0
        ? Math.round((totalProfitNetIncome / totalSellingPrice) * 10000) / 100
        : 0;

    res.json({
      gstRate,
      summary: {
        totalCount: total,
        totalSellingPrice,
        totalProfitAmount,
        totalGstAmount,
        totalProfitNetIncome,
        portfolioNetMarginPct,
      },
      ledger: pagedRows.map((row) => ({
        vehicleId: row.vehicle_id,
        carNumber: row.car_number,
        vehicleLabel: `${row.make} ${row.model} ${row.variant}`.trim(),
        year: row.year,
        stage: row.stage,
        invoiceNumber: row.invoice_number,
        dealDate: row.deal_date,
        buyerName: row.buyer_name,
        purchasePrice: Number(row.purchase_price),
        refurbCost: Number(row.refurb_total),
        otherExpenses: Number(row.other_expenses),
        agentCommission: Number(row.agent_commission),
        totalLandedCost: Number(row.total_landed_cost),
        sellingPrice: Number(row.selling_price),
        profitAmount: Number(row.profit_amount),
        gstAmount: Number(row.gst_amount),
        profitNetIncome: Number(row.profit_net_income),
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (err) {
    next(err);
  }
});

function csvEscape(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

profitLedgerRouter.get('/export.csv', async (req, res, next) => {
  try {
    const gstRateRaw = Number(req.query.gstRate);
    const gstRate =
      Number.isFinite(gstRateRaw) && gstRateRaw >= 0 && gstRateRaw <= 50
        ? gstRateRaw
        : 18;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="motorledger-profit-ledger.csv"');
    res.write('Car Number,Vehicle,Stage,Invoice,Purchase Price,Refurbishment,Other Expenses,Agent Commission,Landed Cost,Selling Price,Gross Profit,Margin GST,Profit Net Income\n');

    const batchSize = 500;
    let offset = 0;
    while (true) {
      const batch = await prisma.$queryRaw<ProfitRowRaw[]>`
        WITH refurb_agg AS (
          SELECT vehicle_id, COALESCE(SUM(amount), 0) AS refurb_total
          FROM refurbishment_entries WHERE is_deleted = false GROUP BY vehicle_id
        ),
        voucher_agg AS (
          SELECT vehicle_id, COALESCE(SUM(amount), 0) AS other_expenses
          FROM general_expense_vouchers WHERE is_deleted = false AND category <> 'Commission Payout' AND vehicle_id IS NOT NULL GROUP BY vehicle_id
        ),
        deal_agg AS (
          SELECT DISTINCT ON (vehicle_id) vehicle_id, invoice_number, deal_date, buyer_name, (agreed_selling_price - discount) AS net_taxable_amount
          FROM final_deals WHERE is_deleted = false ORDER BY vehicle_id, deal_date DESC
        ),
        vp AS (
          SELECT
            v.id AS vehicle_id, v.car_number, v.make, v.model, v.variant, v.year, v.stage,
            d.invoice_number, d.deal_date, d.buyer_name, v.purchase_price,
            COALESCE(r.refurb_total, 0) AS refurb_total,
            COALESCE(gv.other_expenses, 0) AS other_expenses,
            v.agent_commission,
            (v.purchase_price + COALESCE(r.refurb_total, 0) + COALESCE(gv.other_expenses, 0) + v.agent_commission) AS total_landed_cost,
            CASE WHEN v.stage = 'sold' AND d.net_taxable_amount IS NOT NULL THEN d.net_taxable_amount ELSE v.target_selling_price END AS selling_price
          FROM vehicles v
          LEFT JOIN refurb_agg r ON r.vehicle_id = v.id
          LEFT JOIN voucher_agg gv ON gv.vehicle_id = v.id
          LEFT JOIN deal_agg d ON d.vehicle_id = v.id
          WHERE v.is_deleted = false
        ),
        comp AS (
          SELECT *, (selling_price - total_landed_cost) AS profit_amount,
            CASE WHEN (selling_price - total_landed_cost) > 0 AND ${gstRate}::numeric > 0
              THEN ROUND(((selling_price - total_landed_cost) * ${gstRate}::numeric) / (100.0 + ${gstRate}::numeric))
              ELSE 0 END AS gst_amount
          FROM vp
        )
        SELECT *, (profit_amount - gst_amount) AS profit_net_income
        FROM comp
        ORDER BY car_number ASC
        LIMIT ${batchSize} OFFSET ${offset}
      `;

      if (batch.length === 0) break;

      for (const r of batch) {
        const line = [
          csvEscape(r.car_number),
          csvEscape(`${r.make} ${r.model} ${r.variant}`.trim()),
          csvEscape(r.stage),
          csvEscape(r.invoice_number),
          csvEscape(Number(r.purchase_price)),
          csvEscape(Number(r.refurb_total)),
          csvEscape(Number(r.other_expenses)),
          csvEscape(Number(r.agent_commission)),
          csvEscape(Number(r.total_landed_cost)),
          csvEscape(Number(r.selling_price)),
          csvEscape(Number(r.profit_amount)),
          csvEscape(Number(r.gst_amount)),
          csvEscape(Number(r.profit_net_income)),
        ].join(',') + '\n';
        res.write(line);
      }

      if (batch.length < batchSize) break;
      offset += batchSize;
    }

    res.end();
  } catch (err) {
    next(err);
  }
});
