import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma.js";

const toApiPayment = (payment: {
  id: number;
  organizationId: number;
  invoiceId: number;
  recordedByUserId: number;
  amount: Prisma.Decimal;
  currencyCode: string;
  paidAt: Date;
  method: string;
  reference: string | null;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}) => ({
  id: payment.id,
  organizationId: payment.organizationId,
  invoiceId: payment.invoiceId,
  recordedById: payment.recordedByUserId,
  amount: Number(payment.amount),
  currencyCode: payment.currencyCode,
  date: payment.paidAt,
  method: payment.method,
  reference: payment.reference,
  notes: payment.notes,
  createdAt: payment.createdAt,
  updatedAt: payment.updatedAt,
});

export const paymentRepository = {
  async list(organizationId: number) { const payments = await prisma.paymentRecord.findMany({ where: { organizationId }, orderBy: [{ paidAt: "desc" }, { id: "desc" }] }); return payments.map(toApiPayment); },
  async create(userId: number, organizationId: number, input: { invoiceId: number; amount: number; date: Date; method: string; reference: string | null; notes: string | null }) { const payment = await prisma.$transaction(async tx => { const invoice = await tx.invoice.findFirst({ where: { id: input.invoiceId, organizationId }, include: { payments: true } }); if (!invoice) return null; const paid = invoice.payments.reduce((s, p) => s + Number(p.amount), 0) + input.amount; if (paid > Number(invoice.total) + 0.005) throw Error("PAYMENT_EXCEEDS_BALANCE"); return tx.paymentRecord.create({ data: { organizationId, invoiceId: invoice.id, recordedByUserId: userId, amount: input.amount, paidAt: input.date, method: input.method as Prisma.PaymentRecordCreateInput["method"], reference: input.reference, notes: input.notes } }); }, { isolationLevel: "Serializable" }); return payment ? toApiPayment(payment) : null; },
  async update(id: number, userId: number, organizationId: number, input: { invoiceId: number; amount: number; date: Date; method: string; reference: string | null; notes: string | null }) { const payment = await prisma.$transaction(async tx => { const old = await tx.paymentRecord.findFirst({ where: { id, organizationId } }); if (!old) return null; const inv = await tx.invoice.findFirst({ where: { id: input.invoiceId, organizationId }, include: { payments: true } }); if (!inv) return null; const paid = inv.payments.filter(p => p.id !== id).reduce((s, p) => s + Number(p.amount), 0) + input.amount; if (paid > Number(inv.total) + 0.005) throw Error("PAYMENT_EXCEEDS_BALANCE"); return tx.paymentRecord.update({ where: { id }, data: { invoiceId: inv.id, recordedByUserId: userId, amount: input.amount, paidAt: input.date, method: input.method as Prisma.PaymentRecordUpdateInput["method"], reference: input.reference, notes: input.notes } }); }, { isolationLevel: "Serializable" }); return payment ? toApiPayment(payment) : null; },
  async delete(id: number, _userId: number, organizationId: number) { const result = await prisma.paymentRecord.deleteMany({ where: { id, organizationId } }); return result.count > 0; }
};
