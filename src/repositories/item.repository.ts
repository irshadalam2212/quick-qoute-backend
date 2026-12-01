import prisma from "../lib/prisma.js";

const toApiItem = (item: {
  id: number;
  organizationId: number;
  categoryId: number;
  unitId: number;
  createdByUserId: number | null;
  description: string;
  baseRate: { toNumber(): number };
  taxRate: { toNumber(): number };
  notes: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}) => ({
  id: item.id,
  organizationId: item.organizationId,
  categoryId: item.categoryId,
  unitId: item.unitId,
  createdById: item.createdByUserId,
  description: item.description,
  baseRate: item.baseRate.toNumber(),
  taxRate: item.taxRate.toNumber(),
  notes: item.notes,
  isActive: item.isActive,
  createdAt: item.createdAt,
  updatedAt: item.updatedAt,
});

export const itemRepository = {
  async create(input: {
    organizationId: number;
    createdByUserId: number;
    description: string;
    categoryId: number;
    unitId: number;
    baseRate: number;
    taxRate: number;
    notes?: string;
  }) {
    const item = await prisma.catalogItem.create({
      data: input,
    });
    return toApiItem(item);
  },
  async findAll(organizationId: number) {
    const items = await prisma.catalogItem.findMany({
      where: { organizationId, isActive: true },
      orderBy: { createdAt: "desc" },
    });
    return items.map(toApiItem);
  },
  async findById(id: number, organizationId: number) {
    const item = await prisma.catalogItem.findFirst({
      where: { id, organizationId },
    });
    return item ? toApiItem(item) : null;
  },
  findOwned(id: number, createdByUserId: number, organizationId: number) {
    return prisma.catalogItem.findFirst({
      where: { id, createdByUserId, organizationId },
    });
  },
  update(id: number, organizationId: number, data: {
    description?: string;
    categoryId?: number;
    unitId?: number;
    baseRate?: number;
    taxRate?: number;
    notes?: string | null;
  }) {
    return prisma.catalogItem.updateMany({ where: { id, organizationId }, data });
  },
  delete(id: number, organizationId: number) {
    return prisma.catalogItem.deleteMany({ where: { id, organizationId } });
  },
};
