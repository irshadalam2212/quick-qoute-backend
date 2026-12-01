import type { CreateCategoryBody, UpdateCategoryBody } from "../types/api.js";
import { ApiError } from "../utils/apierror.js";
import { categoryRepository } from "../repositories/category.repository.js";

export const categoryService = {
  async create(organizationId: number, userId: number, body: CreateCategoryBody) {
    const name = body.name?.trim();
    const code = body.code?.trim().toUpperCase();
    if (!name || !code) throw new ApiError(400, "Category name and code are required.");
    if (await categoryRepository.findDuplicate(organizationId, name, code))
      throw new ApiError(409, "Category already exists in this workspace.");
    return categoryRepository.create({
      organizationId,
      createdByUserId: userId,
      name,
      code,
      description: body.description,
    });
  },
  list(organizationId: number) {
    return categoryRepository.findAll(organizationId);
  },
  async get(id: number, organizationId: number) {
    const category = await categoryRepository.findById(id, organizationId);
    if (!category) throw new ApiError(404, "Category not found.");
    return category;
  },
  async update(id: number, organizationId: number, body: UpdateCategoryBody) {
    await this.get(id, organizationId);
    const result = await categoryRepository.update(id, organizationId, {
      name: body.name?.trim(),
      code: body.code?.trim().toUpperCase(),
      description: body.description,
      isActive: body.isActive,
    });
    if (!result.count) throw new ApiError(404, "Category not found.");
  },
  async delete(id: number, organizationId: number) {
    await this.get(id, organizationId);
    const result = await categoryRepository.delete(id, organizationId);
    if (!result.count) throw new ApiError(404, "Category not found.");
  },
};
