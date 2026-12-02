import type { Prisma } from "@prisma/client";
import prisma from "../lib/prisma.js";

export interface AuditEntry {
  organizationId: number;
  actorUserId?: number | null;
  action: string;
  entityType: string;
  entityId: string | number;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string;
}

/** Best-effort audit trail: a logging failure must never fail the action it describes. */
export const recordAudit = async (entry: AuditEntry): Promise<void> => {
  try {
    await prisma.auditLog.create({
      data: {
        organizationId: entry.organizationId,
        actorUserId: entry.actorUserId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: String(entry.entityId),
        metadata: entry.metadata,
        ipAddress: entry.ipAddress?.slice(0, 45),
      },
    });
  } catch (error) {
    console.error("Failed to write audit log:", error);
  }
};
