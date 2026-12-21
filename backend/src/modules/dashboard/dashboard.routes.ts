import { Prisma } from '@prisma/client';
import { Router } from 'express';
import { prisma } from '../../config/db';
import { requireAuth } from '../../middleware/auth';
import { requireAdmin } from '../../middleware/rbac';

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth, requireAdmin);

dashboardRouter.get('/overview', async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(req.query.pageSize) || 8));
    const offset = (page - 1) * pageSize;

    const [
      stockKpiRows,
      expenseKpiRows,
      closedProfitRows,
      stockDistRows,
      refurbCatRows,
      crmFunnelRows,
      costVsSellingRows,
      pendingApprovals,
      pendingRto,
      expiringInsurance,
      lifecycleCountRows,
      lifecycleRows,
    ] = await Promise.all([
      // 1. Active Stock Capital & Purchase Balance Payable
      prisma.$queryRaw<
        Array<{ active_stock_capital: Prisma.Decimal; purchase_balance_payable: Prisma.Decimal }>
      >`
        WITH paid_agg AS (
          SELECT vehicle_id, COALESCE(SUM(amount), 0) AS paid_amount
          FROM outgoing_payments
          WHERE is_deleted = false
          GROUP BY vehicle_id
        )
        SELECT
          COALESCE(SUM(v.purchase_price) FILTER (WHERE v.stage <> 'sold'), 0) AS active_stock_capital,
          COALESCE(SUM(GREATEST(0, v.purchase_price - COALESCE(p.paid_amount, 0))) FILTER (WHERE v.stage <> 'sold'), 0) AS purchase_balance_payable
        FROM vehicles v
        LEFT JOIN paid_agg p ON p.vehicle_id = v.id
        WHERE v.is_deleted = false
      `,

      // 2. Refurbishment & Non-Commission Vouchers
      prisma.$queryRaw<Array<{ total_ops_spend: Prisma.Decimal }>>`
        SELECT (
          (SELECT COALESCE(SUM(amount), 0) FROM refurbishment_entries WHERE is_deleted = false)
          +
          (SELECT COALESCE(SUM(amount), 0) FROM general_expense_vouchers WHERE is_deleted = false AND category <> 'Commission Payout')
        ) AS total_ops_spend
      `,

      // 3. Closed Deal Net Profit (after 18/118 Margin GST)
      prisma.$queryRaw<Array<{ closed_deal_net_profit: Prisma.Decimal }>>`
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
        deal_profits AS (
          SELECT
            (fd.agreed_selling_price - fd.discount) AS net_selling,
            (v.purchase_price + COALESCE(r.refurb_total, 0) + COALESCE(gv.other_expenses, 0) + v.agent_commission) AS landed_cost
          FROM final_deals fd
          JOIN vehicles v ON v.id = fd.vehicle_id
          LEFT JOIN refurb_agg r ON r.vehicle_id = v.id
          LEFT JOIN voucher_agg gv ON gv.vehicle_id = v.id
          WHERE fd.is_deleted = false AND v.is_deleted = false
        ),
        with_gst AS (
          SELECT
            (net_selling - landed_cost) AS gross_profit,
            CASE
              WHEN (net_selling - landed_cost) > 0
                THEN ROUND(((net_selling - landed_cost) * 18.0) / 118.0)
              ELSE 0
            END AS margin_gst
          FROM deal_profits
        )
        SELECT COALESCE(SUM(gross_profit - margin_gst), 0) AS closed_deal_net_profit
        FROM with_gst
      `,

      // 4. Stock Distribution by stage
      prisma.$queryRaw<Array<{ stage: string; count: number; capital: Prisma.Decimal }>>`
        SELECT stage, COUNT(*)::int AS count, COALESCE(SUM(purchase_price), 0) AS capital
        FROM vehicles
        WHERE is_deleted = false
        GROUP BY stage
      `,

      // 5. Refurbishment Spend by Category
      prisma.$queryRaw<Array<{ category: string; total: Prisma.Decimal }>>`
        SELECT category, COALESCE(SUM(amount), 0) AS total
        FROM refurbishment_entries
        WHERE is_deleted = false
        GROUP BY category
        ORDER BY total DESC
      `,

      // 6. CRM Funnel
      prisma.$queryRaw<Array<{ stage: string; count: number }>>`
        SELECT stage, COUNT(*)::int AS count
        FROM crm_leads
        WHERE is_deleted = false
        GROUP BY stage
      `,

      // 7. Vehicle Cost vs Selling Value (top 8 recent)
      prisma.$queryRaw<
        Array<{
          id: string;
          car_number: string;
          make: string;
          model: string;
          landed_cost: Prisma.Decimal;
          selling_value: Prisma.Decimal;
        }>
      >`
        WITH refurb_agg AS (
          SELECT vehicle_id, COALESCE(SUM(amount), 0) AS refurb_total
          FROM refurbishment_entries
          WHERE is_deleted = false
          GROUP BY vehicle_id
        )
        SELECT
          v.id,
          v.car_number,
          v.make,
          v.model,
          (v.purchase_price + COALESCE(r.refurb_total, 0) + v.agent_commission) AS landed_cost,
          v.target_selling_price AS selling_value
        FROM vehicles v
        LEFT JOIN refurb_agg r ON r.vehicle_id = v.id
        WHERE v.is_deleted = false
        ORDER BY v.created_at DESC
        LIMIT 8
      `,

      // 8. Pending Operations Queue
      prisma.vehicle.findMany({
        where: { isDeleted: false, approvalStatus: 'pending_approval' },
        select: { id: true, carNumber: true, make: true, model: true },
        take: 5,
      }),
      prisma.rtoWorkItem.findMany({
        where: { isDeleted: false, status: { not: 'Completed' } },
        select: {
          id: true,
          workType: true,
          status: true,
          vehicle: { select: { carNumber: true } },
        },
        take: 5,
      }),
      prisma.insuranceWorkItem.findMany({
        where: {
          isDeleted: false,
          expiryDate: { lte: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) },
        },
        select: {
          id: true,
          policyNumber: true,
          expiryDate: true,
          vehicle: { select: { carNumber: true } },
        },
        take: 5,
      }),

      // 9. Paginated Vehicle Lifecycle Ledger
      prisma.$queryRaw<Array<{ total: number }>>`
        SELECT COUNT(*)::int AS total FROM vehicles WHERE is_deleted = false
      `,
      prisma.$queryRaw<
        Array<{
          id: string;
          car_number: string;
          make: string;
          model: string;
          stage: string;
          approval_status: string;
          purchase_price: Prisma.Decimal;
          refurb_total: Prisma.Decimal;
          target_selling_price: Prisma.Decimal;
        }>
      >`
        WITH refurb_agg AS (
          SELECT vehicle_id, COALESCE(SUM(amount), 0) AS refurb_total
          FROM refurbishment_entries
          WHERE is_deleted = false
          GROUP BY vehicle_id
        )
        SELECT
          v.id,
          v.car_number,
          v.make,
          v.model,
          v.stage,
          v.approval_status,
          v.purchase_price,
          COALESCE(r.refurb_total, 0) AS refurb_total,
          v.target_selling_price
        FROM vehicles v
        LEFT JOIN refurb_agg r ON r.vehicle_id = v.id
        WHERE v.is_deleted = false
        ORDER BY v.updated_at DESC
        LIMIT ${pageSize} OFFSET ${offset}
      `,
    ]);

    const totalVehicles = lifecycleCountRows[0]?.total ?? 0;

    res.json({
      kpis: {
        activeStockCapital: Number(stockKpiRows[0]?.active_stock_capital ?? 0),
        purchaseBalancePayable: Number(stockKpiRows[0]?.purchase_balance_payable ?? 0),
        refurbishmentAndVouchers: Number(expenseKpiRows[0]?.total_ops_spend ?? 0),
        closedDealNetProfit: Number(closedProfitRows[0]?.closed_deal_net_profit ?? 0),
      },
      charts: {
        costVsSelling: costVsSellingRows.map((r) => {
          const cost = Number(r.landed_cost);
          const selling = Number(r.selling_value);
          const netProfit = selling - cost;
          const marginPct = selling > 0 ? Math.round((netProfit / selling) * 1000) / 10 : 0;
          return {
            id: r.id,
            carNumber: r.car_number,
            fullName: `${r.make} ${r.model}`,
            cost,
            selling,
            costLakhs: Math.round((cost / 100000) * 100) / 100,
            sellingLakhs: Math.round((selling / 100000) * 100) / 100,
            netProfit,
            marginPct,
          };
        }),
        stockDistribution: stockDistRows.map((r) => ({
          rawStage: r.stage,
          stage: r.stage.replace('_', ' '),
          count: r.count,
          capital: Number(r.capital),
        })),
        refurbByCategory: refurbCatRows.map((r) => ({
          category: r.category,
          total: Number(r.total),
        })),
        crmFunnel: crmFunnelRows.map((r) => ({
          stage: r.stage.replace('_', ' '),
          count: r.count,
        })),
      },
      pendingQueue: {
        pendingApprovals,
        pendingRto,
        expiringInsurance,
      },
      lifecycleLedger: {
        items: lifecycleRows.map((r) => ({
          id: r.id,
          carNumber: r.car_number,
          vehicle: `${r.make} ${r.model}`,
          stage: r.stage,
          approvalStatus: r.approval_status,
          purchasePrice: Number(r.purchase_price),
          refurbTotal: Number(r.refurb_total),
          targetSellingPrice: Number(r.target_selling_price),
        })),
        pagination: {
          page,
          pageSize,
          total: totalVehicles,
          totalPages: Math.max(1, Math.ceil(totalVehicles / pageSize)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});
