import type { QuotationEventType, QuotationStatus } from "@prisma/client";

/** Which manual status changes are allowed from each state. */
export const STATUS_TRANSITIONS: Record<QuotationStatus, QuotationStatus[]> = {
  DRAFT: ["SENT", "CANCELLED"],
  SENT: ["ACCEPTED", "REJECTED", "CANCELLED", "DRAFT"],
  VIEWED: ["ACCEPTED", "REJECTED", "CANCELLED", "DRAFT"],
  ACCEPTED: ["CANCELLED"],
  REJECTED: ["DRAFT"],
  EXPIRED: ["DRAFT", "CANCELLED"],
  CONVERTED: [],
  CANCELLED: ["DRAFT"],
};

export const EVENT_FOR_STATUS: Partial<Record<QuotationStatus, QuotationEventType>> = {
  SENT: "SENT",
  ACCEPTED: "ACCEPTED",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
  EXPIRED: "EXPIRED",
};
