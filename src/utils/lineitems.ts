import prisma from "../lib/prisma.js";
import type { LineItemInput } from "../types/api.js";
import { ApiError } from "./apierror.js";
import { computeLine, type LineAmounts } from "./money.js";

export type PricingMode = "LUMP_SUM" | "QUANTITY_RATE";

export interface PreparedLine extends LineAmounts {
  description: string;
  pricingMode: PricingMode;
  unitId: number | null;
  unitNameSnapshot: string | null;
  sortOrder: number;
}

/**
 * Validates units against the database and recomputes every amount server-side.
 * Lump-sum lines are one fixed amount (quantity 1) and need no unit.
 */
export const prepareLineItems = async (
  items: LineItemInput[],
): Promise<PreparedLine[]> => {
  const isLump = (item: LineItemInput) => item.pricingMode === "LUMP_SUM";
  const unitIds = [
    ...new Set(items.filter((item) => !isLump(item)).map((item) => Number(item.unitId))),
  ];
  const units = unitIds.length
    ? await prisma.unit.findMany({
        where: { id: { in: unitIds }, isActive: true },
        select: { id: true, shortName: true },
      })
    : [];
  if (units.length !== unitIds.length)
    throw new ApiError(400, "One or more units of measure are invalid.");
  const shortNames = new Map(units.map((unit) => [unit.id, unit.shortName]));

  return items.map((item, index) => {
    const lump = isLump(item);
    const unitId = lump ? null : Number(item.unitId);
    return {
      description: item.description.trim(),
      pricingMode: lump ? "LUMP_SUM" : "QUANTITY_RATE",
      unitId,
      unitNameSnapshot: lump
        ? null
        : item.unitName?.trim().slice(0, 40) || shortNames.get(unitId as number) || null,
      ...computeLine(item),
      sortOrder: index,
    };
  });
};

/** Invoice items have no pricingMode column; a lump-sum line is simply one without a unit. */
export const toInvoiceRows = (lines: PreparedLine[]) =>
  lines.map(({ pricingMode: _pricingMode, ...row }) => row);
