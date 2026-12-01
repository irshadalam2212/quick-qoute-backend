import prisma from "../lib/prisma.js";
export const dashboardRepository = {
    async getMetricsData(organizationId: number, thirtyDaysAgo: Date, sixMonthsAgo: Date) {
        const [totalQuotations, totalInvoices, quotations30d, invoices30d, pendingQuotations, outstandingInvoices, quotations, invoices] = await Promise.all([
            prisma.quotation.count(
                {
                    where:
                        { organizationId }
                }
            ),
            prisma.invoice.count(
                {
                    where: { organizationId }
                }
            ),
            prisma.quotation.count(
                {
                    where: {
                        organizationId,
                        createdAt: {
                            gte: thirtyDaysAgo
                        }
                    }
                }
            ),
            prisma.invoice.count(
                {
                    where:
                    {
                        organizationId,
                        createdAt: {
                            gte: thirtyDaysAgo
                        }
                    }
                }
            ),
            prisma.quotation.count(
                {
                    where: {
                        organizationId,
                        status: { in: ["DRAFT", "SENT", "VIEWED"] }
                    }
                }
            ),
            prisma.invoice.findMany(
                {
                    where: { organizationId },
                    select: {
                        total: true,
                        payments: {
                            select: {
                                amount: true
                            }
                        }
                    }
                }
            ),
            prisma.quotation.findMany(
                {
                    where: {
                        organizationId,
                        createdAt: {
                            gte: sixMonthsAgo
                        }
                    },
                    select: {
                        createdAt: true
                    }
                }
            ),
            prisma.invoice.findMany(
                {
                    where: {
                        organizationId,
                        createdAt: {
                            gte: sixMonthsAgo
                        }
                    },
                    select: {
                        createdAt: true,
                        total: true,
                        payments: {
                            select: {
                                amount: true
                            }
                        }
                    }
                }),
        ]);

        return {
            totalQuotations,
            totalInvoices,
            quotations30d,
            invoices30d,
            pendingQuotations,
            outstandingInvoices,
            quotations,
            invoices
        };
    }
};