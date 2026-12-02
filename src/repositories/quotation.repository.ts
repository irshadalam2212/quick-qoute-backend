import { Prisma, type QuotationStatus } from "@prisma/client";
import prisma from "../lib/prisma.js";
import { ApiError } from "../utils/apierror.js";
import { EVENT_FOR_STATUS } from "../utils/quotation-status.js";

const quotationInclude = {
  items: {
    orderBy: { sortOrder: "asc" as const },
  },
} satisfies Prisma.QuotationInclude;

const numberValue = (value: Prisma.Decimal | number | null | undefined) =>
  value == null ? 0 : Number(value);

const toApiQuotation = (quote: Prisma.QuotationGetPayload<{ include: typeof quotationInclude }>) => ({
  id: quote.id,
  organizationId: quote.organizationId,
  customerId: quote.customerId,
  projectId: quote.projectId,
  quotationNo: quote.quotationNo,
  date: quote.issueDate,
  clientName: quote.customerNameSnapshot,
  clientEmail: quote.customerEmailSnapshot,
  clientPhone: quote.customerPhoneSnapshot,
  projectName: quote.projectNameSnapshot ?? "",
  address: quote.siteAddressSnapshot ?? quote.billingAddressSnapshot ?? "",
  instructions: quote.notes ?? "",
  terms: quote.termsSnapshot,
  validUntil: quote.validUntil,
  sentAt: quote.sentAt,
  viewedAt: quote.viewedAt,
  acceptedAt: quote.acceptedAt,
  rejectedAt: quote.rejectedAt,
  convertedAt: quote.convertedAt,
  items: quote.items.map((item) => ({
    id: item.id,
    description: item.description,
    pricingMode: item.pricingMode,
    unitId: item.unitId ?? 0,
    unitName: item.unitNameSnapshot,
    quantity: numberValue(item.quantity),
    price: numberValue(item.unitPrice),
    taxRate: numberValue(item.taxRate),
    total: numberValue(item.lineTotal),
    quotationId: item.quotationId,
  })),
  subtotal: numberValue(quote.subtotal),
  taxRate: numberValue(quote.taxRate),
  taxAmount: numberValue(quote.taxAmount),
  discount: numberValue(quote.discountAmount),
  grandTotal: numberValue(quote.total),
  total: numberValue(quote.total),
  status: quote.status,
  createdById: quote.createdByUserId,
  createdAt: quote.createdAt,
  updatedAt: quote.updatedAt,
});

export const quotationRepository = {
  findNumbers(organizationId: number, prefix: string) {
    return prisma.quotation.findMany({
      where: { organizationId, quotationNo: { startsWith: prefix } },
      select: { quotationNo: true },
    });
  },
  async create(data: Prisma.QuotationCreateInput) {
    return prisma.$transaction(async (tx) => {
      const row = await tx.quotation.create({ data, include: quotationInclude });
      const apiRow = toApiQuotation(row);
      await tx.quotationRevision.create({
        data: {
          quotationId: row.id,
          revisionNumber: 1,
          createdByUserId: row.createdByUserId,
          snapshot: JSON.parse(JSON.stringify(apiRow)),
        },
      });
      await tx.quotationEvent.create({
        data: { quotationId: row.id, actorUserId: row.createdByUserId, eventType: "CREATED" },
      });
      return apiRow;
    });
  },
  /** Workspace defaults applied to new quotations. */
  async getDocumentDefaults(organizationId: number) {
    const settings = await prisma.organizationSettings.findUnique({
      where: { organizationId },
      select: { defaultTerms: true, quotationValidityDays: true },
    });
    return {
      defaultTerms: settings?.defaultTerms ?? null,
      validityDays: settings?.quotationValidityDays ?? 15,
    };
  },

  /** Quotations whose validity has passed and that nobody answered become EXPIRED. */
  async expireStale(organizationId: number) {
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    await prisma.quotation.updateMany({
      where: { organizationId, status: { in: ["SENT", "VIEWED"] }, validUntil: { lt: today } },
      data: { status: "EXPIRED" },
    });
  },

  async findAll(organizationId: number) {
    await this.expireStale(organizationId);
    const rows = await prisma.quotation.findMany({
      where: { organizationId },
      include: quotationInclude,
      orderBy: { createdAt: "desc" },
    });
    return rows.map(toApiQuotation);
  },
  async findById(id: number, organizationId: number) {
    await this.expireStale(organizationId);
    const row = await prisma.quotation.findFirst({
      where: { id, organizationId },
      include: quotationInclude,
    });
    return row ? toApiQuotation(row) : null;
  },
  findOwned(id: number, organizationId: number) {
    return prisma.quotation.findFirst({ where: { id, organizationId } });
  },
  async update(
    id: number,
    organizationId: number,
    actorUserId: number,
    data: Prisma.QuotationUncheckedUpdateManyInput,
    items: Omit<Prisma.QuotationItemCreateManyInput, "quotationId">[],
  ) {
    return prisma.$transaction(async (tx) => {
      // The write comes first so concurrent updates queue on the row lock and the
      // revision count below is read only after the previous update committed.
      const updated = await tx.quotation.updateMany({ where: { id, organizationId }, data });
      if (updated.count === 0) return null;
      await tx.quotationItem.deleteMany({ where: { quotationId: id } });
      await tx.quotationItem.createMany({
        data: items.map((item) => ({ ...item, quotationId: id })),
      });
      const row = await tx.quotation.findFirst({
        where: { id, organizationId },
        include: quotationInclude,
      });
      if (!row) return null;
      const apiRow = toApiQuotation(row);
      const latest = await tx.quotationRevision.aggregate({
        where: { quotationId: id },
        _max: { revisionNumber: true },
      });
      const revisionCount = latest._max.revisionNumber ?? 0;
      await tx.quotationRevision.create({
        data: {
          quotationId: id,
          revisionNumber: revisionCount + 1,
          createdByUserId: actorUserId,
          snapshot: JSON.parse(JSON.stringify(apiRow)),
        },
      });
      await tx.quotationEvent.create({
        data: {
          quotationId: id,
          actorUserId,
          eventType: "UPDATED",
        },
      });
      return apiRow;
    });
  },
  /** Manual status change with its timeline event; pending customer links stop working. */
  async applyStatus(
    id: number,
    organizationId: number,
    actorUserId: number,
    from: QuotationStatus,
    to: QuotationStatus,
    note?: string,
  ) {
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const changed = await tx.quotation.updateMany({
        where: { id, organizationId, status: from },
        data: {
          status: to,
          ...(to === "SENT" && { sentAt: now }),
          ...(to === "ACCEPTED" && { acceptedAt: now }),
          ...(to === "REJECTED" && { rejectedAt: now }),
        },
      });
      if (changed.count === 0) throw new ApiError(409, "The quotation changed. Refresh and try again.");
      if (to !== "SENT") {
        await tx.quotationShare.updateMany({
          where: { quotationId: id, response: "PENDING", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
          data: { expiresAt: now },
        });
      }
      await tx.quotationEvent.create({
        data: {
          quotationId: id,
          actorUserId,
          eventType: EVENT_FOR_STATUS[to] ?? "UPDATED",
          message: note || (to === "DRAFT" ? "Reopened as draft" : null),
          metadata: { manual: true, from, to },
        },
      });
    });
  },

  /** Raising an invoice marks the quotation as converted (unless it was turned down). */
  async markConverted(id: number, organizationId: number, actorUserId: number) {
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const changed = await tx.quotation.updateMany({
        where: { id, organizationId, status: { in: ["DRAFT", "SENT", "VIEWED", "ACCEPTED"] } },
        data: { status: "CONVERTED", convertedAt: now },
      });
      if (changed.count === 0) return;
      await tx.quotationShare.updateMany({
        where: { quotationId: id, response: "PENDING", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
        data: { expiresAt: now },
      });
      await tx.quotationEvent.create({
        data: { quotationId: id, actorUserId, eventType: "CONVERTED_TO_INVOICE" },
      });
    });
  },

  async history(id: number) {
    const [revisions, events] = await Promise.all([
      prisma.quotationRevision.findMany({
        where: { quotationId: id },
        orderBy: { revisionNumber: "desc" },
        select: {
          revisionNumber: true,
          createdAt: true,
          snapshot: true,
          createdBy: { select: { id: true, name: true } },
        },
      }),
      prisma.quotationEvent.findMany({
        where: { quotationId: id },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          eventType: true,
          message: true,
          metadata: true,
          createdAt: true,
          actor: { select: { id: true, name: true } },
        },
      }),
    ]);
    return {
      revisions: revisions.map((revision) => {
        const snapshot = revision.snapshot as { grandTotal?: number; items?: unknown[] } | null;
        return {
          revisionNumber: revision.revisionNumber,
          createdAt: revision.createdAt,
          createdBy: revision.createdBy,
          grandTotal: snapshot?.grandTotal ?? null,
          itemCount: Array.isArray(snapshot?.items) ? snapshot.items.length : null,
        };
      }),
      events,
    };
  },

  findRevision(quotationId: number, revisionNumber: number) {
    return prisma.quotationRevision.findUnique({
      where: { quotationId_revisionNumber: { quotationId, revisionNumber } },
      select: { revisionNumber: true, createdAt: true, snapshot: true, createdBy: { select: { id: true, name: true } } },
    });
  },

  findInvoiceForQuotation(id: number, organizationId: number) {
    return prisma.invoice.findFirst({
      where: { quotationId: id, organizationId },
      select: { id: true },
    });
  },
  delete(id: number, organizationId: number) {
    return prisma.quotation.deleteMany({ where: { id, organizationId } });
  },
};
