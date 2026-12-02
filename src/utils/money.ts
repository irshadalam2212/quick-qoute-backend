import { ApiError } from "./apierror.js";

export const round2 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const round3 = (value: number): number =>
  Math.round((value + Number.EPSILON) * 1000) / 1000;

export interface LineAmounts {
  quantity: number;
  unitPrice: number;
  taxRate: number;
  lineSubtotal: number;
  taxAmount: number;
  lineTotal: number;
}

/**
 * Server-side line maths, mirroring the UI: GST is applied per line
 * (line total = qty x rate x (1 + GST%)). Client-sent totals are never trusted.
 */
export const computeLine = (input: {
  quantity?: unknown;
  price: unknown;
  taxRate?: unknown;
  /** LUMP_SUM lines are a single fixed amount: quantity is always 1 and `price` is that amount. */
  pricingMode?: "LUMP_SUM" | "QUANTITY_RATE";
}): LineAmounts => {
  const quantity = input.pricingMode === "LUMP_SUM" ? 1 : round3(Number(input.quantity));
  const unitPrice = round2(Number(input.price));
  const taxRate = round2(Number(input.taxRate ?? 0) || 0);
  if (![quantity, unitPrice, taxRate].every(Number.isFinite) || quantity <= 0 || unitPrice < 0 || taxRate < 0)
    throw new ApiError(400, "Line items need a positive quantity and a non-negative rate and GST.");

  const lineSubtotal = round2(quantity * unitPrice);
  const lineTotal = round2(lineSubtotal * (1 + taxRate / 100));
  return {
    quantity,
    unitPrice,
    taxRate,
    lineSubtotal,
    taxAmount: round2(lineTotal - lineSubtotal),
    lineTotal,
  };
};

export interface DocumentTotals {
  subtotal: number;
  taxRate: number;
  taxAmount: number;
  discountAmount: number;
  total: number;
}

/** subtotal = sum of line totals; document GST applies to it; discount is a flat amount. */
export const computeTotals = (
  lines: Pick<LineAmounts, "lineTotal" | "taxRate">[],
  body: { taxRate?: unknown; discount?: unknown },
): DocumentTotals => {
  const subtotal = round2(lines.reduce((sum, line) => sum + line.lineTotal, 0));
  const taxRate = round2(Number(body.taxRate ?? 0) || 0);
  const discountAmount = round2(Number(body.discount ?? 0) || 0);
  if (taxRate < 0 || taxRate > 100 || discountAmount < 0 || discountAmount > subtotal)
    throw new ApiError(400, "Discount cannot exceed the subtotal and GST must be between 0 and 100.");

  // GST is charged either per line or once on the whole document; both would tax twice.
  if (taxRate > 0 && lines.some((line) => line.taxRate > 0))
    throw new ApiError(
      400,
      "Apply GST either on each line or on the whole document, not both.",
    );

  const taxAmount = round2((subtotal * taxRate) / 100);
  return {
    subtotal,
    taxRate,
    taxAmount,
    discountAmount,
    total: round2(subtotal - discountAmount + taxAmount),
  };
};
