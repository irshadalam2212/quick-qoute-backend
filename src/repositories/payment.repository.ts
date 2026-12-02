import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma.js";
import { ApiError } from "../utils/apierror.js";

type PaymentRow = Prisma.PaymentRecordGetPayload<object>;

const toApiPayment = (payment: PaymentRow) => ({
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

export interface PaymentInput {
  invoiceId: number;
  amount: number;
  date: Date;
  method: PaymentRow["method"];
  reference: string | null;
  notes: string | null;
}

/** Throws unless `amount` fits in the invoice's unpaid balance (excluding `ignorePaymentId`). */
const assertWithinBalance = async (
  tx: Prisma.TransactionClient,
  organizationId: number,
  input: PaymentInput,
  ignorePaymentId?: number,
) => {
  const invoice = await tx.invoice.findFirst({
    where: { id: input.invoiceId, organizationId },
    include: { payments: true },
  });
  if (!invoice) return null;
  if (invoice.status === "VOID")
    throw new ApiError(409, "Cannot record payments against a void invoice.");
  const alreadyPaid = invoice.payments
    .filter((payment) => payment.id !== ignorePaymentId)
    .reduce((sum, payment) => sum + Number(payment.amount), 0);
  if (alreadyPaid + input.amount > Number(invoice.total) + 0.005)
    throw new ApiError(400, "Payment amount exceeds the remaining invoice balance.");
  return invoice;
};

export const paymentRepository = {
  async list(organizationId: number) {
    const payments = await prisma.paymentRecord.findMany({
      where: { organizationId },
      orderBy: [{ paidAt: "desc" }, { id: "desc" }],
    });
    return payments.map(toApiPayment);
  },

  async create(userId: number, organizationId: number, input: PaymentInput) {
    const payment = await prisma.$transaction(
      async (tx) => {
        const invoice = await assertWithinBalance(tx, organizationId, input);
        if (!invoice) return null;
        return tx.paymentRecord.create({
          data: {
            organizationId,
            invoiceId: invoice.id,
            recordedByUserId: userId,
            amount: input.amount,
            paidAt: input.date,
            method: input.method,
            reference: input.reference,
            notes: input.notes,
          },
        });
      },
      { isolationLevel: "Serializable" },
    );
    return payment ? toApiPayment(payment) : null;
  },

  async update(id: number, userId: number, organizationId: number, input: PaymentInput) {
    const payment = await prisma.$transaction(
      async (tx) => {
        const existing = await tx.paymentRecord.findFirst({ where: { id, organizationId } });
        if (!existing) return null;
        const invoice = await assertWithinBalance(tx, organizationId, input, id);
        if (!invoice) return null;
        return tx.paymentRecord.update({
          where: { id },
          data: {
            invoiceId: invoice.id,
            recordedByUserId: userId,
            amount: input.amount,
            paidAt: input.date,
            method: input.method,
            reference: input.reference,
            notes: input.notes,
          },
        });
      },
      { isolationLevel: "Serializable" },
    );
    return payment ? toApiPayment(payment) : null;
  },

  async delete(id: number, organizationId: number) {
    const result = await prisma.paymentRecord.deleteMany({ where: { id, organizationId } });
    return result.count > 0;
  },
};
