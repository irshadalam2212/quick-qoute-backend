import { Prisma } from "@prisma/client";
import type { QuotationBody } from "../types/api.js";
import { ApiError } from "../utils/apierror.js";
import { prepareLineItems } from "../utils/lineitems.js";
import { computeTotals } from "../utils/money.js";
import { quotationRepository } from "../repositories/quotation.repository.js";

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .replace(/[^a-z0-9]/gi, "")
    .toUpperCase() || "ORG";

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

export const quotationService = {
  async create(userId: number, organizationId: number, body: QuotationBody) {
    const lines = await prepareLineItems(body.quotation);
    const totals = computeTotals(lines, body);
    const prefix = `${initials(body.clientName ?? "")}-${new Date().getFullYear()}-`;

    for (let attempt = 0; ; attempt++) {
      const numbers = await quotationRepository.findNumbers(organizationId, prefix);
      const serial =
        numbers.reduce(
          (max, row) => Math.max(max, Number(row.quotationNo.match(/-(\d+)$/)?.[1] || 0)),
          0,
        ) + 1;
      const quotationNo = body.quotationNo || `${prefix}${String(serial).padStart(3, "0")}`;

      const data: Prisma.QuotationCreateInput = {
        organization: { connect: { id: organizationId } },
        createdBy: { connect: { id: userId } },
        quotationNo,
        customerNameSnapshot: body.clientName ?? "",
        projectNameSnapshot: body.projectName,
        siteAddressSnapshot: body.address,
        notes: body.instructions,
        issueDate: body.date ? new Date(body.date) : new Date(),
        status: body.status || "DRAFT",
        ...totals,
        items: { createMany: { data: lines } },
      };
      try {
        return await quotationRepository.create(data);
      } catch (error) {
        // A user-chosen number that already exists is a real conflict; generated ones retry.
        if (body.quotationNo && isUniqueViolation(error))
          throw new ApiError(409, "A quotation with this number already exists.");
        if (!isUniqueViolation(error) || attempt >= 8) throw error;
      }
    }
  },

  list(organizationId: number) {
    return quotationRepository.findAll(organizationId);
  },

  async get(id: number, organizationId: number) {
    const row = await quotationRepository.findById(id, organizationId);
    if (!row) throw new ApiError(404, "Quotation not found");
    return row;
  },

  async update(id: number, organizationId: number, actorUserId: number, body: QuotationBody) {
    const lines = await prepareLineItems(body.quotation);
    const totals = computeTotals(lines, body);
    let row;
    try {
      row = await quotationRepository.update(
        id,
        organizationId,
        actorUserId,
        {
          quotationNo: body.quotationNo,
          customerNameSnapshot: body.clientName,
          projectNameSnapshot: body.projectName,
          siteAddressSnapshot: body.address,
          notes: body.instructions,
          issueDate: body.date ? new Date(body.date) : undefined,
          status: body.status,
          ...totals,
        },
        lines,
      );
    } catch (error) {
      if (isUniqueViolation(error))
        throw new ApiError(409, "A quotation with this number already exists.");
      throw error;
    }
    if (!row) throw new ApiError(404, "Quotation not found");
    return row;
  },

  async delete(id: number, organizationId: number) {
    if (!(await quotationRepository.findOwned(id, organizationId)))
      throw new ApiError(404, "Quotation not found");
    if (await quotationRepository.findInvoiceForQuotation(id, organizationId))
      throw new ApiError(409, "Quotation has invoices and cannot be deleted.");
    await quotationRepository.delete(id, organizationId);
  },
};
