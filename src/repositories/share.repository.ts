import prisma from "../lib/prisma.js";
import { ApiError } from "../utils/apierror.js";

const activeShare = (now: Date) => ({
  OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
});

export const shareRepository = {
  findQuotation(id: number, organizationId: number) {
    return prisma.quotation.findFirst({
      where: { id, organizationId },
      select: { id: true, status: true, validUntil: true, quotationNo: true },
    });
  },

  /** Creates the link, retires older pending links and marks the quotation as sent. */
  createShare(input: {
    quotationId: number;
    actorUserId: number;
    tokenHash: string;
    expiresAt: Date;
  }) {
    const now = new Date();
    return prisma.$transaction(async (tx) => {
      await tx.quotationShare.updateMany({
        where: { quotationId: input.quotationId, response: "PENDING", ...activeShare(now) },
        data: { expiresAt: now },
      });
      const share = await tx.quotationShare.create({
        data: { quotationId: input.quotationId, tokenHash: input.tokenHash, expiresAt: input.expiresAt },
      });
      const latest = await tx.quotationRevision.aggregate({
        where: { quotationId: input.quotationId },
        _max: { revisionNumber: true },
      });
      await tx.quotation.update({
        where: { id: input.quotationId },
        data: { status: "SENT", sentAt: now },
      });
      await tx.quotationEvent.create({
        data: {
          quotationId: input.quotationId,
          actorUserId: input.actorUserId,
          eventType: "SENT",
          metadata: { shareId: share.id, revisionNumber: latest._max.revisionNumber ?? null },
        },
      });
      return share;
    });
  },

  listShares(quotationId: number) {
    return prisma.quotationShare.findMany({
      where: { quotationId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        createdAt: true,
        expiresAt: true,
        response: true,
        responseNote: true,
        firstViewedAt: true,
        lastViewedAt: true,
        respondedAt: true,
      },
    });
  },

  async revokeShare(quotationId: number, shareId: number) {
    const now = new Date();
    const result = await prisma.quotationShare.updateMany({
      where: { id: shareId, quotationId, response: "PENDING", ...activeShare(now) },
      data: { expiresAt: now },
    });
    return result.count > 0;
  },

  /** Everything the public page needs, found by the hash of the secret link token. */
  findByHash(tokenHash: string) {
    return prisma.quotationShare.findUnique({
      where: { tokenHash },
      include: {
        quotation: {
          include: {
            items: { orderBy: { sortOrder: "asc" } },
            organization: { include: { settings: true } },
          },
        },
      },
    });
  },

  /** True when the quotation was edited after the link was created. */
  async editedSince(quotationId: number, since: Date) {
    const latest = await prisma.quotationRevision.aggregate({
      where: { quotationId },
      _max: { createdAt: true },
    });
    const last = latest._max.createdAt;
    return last !== null && last.getTime() > since.getTime();
  },

  /** Records the first and latest view; the first view also advances the quotation to VIEWED. */
  async recordView(shareId: number, quotationId: number, alreadyViewed: boolean) {
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.quotationShare.update({
        where: { id: shareId },
        data: { lastViewedAt: now, ...(alreadyViewed ? {} : { firstViewedAt: now }) },
      });
      if (alreadyViewed) return;
      const advanced = await tx.quotation.updateMany({
        where: { id: quotationId, status: "SENT" },
        data: { status: "VIEWED", viewedAt: now },
      });
      await tx.quotationEvent.create({
        data: {
          quotationId,
          eventType: "VIEWED",
          metadata: { shareId, statusChanged: advanced.count > 0 },
        },
      });
    });
  },

  /** Stores the customer's answer once; a second answer or a changed status rolls everything back. */
  async respond(input: {
    shareId: number;
    quotationId: number;
    response: "ACCEPTED" | "REJECTED";
    note: string | null;
    respondentName: string;
    ip?: string;
  }) {
    const now = new Date();
    await prisma.$transaction(async (tx) => {
      const answered = await tx.quotationShare.updateMany({
        where: { id: input.shareId, response: "PENDING", ...activeShare(now) },
        data: { response: input.response, respondedAt: now, responseNote: input.note },
      });
      if (answered.count !== 1) throw new ApiError(409, "This quotation has already been answered.");
      const changed = await tx.quotation.updateMany({
        where: { id: input.quotationId, status: { in: ["SENT", "VIEWED"] } },
        data: {
          status: input.response,
          ...(input.response === "ACCEPTED" ? { acceptedAt: now } : { rejectedAt: now }),
        },
      });
      if (changed.count !== 1) throw new ApiError(409, "This quotation can no longer be answered.");
      await tx.quotationEvent.create({
        data: {
          quotationId: input.quotationId,
          eventType: input.response,
          message: input.note,
          metadata: { shareId: input.shareId, respondentName: input.respondentName, ip: input.ip ?? null },
        },
      });
    });
  },
};
