import type { Prisma } from "@prisma/client";
import prisma from "../lib/prisma.js";

const MAX_LIST = 500;

export const customerRepository = {
  list(organizationId: number, q?: string, includeInactive = false) {
    return prisma.customer.findMany({
      where: {
        organizationId,
        ...(includeInactive ? {} : { isActive: true }),
        ...(q && {
          OR: [
            { name: { contains: q } },
            { email: { contains: q } },
            { phone: { contains: q } },
            { contactName: { contains: q } },
          ],
        }),
      },
      orderBy: { name: "asc" },
      take: MAX_LIST,
    });
  },

  findById(id: number, organizationId: number) {
    return prisma.customer.findFirst({ where: { id, organizationId } });
  },

  create(organizationId: number, data: Omit<Prisma.CustomerUncheckedCreateInput, "organizationId">) {
    return prisma.customer.create({ data: { ...data, organizationId } });
  },

  async update(id: number, organizationId: number, data: Prisma.CustomerUncheckedUpdateManyInput) {
    const result = await prisma.customer.updateMany({ where: { id, organizationId }, data });
    return result.count > 0;
  },

  /** How many records still point at this customer (documents and sites). */
  async usage(id: number, organizationId: number) {
    const [quotations, invoices, projects] = await Promise.all([
      prisma.quotation.count({ where: { customerId: id, organizationId } }),
      prisma.invoice.count({ where: { customerId: id, organizationId } }),
      prisma.project.count({ where: { customerId: id, organizationId } }),
    ]);
    return { quotations, invoices, projects };
  },

  async delete(id: number, organizationId: number) {
    const result = await prisma.customer.deleteMany({ where: { id, organizationId } });
    return result.count > 0;
  },
};
