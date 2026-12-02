import prisma from "../lib/prisma.js";
import type { LineItemInput } from "../types/api.js";
import { ApiError } from "./apierror.js";
import { computeLine, type LineAmounts } from "./money.js";

export interface PreparedLine extends LineAmounts {
  description: string;
  unitId: number;
  unitNameSnapshot: string | null;
  sortOrder: number;
}

/**
 * Validates units against the database and recomputes every amount server-side.
 * The result is valid for both QuotationItem and InvoiceItem `createMany` rows.
 */
export const prepareLineItems = async (
  items: LineItemInput[],
): Promise<PreparedLine[]> => {
  const unitIds = [...new Set(items.map((item) => Number(item.unitId)))];
  const units = await prisma.unit.findMany({
    where: { id: { in: unitIds }, isActive: true },
    select: { id: true, shortName: true },
  });
  if (units.length !== unitIds.length)
    throw new ApiError(400, "One or more units of measure are invalid.");
  const shortNames = new Map(units.map((unit) => [unit.id, unit.shortName]));

  return items.map((item, index) => {
    const unitId = Number(item.unitId);
    return {
      description: item.description.trim(),
      unitId,
      unitNameSnapshot:
        item.unitName?.trim().slice(0, 40) || shortNames.get(unitId) || null,
      ...computeLine(item),
      sortOrder: index,
    };
  });
};
