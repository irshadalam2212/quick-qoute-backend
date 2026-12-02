import { dashboardRepository } from "../repositories/dashboard.repository.js";

interface MonthlyStat {
  month: string;
  quotations: number;
  invoices: number;
  revenue: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// All bucketing is in UTC so results do not depend on the server's timezone/locale.
const monthKey = (date: Date): string =>
  `${date.getUTCFullYear()}-${date.getUTCMonth() + 1}`;

/** Percentage change versus the previous period; 100 when growing from nothing. */
const percentChange = (current: number, previous: number): number =>
  previous === 0
    ? current > 0
      ? 100
      : 0
    : Math.round(((current - previous) / previous) * 100);

export const dashboardService = {
  async getMetrics(organizationId: number) {
    const nowMs = Date.now();
    const thirtyDaysAgo = new Date(nowMs - 30 * DAY_MS);
    const sixtyDaysAgo = new Date(nowMs - 60 * DAY_MS);
    const now = new Date(nowMs);
    const sixMonthsAgo = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));

    const data = await dashboardRepository.getMetricsData(
      organizationId,
      thirtyDaysAgo,
      sixtyDaysAgo,
      sixMonthsAgo,
    );
    const monthlyMap = new Map<string, MonthlyStat>();
    for (let i = 5; i >= 0; i--) {
      const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      monthlyMap.set(monthKey(date), {
        month: date.toLocaleString("en-US", { month: "short", timeZone: "UTC" }),
        quotations: 0,
        invoices: 0,
        revenue: 0,
      });
    }

    data.quotations.forEach((quotation) => {
      const stat = monthlyMap.get(monthKey(quotation.createdAt));
      if (stat) stat.quotations++;
    });
    data.invoices.forEach((invoice) => {
      const stat = monthlyMap.get(monthKey(invoice.createdAt));
      if (stat) stat.invoices++;
    });
    data.payments.forEach((payment) => {
      const stat = monthlyMap.get(monthKey(payment.paidAt));
      if (stat) stat.revenue += Number(payment.amount);
    });

    const monthlyData = [...monthlyMap.values()];
    const outstanding = data.outstandingInvoices.reduce(
      (totals, invoice) => {
        const received = invoice.payments.reduce((sum, payment) => sum + Number(payment.amount), 0);
        const balance = Math.max(0, Number(invoice.total) - received);
        if (balance > 0.005) {
          totals.count += 1;
          totals.amount += balance;
        }
        return totals;
      },
      { count: 0, amount: 0 },
    );
    return {
      totalQuotations: data.totalQuotations,
      totalQuotations30d: data.quotations30d,
      quotationsChange: percentChange(data.quotations30d, data.quotationsPrev30d),
      totalInvoices: data.totalInvoices,
      totalInvoices30d: data.invoices30d,
      invoicesChange: percentChange(data.invoices30d, data.invoicesPrev30d),
      pendingQuotations: data.pendingQuotations,
      outstandingInvoicesCount: outstanding.count,
      outstandingInvoicesAmount: outstanding.amount,
      monthlyRevenue: monthlyData.map((month) => month.revenue),
      monthlyQuotations: monthlyData.map((month) => month.quotations),
      monthlyInvoices: monthlyData.map((month) => month.invoices),
      monthlyData,
    };
  },
};
