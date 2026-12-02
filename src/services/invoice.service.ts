import { Prisma } from "@prisma/client";
import type { InvoiceBody } from "../types/api.js";
import { ApiError } from "../utils/apierror.js";
import { prepareLineItems } from "../utils/lineitems.js";
import { computeTotals } from "../utils/money.js";
import { invoiceRepository } from "../repositories/invoice.repository.js";

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";

export const invoiceService = {
  async create(userId: number, organizationId: number, body: InvoiceBody) {
    const lineItems = body.items ?? body.invoice ?? [];
    const quotationId = body.quotationId ? Number(body.quotationId) : undefined;
    const quotation = quotationId
      ? await invoiceRepository.findQuotation(quotationId, organizationId)
      : null;
    if (quotationId && !quotation) throw new ApiError(404, "Quotation not found.");

    const lines = await prepareLineItems(lineItems);
    const totals = computeTotals(lines, body);
    // Sequential per organisation and year (GST invoices need a consecutive series).
    const prefix = `INV-${new Date().getFullYear()}-`;

    for (let attempt = 0; ; attempt++) {
      const numbers = await invoiceRepository.findNumbers(organizationId, prefix);
      const serial =
        numbers.reduce(
          (max, row) => Math.max(max, Number(row.invoiceNo.match(/-(\d+)$/)?.[1] || 0)),
          0,
        ) + 1;

      const data: Prisma.InvoiceCreateInput = {
        organization: { connect: { id: organizationId } },
        createdBy: { connect: { id: userId } },
        invoiceNo: `${prefix}${String(serial).padStart(4, "0")}`,
        quotation: quotation ? { connect: { id: quotation.id } } : undefined,
        issueDate: new Date(),
        customerNameSnapshot: quotation?.customerNameSnapshot || body.clientName,
        customerEmailSnapshot: quotation?.customerEmailSnapshot,
        customerPhoneSnapshot: quotation?.customerPhoneSnapshot,
        billingAddressSnapshot: quotation?.billingAddressSnapshot || body.address,
        projectNameSnapshot: quotation?.projectNameSnapshot,
        siteAddressSnapshot: quotation?.siteAddressSnapshot || body.address,
        notes: quotation?.notes,
        termsSnapshot: quotation?.termsSnapshot,
        ...totals,
        items: { createMany: { data: lines } },
      };
      try {
        return await invoiceRepository.create(data);
      } catch (error) {
        if (!isUniqueViolation(error) || attempt >= 8) throw error;
      }
    }
  },

  list(organizationId: number) {
    return invoiceRepository.findAll(organizationId);
  },

  async get(id: number, organizationId: number) {
    const row = await invoiceRepository.findById(id, organizationId);
    if (!row) throw new ApiError(404, "Invoice not found");
    return row;
  },

  async update(id: number, organizationId: number, body: InvoiceBody) {
    const lineItems = body.items ?? body.invoice ?? [];
    if (!(await invoiceRepository.findOwned(id, organizationId)))
      throw new ApiError(404, "Invoice not found.");

    // Only touch the quotation link when the client sent one; omitting it keeps the link.
    let quotationId: number | undefined;
    if (body.quotationId) {
      const quotation = await invoiceRepository.findQuotation(Number(body.quotationId), organizationId);
      if (!quotation) throw new ApiError(404, "Quotation not found.");
      quotationId = quotation.id;
    }

    const lines = await prepareLineItems(lineItems);
    const totals = computeTotals(lines, body);
    const row = await invoiceRepository.update(
      id,
      organizationId,
      {
        customerNameSnapshot: body.clientName,
        billingAddressSnapshot: body.address,
        // The API reads the site address first, so edits must update it too.
        siteAddressSnapshot: body.address,
        quotationId,
        ...totals,
      },
      lines,
      totals.total,
    );
    if (!row) throw new ApiError(404, "Invoice not found.");
    return row;
  },

  async delete(id: number, organizationId: number) {
    if (!(await invoiceRepository.findOwned(id, organizationId)))
      throw new ApiError(404, "Invoice not found.");
    if ((await invoiceRepository.countPayments(id)) > 0)
      throw new ApiError(409, "Invoice has recorded payments. Delete the payments first.");
    await invoiceRepository.delete(id, organizationId);
  },
};
