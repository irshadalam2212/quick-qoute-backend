import type { Prisma } from "@prisma/client";
import prisma from "../lib/prisma.js";

const MAX_LIST = 500;

const withCustomer = { customer: { select: { id: true, name: true } } } as const;

export const projectRepository = {
  list(organizationId: number, opts: { q?: string; customerId?: number; includeInactive?: boolean }) {
    return prisma.project.findMany({
      where: {
        organizationId,
        ...(opts.includeInactive ? {} : { isActive: true }),
        ...(opts.customerId && { customerId: opts.customerId }),
        ...(opts.q && {
          OR: [
            { name: { contains: opts.q } },
            { reference: { contains: opts.q } },
            { siteAddress: { contains: opts.q } },
          ],
        }),
      },
      include: withCustomer,
      orderBy: { name: "asc" },
      take: MAX_LIST,
    });
  },

  findById(id: number, organizationId: number) {
    return prisma.project.findFirst({ where: { id, organizationId }, include: withCustomer });
  },

  create(organizationId: number, data: Omit<Prisma.ProjectUncheckedCreateInput, "organizationId">) {
    return prisma.project.create({ data: { ...data, organizationId }, include: withCustomer });
  },

  async update(id: number, organizationId: number, data: Prisma.ProjectUncheckedUpdateManyInput) {
    const result = await prisma.project.updateMany({ where: { id, organizationId }, data });
    return result.count > 0;
  },

  async usage(id: number, organizationId: number) {
    const [quotations, invoices] = await Promise.all([
      prisma.quotation.count({ where: { projectId: id, organizationId } }),
      prisma.invoice.count({ where: { projectId: id, organizationId } }),
    ]);
    return { quotations, invoices };
  },

  async delete(id: number, organizationId: number) {
    const result = await prisma.project.deleteMany({ where: { id, organizationId } });
    return result.count > 0;
  },
};
