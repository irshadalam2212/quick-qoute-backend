import type { MembershipRole, MembershipStatus } from "@prisma/client";
import prisma from "../lib/prisma.js";

export const memberRepository = {
  async list(organizationId: number) {
    const members = await prisma.organizationMember.findMany({
      where: { organizationId },
      include: { user: { select: { id: true, name: true, email: true, status: true } } },
      orderBy: { joinedAt: "asc" },
    });
    return members.map((member) => ({
      userId: member.userId,
      name: member.user.name,
      email: member.user.email,
      role: member.role,
      status: member.status,
      joinedAt: member.joinedAt,
    }));
  },

  find(organizationId: number, userId: number) {
    return prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
    });
  },

  update(
    organizationId: number,
    userId: number,
    data: { role?: MembershipRole; status?: MembershipStatus },
  ) {
    return prisma.organizationMember.update({
      where: { organizationId_userId: { organizationId, userId } },
      data,
    });
  },

  findUserByEmail(email: string) {
    return prisma.user.findUnique({ where: { email }, select: { id: true } });
  },

  listPendingInvitations(organizationId: number) {
    return prisma.organizationInvitation.findMany({
      where: { organizationId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    });
  },

  /** Replaces any earlier pending invitation for the same email. */
  async createInvitation(input: {
    organizationId: number;
    email: string;
    role: MembershipRole;
    tokenHash: string;
    invitedByUserId: number;
    expiresAt: Date;
  }) {
    return prisma.$transaction(async (tx) => {
      await tx.organizationInvitation.updateMany({
        where: {
          organizationId: input.organizationId,
          email: input.email,
          acceptedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      return tx.organizationInvitation.create({ data: input });
    });
  },

  async revokeInvitation(organizationId: number, id: number) {
    const result = await prisma.organizationInvitation.updateMany({
      where: { id, organizationId, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return result.count > 0;
  },

  findInvitationByHash(tokenHash: string) {
    return prisma.organizationInvitation.findUnique({
      where: { tokenHash },
      include: { organization: { select: { id: true, name: true, status: true } } },
    });
  },

  /** Creates the account and membership and consumes the invitation in one transaction. */
  async acceptInvitation(input: {
    invitationId: number;
    organizationId: number;
    role: MembershipRole;
    name: string;
    email: string;
    passwordHash: string;
  }) {
    return prisma.$transaction(async (tx) => {
      // Consuming first makes a double-submit of the same token fail instead of racing.
      const consumed = await tx.organizationInvitation.updateMany({
        where: { id: input.invitationId, acceptedAt: null, revokedAt: null },
        data: { acceptedAt: new Date() },
      });
      if (consumed.count !== 1) return null;
      return tx.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash: input.passwordHash,
          memberships: { create: { organizationId: input.organizationId, role: input.role } },
        },
        select: { id: true, name: true, email: true },
      });
    });
  },
};
