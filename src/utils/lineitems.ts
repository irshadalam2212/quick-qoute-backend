import type { Prisma } from "@prisma/client";
import type { LineItemInput } from "../types/api.js";

export const toQuotationItemCreate = (item: LineItemInput, sortOrder: number): Prisma.QuotationItemCreateWithoutQuotationInput => ({
  description: item.description,
  unit: { connect: { id: Number(item.unitId) } },
  unitNameSnapshot: item.unitName,
  quantity: Number(item.quantity),
  unitPrice: Number(item.price),
  taxRate: Number(item.taxRate) || 0,
  lineSubtotal: Number(item.quantity) * Number(item.price),
  taxAmount: Number(item.total) - Number(item.quantity) * Number(item.price),
  lineTotal: Number(item.total),
  sortOrder,
});

export const toInvoiceItemCreate = (item: LineItemInput, sortOrder: number): Prisma.InvoiceItemCreateWithoutInvoiceInput => ({
  description: item.description,
  unit: { connect: { id: Number(item.unitId) } },
  unitNameSnapshot: item.unitName,
  quantity: Number(item.quantity),
  unitPrice: Number(item.price),
  taxRate: Number(item.taxRate) || 0,
  lineSubtotal: Number(item.quantity) * Number(item.price),
  taxAmount: Number(item.total) - Number(item.quantity) * Number(item.price),
  lineTotal: Number(item.total),
  sortOrder,
});
