import { Prisma } from "@prisma/client";
import type { InvoiceBody } from "../types/api.js";
import { ApiError } from "../utils/apierror.js";
import { prepareLineItems, toInvoiceRows } from "../utils/lineitems.js";
import { computeTotals } from "../utils/money.js";
import { resolveParties } from "../utils/parties.js";
import { invoiceRepository } from "../repositories/invoice.repository.js";
import { quotationRepository } from "../repositories/quotation.repository.js";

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

    // An invoice raised from a quotation inherits that quotation's customer and site.
    const { customer, project } = await resolveParties(organizationId, {
      customerId: body.customerId ?? quotation?.customerId,
      projectId: body.projectId ?? quotation?.projectId,
    });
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
        customer: customer ? { connect: { id: customer.id } } : undefined,
        project: project ? { connect: { id: project.id } } : undefined,
        issueDate: new Date(),
        customerNameSnapshot:
          quotation?.customerNameSnapshot || customer?.name || body.clientName || "",
        customerEmailSnapshot: quotation?.customerEmailSnapshot ?? customer?.email,
        customerPhoneSnapshot: quotation?.customerPhoneSnapshot ?? customer?.phone,
        billingAddressSnapshot:
          quotation?.billingAddressSnapshot || customer?.billingAddress || body.address,
        projectNameSnapshot: quotation?.projectNameSnapshot ?? project?.name,
        siteAddressSnapshot:
          quotation?.siteAddressSnapshot || body.address || project?.siteAddress,
        notes: quotation?.notes,
        termsSnapshot: quotation?.termsSnapshot,
        ...totals,
        items: { createMany: { data: toInvoiceRows(lines) } },
      };
      try {
        const invoice = await invoiceRepository.create(data);
        if (quotation) await quotationRepository.markConverted(quotation.id, organizationId, userId);
        return invoice;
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

    const { customer, project, customerId, projectId } = await resolveParties(organizationId, body);
    const lines = await prepareLineItems(lineItems);
    const totals = computeTotals(lines, body);
    const row = await invoiceRepository.update(
      id,
      organizationId,
      {
        customerId,
        projectId,
        customerNameSnapshot: customer?.name ?? body.clientName,
        ...(customer && {
          customerEmailSnapshot: customer.email,
          customerPhoneSnapshot: customer.phone,
        }),
        billingAddressSnapshot: body.address ?? customer?.billingAddress,
        projectNameSnapshot: project?.name,
        // The API reads the site address first, so edits must update it too.
        siteAddressSnapshot: body.address ?? project?.siteAddress,
        quotationId,
        ...totals,
      },
      toInvoiceRows(lines),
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
