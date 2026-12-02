import { Prisma } from "@prisma/client";
import type { PaymentBody } from "../types/api.js";
import { ApiError } from "../utils/apierror.js";
import { round2 } from "../utils/money.js";
import {
  paymentRepository,
  type PaymentInput,
} from "../repositories/payment.repository.js";

function parse(body: PaymentBody): PaymentInput {
  const invoiceId = Number(body.invoiceId);
  const amount = round2(Number(body.amount));
  const date = new Date(body.date);
  const method = String(body.method ?? "").trim().toUpperCase();
  if (
    !Number.isInteger(invoiceId) || invoiceId <= 0 ||
    !Number.isFinite(amount) || amount <= 0 ||
    !method || Number.isNaN(date.getTime())
  )
    throw new ApiError(400, "Invoice, a positive amount, payment date and method are required.");
  return {
    invoiceId,
    amount,
    date,
    method: method as PaymentInput["method"],
    reference: body.reference?.trim() || null,
    notes: body.notes?.trim() || null,
  };
}

/** Serializable transactions can abort on deadlocks/write conflicts; those are safe to retry. */
async function withRetry<T>(run: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      const retryable =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034";
      if (!retryable || attempt >= attempts) throw error;
    }
  }
}

export const paymentService = {
  list(organizationId: number) {
    return paymentRepository.list(organizationId);
  },

  async create(userId: number, organizationId: number, body: PaymentBody) {
    const input = parse(body);
    const result = await withRetry(() => paymentRepository.create(userId, organizationId, input));
    if (!result) throw new ApiError(404, "Invoice not found.");
    return result;
  },

  async update(id: number, userId: number, organizationId: number, body: PaymentBody) {
    if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, "Invalid payment ID.");
    const input = parse(body);
    const result = await withRetry(() => paymentRepository.update(id, userId, organizationId, input));
    if (!result) throw new ApiError(404, "Payment or invoice not found.");
    return result;
  },

  async delete(id: number, _userId: number, organizationId: number) {
    if (!Number.isInteger(id) || id <= 0) throw new ApiError(400, "Invalid payment ID.");
    if (!(await paymentRepository.delete(id, organizationId)))
      throw new ApiError(404, "Payment not found.");
  },
};
