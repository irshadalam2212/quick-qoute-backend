import type { OrganizationStatus, Prisma, UserStatus } from "@prisma/client";
import prisma from "../lib/prisma.js";

/** Throwaway demo workspaces created by "Continue as guest". */
export const GUEST_SLUG_PREFIX = "guest-demo-";
const realWorkspace: Prisma.OrganizationWhereInput = { NOT: { slug: { startsWith: GUEST_SLUG_PREFIX } } };

/**
 * Everything here returns operational metadata only (names, statuses, counts). Quotations,
 * invoices, customers and other business content are never selected.
 */
export const platformRepository = {
  async stats() {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const [workspaces, active, suspended, newWorkspaces, guests, users, quotations, invoices] = await Promise.all([
      prisma.organization.count({ where: realWorkspace }),
      prisma.organization.count({ where: { ...realWorkspace, status: "ACTIVE" } }),
      prisma.organization.count({ where: { ...realWorkspace, status: "SUSPENDED" } }),
      prisma.organization.count({ where: { ...realWorkspace, createdAt: { gte: since } } }),
      prisma.organization.count({ where: { slug: { startsWith: GUEST_SLUG_PREFIX } } }),
      prisma.user.count(),
      prisma.quotation.count(),
      prisma.invoice.count(),
    ]);
    return { workspaces, active, suspended, newWorkspaces30d: newWorkspaces, guestWorkspaces: guests, users, quotations, invoices };
  },

  async listOrganizations(opts: {
    q?: string;
    status?: OrganizationStatus;
    includeGuests: boolean;
    page: number;
    limit: number;
  }) {
    const where: Prisma.OrganizationWhereInput = {
      ...(opts.includeGuests ? {} : realWorkspace),
      ...(opts.status && { status: opts.status }),
      ...(opts.q && {
        OR: [
          { name: { contains: opts.q } },
          { slug: { contains: opts.q } },
          { memberships: { some: { user: { email: { contains: opts.q } } } } },
        ],
      }),
    };
    const [total, rows] = await Promise.all([
      prisma.organization.count({ where }),
      prisma.organization.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (opts.page - 1) * opts.limit,
        take: opts.limit,
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          createdAt: true,
          _count: { select: { memberships: true, quotations: true, invoices: true } },
          memberships: {
            where: { role: "OWNER" },
            take: 1,
            select: { user: { select: { id: true, name: true, email: true } } },
          },
        },
      }),
    ]);
    return { total, rows };
  },

  async getOrganization(id: number) {
    const organization = await prisma.organization.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        slug: true,
        status: true,
        createdAt: true,
        _count: { select: { memberships: true, quotations: true, invoices: true, customers: true } },
        memberships: {
          orderBy: { joinedAt: "asc" },
          select: {
            role: true,
            status: true,
            joinedAt: true,
            user: { select: { id: true, name: true, email: true, status: true, platformRole: true } },
          },
        },
      },
    });
    if (!organization) return null;
    const [lastQuotation, lastInvoice, lastSession, audit] = await Promise.all([
      prisma.quotation.aggregate({ where: { organizationId: id }, _max: { createdAt: true } }),
      prisma.invoice.aggregate({ where: { organizationId: id }, _max: { createdAt: true } }),
      prisma.authSession.aggregate({ where: { organizationId: id }, _max: { lastUsedAt: true, createdAt: true } }),
      prisma.auditLog.findMany({
        where: { organizationId: id },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          metadata: true,
          createdAt: true,
          actor: { select: { id: true, name: true, email: true } },
        },
      }),
    ]);
    const activity = [
      lastQuotation._max.createdAt,
      lastInvoice._max.createdAt,
      lastSession._max.lastUsedAt,
      lastSession._max.createdAt,
    ].filter((date): date is Date => date !== null);
    return {
      organization,
      lastActivityAt: activity.length ? new Date(Math.max(...activity.map((d) => d.getTime()))) : null,
      audit,
    };
  },

  /** Platform-admin actions across all workspaces, newest first. */
  async listPlatformAudit(page: number, limit: number) {
    const where: Prisma.AuditLogWhereInput = { action: { startsWith: "platform." } };
    const [total, rows] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          metadata: true,
          createdAt: true,
          organization: { select: { id: true, name: true } },
          actor: { select: { id: true, name: true, email: true } },
        },
      }),
    ]);
    return { total, rows };
  },

  findOrganizationMembers(id: number) {
    return prisma.organizationMember.findMany({
      where: { organizationId: id },
      select: { user: { select: { id: true, platformRole: true } } },
    });
  },

  organizationStatus(id: number) {
    return prisma.organization.findUnique({ where: { id }, select: { id: true, name: true, status: true } });
  },

  /** Changes the workspace status and signs everyone out of it in one transaction. */
  async setOrganizationStatus(id: number, status: OrganizationStatus) {
    await prisma.$transaction(async (tx) => {
      await tx.organization.update({ where: { id }, data: { status } });
      if (status !== "ACTIVE") {
        await tx.authSession.updateMany({
          where: { organizationId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
    });
  },

  findUser(id: number) {
    return prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        status: true,
        platformRole: true,
        memberships: { orderBy: { joinedAt: "asc" }, take: 1, select: { organizationId: true } },
      },
    });
  },

  async setUserStatus(id: number, status: UserStatus) {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { status } });
      if (status === "DISABLED") {
        await tx.authSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      }
    });
  },
};
