import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma.js";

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
  async findAll(organizationId: number) {
    const rows = await prisma.quotation.findMany({
      where: { organizationId },
      include: quotationInclude,
      orderBy: { createdAt: "desc" },
    });
    return rows.map(toApiQuotation);
  },
  async findById(id: number, organizationId: number) {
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
