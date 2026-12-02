import { Prisma, type QuotationStatus } from "@prisma/client";
import type { QuotationBody } from "../types/api.js";
import { ApiError } from "../utils/apierror.js";
import { prepareLineItems } from "../utils/lineitems.js";
import { computeTotals } from "../utils/money.js";
import { resolveParties } from "../utils/parties.js";
import { optionalText } from "../utils/text.js";
import { STATUS_TRANSITIONS } from "../utils/quotation-status.js";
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

const DAY_MS = 24 * 60 * 60 * 1000;
/** A date-only value (YYYY-MM-DD or ISO string) as a UTC-midnight Date. */
const toDateOnly = (value: string): Date => {
  const date = new Date(value);
  date.setUTCHours(0, 0, 0, 0);
  return date;
};

export const quotationService = {
  async create(userId: number, organizationId: number, body: QuotationBody) {
    const { customer, project } = await resolveParties(organizationId, body);
    const lines = await prepareLineItems(body.quotation);
    const totals = computeTotals(lines, body);
    const clientName = customer?.name ?? body.clientName ?? "";
    const defaults = await quotationRepository.getDocumentDefaults(organizationId);
    const issueDate = body.date ? new Date(body.date) : new Date();
    const validUntil = body.validUntil
      ? toDateOnly(body.validUntil)
      : toDateOnly(new Date(issueDate.getTime() + defaults.validityDays * DAY_MS).toISOString());
    const prefix = `${initials(clientName)}-${new Date().getFullYear()}-`;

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
        customer: customer ? { connect: { id: customer.id } } : undefined,
        project: project ? { connect: { id: project.id } } : undefined,
        quotationNo,
        customerNameSnapshot: clientName,
        customerEmailSnapshot: customer?.email,
        customerPhoneSnapshot: customer?.phone,
        billingAddressSnapshot: customer?.billingAddress,
        projectNameSnapshot: project?.name ?? body.projectName,
        siteAddressSnapshot: body.address || project?.siteAddress || customer?.billingAddress,
        notes: body.instructions,
        issueDate,
        validUntil,
        termsSnapshot: body.terms === undefined ? defaults.defaultTerms : optionalText(body.terms),
        // Status only moves through the status endpoint, share links and invoices.
        status: "DRAFT",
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
    const current = await quotationRepository.findOwned(id, organizationId);
    if (!current) throw new ApiError(404, "Quotation not found");
    if (current.status === "ACCEPTED" || current.status === "CONVERTED")
      throw new ApiError(
        409,
        current.status === "ACCEPTED"
          ? "An accepted quotation can no longer be edited. Cancel it or create a new quotation."
          : "This quotation has been invoiced and can no longer be edited.",
      );
    const { customer, project, customerId, projectId } = await resolveParties(organizationId, body);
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
          customerId,
          projectId,
          customerNameSnapshot: customer?.name ?? body.clientName,
          ...(customer && {
            customerEmailSnapshot: customer.email,
            customerPhoneSnapshot: customer.phone,
            billingAddressSnapshot: customer.billingAddress,
          }),
          projectNameSnapshot: project?.name ?? body.projectName,
          siteAddressSnapshot: body.address || project?.siteAddress,
          notes: body.instructions,
          issueDate: body.date ? new Date(body.date) : undefined,
          validUntil:
            body.validUntil === undefined ? undefined : body.validUntil ? toDateOnly(body.validUntil) : null,
          termsSnapshot: body.terms === undefined ? undefined : optionalText(body.terms),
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

  async changeStatus(
    id: number,
    organizationId: number,
    actorUserId: number,
    next: QuotationStatus,
    note?: string,
  ) {
    const current = await quotationRepository.findOwned(id, organizationId);
    if (!current) throw new ApiError(404, "Quotation not found");
    if (!STATUS_TRANSITIONS[current.status].includes(next))
      throw new ApiError(409, `A ${current.status.toLowerCase()} quotation cannot be marked ${next.toLowerCase()}.`);
    await quotationRepository.applyStatus(id, organizationId, actorUserId, current.status, next, note);
    return this.get(id, organizationId);
  },

  async history(id: number, organizationId: number) {
    if (!(await quotationRepository.findOwned(id, organizationId)))
      throw new ApiError(404, "Quotation not found");
    return quotationRepository.history(id);
  },

  async revision(id: number, organizationId: number, revisionNumber: number) {
    if (!(await quotationRepository.findOwned(id, organizationId)))
      throw new ApiError(404, "Quotation not found");
    const revision = await quotationRepository.findRevision(id, revisionNumber);
    if (!revision) throw new ApiError(404, "Revision not found");
    return revision;
  },

  async delete(id: number, organizationId: number) {
    if (!(await quotationRepository.findOwned(id, organizationId)))
      throw new ApiError(404, "Quotation not found");
    if (await quotationRepository.findInvoiceForQuotation(id, organizationId))
      throw new ApiError(409, "Quotation has invoices and cannot be deleted.");
    await quotationRepository.delete(id, organizationId);
  },
};
