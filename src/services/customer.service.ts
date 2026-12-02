import type { CustomerType } from "@prisma/client";
import { ApiError } from "../utils/apierror.js";
import { optionalText } from "../utils/text.js";
import { customerRepository } from "../repositories/customer.repository.js";

export interface CustomerBody {
  name?: string;
  type?: CustomerType;
  contactName?: string | null;
  email?: string | null;
  phone?: string | null;
  alternatePhone?: string | null;
  gstNumber?: string | null;
  panNumber?: string | null;
  billingAddress?: string | null;
  notes?: string | null;
  isActive?: boolean;
}

/** Trims text fields and stores blanks as null; leaves fields that were not sent untouched. */
const clean = (body: CustomerBody) => ({
  ...(body.name !== undefined && { name: body.name.trim() }),
  ...(body.type !== undefined && { type: body.type }),
  ...(body.isActive !== undefined && { isActive: body.isActive }),
  ...Object.fromEntries(
    (["contactName", "email", "phone", "alternatePhone", "gstNumber", "panNumber", "billingAddress", "notes"] as const)
      .filter((field) => body[field] !== undefined)
      .map((field) => [field, optionalText(body[field])]),
  ),
});

export const customerService = {
  list(organizationId: number, q?: string, includeInactive?: boolean) {
    return customerRepository.list(organizationId, q?.trim() || undefined, includeInactive);
  },

  async get(id: number, organizationId: number) {
    const customer = await customerRepository.findById(id, organizationId);
    if (!customer) throw new ApiError(404, "Customer not found.");
    return customer;
  },

  create(organizationId: number, body: CustomerBody) {
    return customerRepository.create(organizationId, { name: "", ...clean(body) });
  },

  async update(id: number, organizationId: number, body: CustomerBody) {
    if (!(await customerRepository.update(id, organizationId, clean(body))))
      throw new ApiError(404, "Customer not found.");
    return this.get(id, organizationId);
  },

  async delete(id: number, organizationId: number) {
    await this.get(id, organizationId);
    const usage = await customerRepository.usage(id, organizationId);
    if (usage.quotations || usage.invoices || usage.projects)
      throw new ApiError(
        409,
        "This customer is used by existing quotations, invoices or sites. Mark it inactive instead of deleting it.",
      );
    await customerRepository.delete(id, organizationId);
  },
};
