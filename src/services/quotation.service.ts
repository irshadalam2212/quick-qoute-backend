import type { Prisma } from "@prisma/client";
import type { QuotationBody } from "../types/api.js";
import { ApiError } from "../utils/apierror.js";
import { toQuotationItemCreate } from "../utils/lineitems.js";
import { quotationRepository } from "../repositories/quotation.repository.js";

const initials = (name: string) => name.trim().split(/\s+/).filter(Boolean).map((p) => p[0]).join("").replace(/[^a-z0-9]/gi, "").toUpperCase() || "ORG";
const amounts = (body: QuotationBody) => ({
  subtotal: Number(body.subtotal) || 0, taxRate: Number(body.taxRate) || 0,
  taxAmount: Number(body.taxAmount) || 0, discountAmount: Number(body.discount) || 0,
  total: Number(body.grandTotal) || 0,
});

export const quotationService = {
  async create(userId: number, organizationId: number, body: QuotationBody) {
    if (!body.address || !body.clientName || !Array.isArray(body.quotation) || !body.quotation.length) throw new ApiError(400, "Customer, address and quotation items are required.");
    const prefix = `${initials(body.clientName)}-${new Date().getFullYear()}-`;
    for (let attempt = 0; ; attempt++) {
      const numbers = await quotationRepository.findNumbers(organizationId, prefix);
      const serial = numbers.reduce((n, q) => Math.max(n, Number(q.quotationNo.match(/-(\d+)$/)?.[1] || 0)), 0) + 1;
      const quotationNo = body.quotationNo || `${prefix}${String(serial).padStart(3, "0")}`;
      const data: Prisma.QuotationCreateInput = {
        organization: { connect: { id: organizationId } }, createdBy: { connect: { id: userId } },
        quotationNo, customerNameSnapshot: body.clientName, projectNameSnapshot: body.projectName,
        siteAddressSnapshot: body.address, notes: body.instructions, issueDate: body.date ? new Date(body.date) : new Date(),
        status: body.status || "DRAFT", ...amounts(body),
        items: { create: body.quotation.map(toQuotationItemCreate) },
      };
      try { return await quotationRepository.create(data); }
      catch (error) { if (!(error && typeof error === "object" && "code" in error && error.code === "P2002") || body.quotationNo || attempt >= 8) throw error; }
    }
  },
  list(organizationId: number) { return quotationRepository.findAll(organizationId); },
  async get(id: number, organizationId: number) { const row = await quotationRepository.findById(id, organizationId); if (!row) throw new ApiError(404, "Quotation not found"); return row; },
  async update(id: number, organizationId: number, actorUserId: number, body: QuotationBody) {
    if (!Array.isArray(body.quotation) || !body.quotation.length) throw new ApiError(400, "At least one quotation item is required.");
    const row = await quotationRepository.update(id, organizationId, actorUserId, {
      quotationNo: body.quotationNo, customerNameSnapshot: body.clientName, projectNameSnapshot: body.projectName,
      siteAddressSnapshot: body.address, notes: body.instructions, issueDate: body.date ? new Date(body.date) : undefined,
      status: body.status, ...amounts(body),
    }, body.quotation.map((item, index) => ({
      description: item.description, unitId: Number(item.unitId), unitNameSnapshot: item.unitName,
      quantity: Number(item.quantity), unitPrice: Number(item.price), taxRate: Number(item.taxRate) || 0,
      lineSubtotal: Number(item.quantity) * Number(item.price), taxAmount: Number(item.total) - Number(item.quantity) * Number(item.price),
      lineTotal: Number(item.total), sortOrder: index,
    })));
    if (!row) throw new ApiError(404, "Quotation not found");
    return row;
  },
  async delete(id: number, organizationId: number) {
    if (!(await quotationRepository.findOwned(id, organizationId))) throw new ApiError(404, "Quotation not found");
    if (await quotationRepository.findInvoiceForQuotation(id, organizationId)) throw new ApiError(409, "Quotation has invoices and cannot be deleted.");
    await quotationRepository.delete(id, organizationId);
  },
};
