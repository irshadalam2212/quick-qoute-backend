import { ApiError } from "../utils/apierror.js";
import type { ItemBody } from "../types/api.js";
import { itemRepository } from "../repositories/item.repository.js";
import prisma from "../lib/prisma.js";

const optionalNumber = (value: unknown): number | undefined =>
  value === undefined ? undefined : Number(value);

export const itemService = {
  async create(userId: number, organizationId: number, body: ItemBody) {
    const { description, categoryId, unitId, baseRate, taxRate, notes } = body;
    const category = await prisma.category.findFirst({
      where: { id: Number(categoryId), organizationId, isActive: true },
      select: { id: true },
    });
    if (!category) throw new ApiError(400, "Choose a category in this workspace.");
    return itemRepository.create({
      organizationId,
      createdByUserId: userId,
      description: description.trim(),
      categoryId: category.id,
      unitId: Number(unitId),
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
  async update(id: number, userId: number, organizationId: number, body: Partial<ItemBody>) {
    if (!(await itemRepository.findOwned(id, userId, organizationId)))
      throw new ApiError(404, "Item not found");
    const result = await itemRepository.update(id, organizationId, {
      description: body.description?.trim(),
      categoryId: optionalNumber(body.categoryId),
      unitId: optionalNumber(body.unitId),
      baseRate: optionalNumber(body.baseRate),
      taxRate: optionalNumber(body.taxRate),
      notes: body.notes,
    });
    if (!result.count) throw new ApiError(404, "Item not found");
    return this.get(id, organizationId);
  },
  async delete(id: number, userId: number, organizationId: number) {
    if (!(await itemRepository.findOwned(id, userId, organizationId)))
      throw new ApiError(404, "Item not found");
    const result = await itemRepository.delete(id, organizationId);
    if (!result.count) throw new ApiError(404, "Item not found");
  },
};
