import { ApiError } from "../utils/apierror.js";
import type { ItemBody } from "../types/api.js";
import { itemRepository } from "../repositories/item.repository.js";
import prisma from "../lib/prisma.js";

const optionalNumber = (value: unknown): number | undefined =>
  value === undefined || value === null ? undefined : Number(value);

const assertCategory = async (categoryId: number, organizationId: number) => {
  const category = await prisma.category.findFirst({
    where: { id: categoryId, organizationId, isActive: true },
    select: { id: true },
  });
  if (!category) throw new ApiError(400, "Choose a category in this workspace.");
  return category.id;
};

const assertUnit = async (unitId: number) => {
  const unit = await prisma.unit.findFirst({
    where: { id: unitId, isActive: true },
    select: { id: true },
  });
  if (!unit) throw new ApiError(400, "Choose a valid unit of measure.");
  return unit.id;
};

export const itemService = {
  async create(userId: number, organizationId: number, body: ItemBody) {
    const { description, categoryId, unitId, baseRate, taxRate, notes } = body;
    return itemRepository.create({
      organizationId,
      createdByUserId: userId,
      description: description.trim(),
      categoryId: await assertCategory(Number(categoryId), organizationId),
      unitId: await assertUnit(Number(unitId)),
      baseRate: Number(baseRate),
      taxRate: Number(taxRate) || 0,
      notes,
    });
  },
  list(organizationId: number) {
    return itemRepository.findAll(organizationId);
  },
  async get(id: number, organizationId: number) {
    const item = await itemRepository.findById(id, organizationId);
    if (!item) throw new ApiError(404, "Item not found");
    return item;
  },
  // Catalog items belong to the workspace; any admin may manage them (routes are admin-only).
  async update(id: number, organizationId: number, body: Partial<ItemBody>) {
    const categoryId = optionalNumber(body.categoryId);
    const unitId = optionalNumber(body.unitId);
    if (categoryId !== undefined) await assertCategory(categoryId, organizationId);
    if (unitId !== undefined) await assertUnit(unitId);
    const result = await itemRepository.update(id, organizationId, {
      description: body.description?.trim(),
      categoryId,
      unitId,
      baseRate: optionalNumber(body.baseRate),
      taxRate: optionalNumber(body.taxRate),
      notes: body.notes,
    });
    if (!result.count) throw new ApiError(404, "Item not found");
    return this.get(id, organizationId);
  },
  async delete(id: number, organizationId: number) {
    const result = await itemRepository.delete(id, organizationId);
    if (!result.count) throw new ApiError(404, "Item not found");
  },
};
