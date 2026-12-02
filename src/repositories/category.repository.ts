import prisma from "../lib/prisma.js";

export const categoryRepository = {
  findDuplicate(organizationId: number, name: string, code: string, excludeId?: number) {
    const matches = [...(name ? [{ name }] : []), ...(code ? [{ code }] : [])];
    if (matches.length === 0) return Promise.resolve(null);
    return prisma.category.findFirst({
      where: {
        organizationId,
        OR: matches,
        ...(excludeId !== undefined && { id: { not: excludeId } }),
      },
    });
  },
  create(input: {
    organizationId: number;
    createdByUserId: number;
    name: string;
    code: string;
    description?: string;
  }) {
    return prisma.category.create({ data: input });
  },
  findAll(organizationId: number) {
    return prisma.category.findMany({
      where: { organizationId, isActive: true },
      orderBy: { name: "asc" },
    });
  },
  findById(id: number, organizationId: number) {
    return prisma.category.findFirst({ where: { id, organizationId } });
  },
  update(id: number, organizationId: number, data: {
    name?: string;
    code?: string;
    description?: string;
    isActive?: boolean;
  }) {
    return prisma.category.updateMany({ where: { id, organizationId }, data });
  },
  delete(id: number, organizationId: number) {
    return prisma.category.deleteMany({ where: { id, organizationId } });
  },
};
