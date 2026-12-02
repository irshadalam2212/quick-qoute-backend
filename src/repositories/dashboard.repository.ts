import prisma from "../lib/prisma.js";

export const dashboardRepository = {
  async getMetricsData(
    organizationId: number,
    thirtyDaysAgo: Date,
    sixtyDaysAgo: Date,
    sixMonthsAgo: Date,
  ) {
    const last30 = { gte: thirtyDaysAgo };
    const prev30 = { gte: sixtyDaysAgo, lt: thirtyDaysAgo };

    const [
      totalQuotations,
      totalInvoices,
      quotations30d,
      invoices30d,
      quotationsPrev30d,
      invoicesPrev30d,
      pendingQuotations,
      outstandingInvoices,
      quotations,
      invoices,
      payments,
    ] = await Promise.all([
      prisma.quotation.count({ where: { organizationId } }),
      prisma.invoice.count({ where: { organizationId } }),
      prisma.quotation.count({ where: { organizationId, createdAt: last30 } }),
      prisma.invoice.count({ where: { organizationId, createdAt: last30 } }),
      prisma.quotation.count({ where: { organizationId, createdAt: prev30 } }),
      prisma.invoice.count({ where: { organizationId, createdAt: prev30 } }),
      prisma.quotation.count({
        where: { organizationId, status: { in: ["DRAFT", "SENT", "VIEWED"] } },
      }),
      prisma.invoice.findMany({
        where: { organizationId, status: { not: "VOID" } },
        select: { total: true, payments: { select: { amount: true } } },
      }),
      prisma.quotation.findMany({
        where: { organizationId, createdAt: { gte: sixMonthsAgo } },
        select: { createdAt: true },
      }),
      prisma.invoice.findMany({
        where: { organizationId, status: { not: "VOID" }, createdAt: { gte: sixMonthsAgo } },
        select: { createdAt: true },
      }),
      // Revenue is cash received, so it is bucketed by payment date.
      prisma.paymentRecord.findMany({
        where: { organizationId, paidAt: { gte: sixMonthsAgo } },
        select: { paidAt: true, amount: true },
      }),
    ]);

    return {
      totalQuotations,
      totalInvoices,
      quotations30d,
      invoices30d,
      quotationsPrev30d,
      invoicesPrev30d,
      pendingQuotations,
      outstandingInvoices,
      quotations,
      invoices,
      payments,
    };
  },
};
