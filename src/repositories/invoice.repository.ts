import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma.js";
import { ApiError } from "../utils/apierror.js";

export const invoiceInclude = {
  items: { orderBy: { sortOrder: "asc" as const } },
  payments: { select: { amount: true } },
} satisfies Prisma.InvoiceInclude;

type InvoiceWithDetails = Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>;
const amount = (value: Prisma.Decimal | number | null | undefined) => value == null ? 0 : Number(value);

const toApiInvoice = (invoice: InvoiceWithDetails) => {
  const receivedAmount = invoice.payments.reduce((sum, payment) => sum + amount(payment.amount), 0);
  const grandTotal = amount(invoice.total);
  return {
    id: invoice.id,
    organizationId: invoice.organizationId,
    invoiceNo: invoice.invoiceNo,
    quotationId: invoice.quotationId,
    customerId: invoice.customerId,
    projectId: invoice.projectId,
    createdById: invoice.createdByUserId,
    status: invoice.status,
    currencyCode: invoice.currencyCode,
    clientName: invoice.customerNameSnapshot,
    clientEmail: invoice.customerEmailSnapshot,
    clientPhone: invoice.customerPhoneSnapshot,
    address: invoice.siteAddressSnapshot ?? invoice.billingAddressSnapshot ?? "",
    projectName: invoice.projectNameSnapshot ?? "",
    notes: invoice.notes ?? "",
    items: (invoice.items ?? []).map((item) => ({
      id: item.id,
      invoiceId: item.invoiceId,
      catalogItemId: item.catalogItemId,
      unitId: item.unitId,
      // Invoice lines have no stored mode; a line without a unit is a lump-sum amount.
      pricingMode: item.unitId == null ? "LUMP_SUM" : "QUANTITY_RATE",
      unitName: item.unitNameSnapshot,
      description: item.description,
      quantity: amount(item.quantity),
      price: amount(item.unitPrice),
      taxRate: amount(item.taxRate),
      subtotal: amount(item.lineSubtotal),
      taxAmount: amount(item.taxAmount),
      discount: amount(item.discountAmount),
      total: amount(item.lineTotal),
      sortOrder: item.sortOrder,
    })),
    subtotal: amount(invoice.subtotal),
    taxRate: amount(invoice.taxRate),
    taxAmount: amount(invoice.taxAmount),
    discount: amount(invoice.discountAmount),
    grandTotal,
    receivedAmount,
    paymentStatus: receivedAmount >= grandTotal - 0.005 ? "PAID" : receivedAmount > 0 ? "PARTIAL" : "UNPAID",
    issueDate: invoice.issueDate,
    dueDate: invoice.dueDate,
    createdAt: invoice.createdAt,
    updatedAt: invoice.updatedAt,
  };
};

export const invoiceRepository = {
  findQuotation(id: number, organizationId: number) {
    return prisma.quotation.findFirst({
      where: { id, organizationId },
      select: {
        id: true,
        customerId: true,
        projectId: true,
        customerNameSnapshot: true,
        customerEmailSnapshot: true,
        customerPhoneSnapshot: true,
        billingAddressSnapshot: true,
        projectNameSnapshot: true,
        siteAddressSnapshot: true,
        notes: true,
        termsSnapshot: true,
      },
    });
  },
  async create(data: Prisma.InvoiceCreateInput) {
    return toApiInvoice(await prisma.invoice.create({ data, include: invoiceInclude }));
  },
  async findAll(organizationId: number) {
    const invoices = await prisma.invoice.findMany({
      where: { organizationId },
      include: invoiceInclude,
      orderBy: { createdAt: "desc" },
    });
    return invoices.map(toApiInvoice);
  },
  async findById(id: number, organizationId: number) {
    const invoice = await prisma.invoice.findFirst({ where: { id, organizationId }, include: invoiceInclude });
    return invoice ? toApiInvoice(invoice) : null;
  },
  findOwned(id: number, organizationId: number) {
    return prisma.invoice.findFirst({ where: { id, organizationId } });
  },
  findNumbers(organizationId: number, prefix: string) {
    return prisma.invoice.findMany({
      where: { organizationId, invoiceNo: { startsWith: prefix } },
      select: { invoiceNo: true },
    });
  },
  async update(
    id: number,
    organizationId: number,
    data: Prisma.InvoiceUncheckedUpdateInput,
    items: Omit<Prisma.InvoiceItemCreateManyInput, "invoiceId">[],
    newTotal: number,
  ) {
    return prisma.$transaction(async (tx) => {
      // Write first so concurrent edits and payments queue on the invoice row lock.
      const touched = await tx.invoice.updateMany({
        where: { id, organizationId },
        data: { updatedAt: new Date() },
      });
      if (touched.count === 0) return null;
      const paid = await tx.paymentRecord.aggregate({
        where: { invoiceId: id },
        _sum: { amount: true },
      });
      if (Number(paid._sum.amount ?? 0) > newTotal + 0.005)
        throw new ApiError(409, "Invoice total cannot be lower than the payments already recorded.");
      await tx.invoice.update({ where: { id }, data });
      await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
      await tx.invoiceItem.createMany({ data: items.map((item) => ({ ...item, invoiceId: id })) });
      const updated = await tx.invoice.findFirst({ where: { id, organizationId }, include: invoiceInclude });
      return updated ? toApiInvoice(updated) : null;
    });
  },
  countPayments(id: number) {
    return prisma.paymentRecord.count({ where: { invoiceId: id } });
  },
  delete(id: number, organizationId: number) {
    return prisma.invoice.deleteMany({ where: { id, organizationId } });
  },
};
