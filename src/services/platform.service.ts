import type { OrganizationStatus, UserStatus } from "@prisma/client";
import type { SafeUser } from "../types/user.js";
import { ApiError } from "../utils/apierror.js";
import { recordAudit } from "../utils/audit.js";
import { GUEST_SLUG_PREFIX, platformRepository } from "../repositories/platform.repository.js";

const isGuestWorkspace = (slug: string) => slug.startsWith(GUEST_SLUG_PREFIX);

export const platformService = {
  stats() {
    return platformRepository.stats();
  },

  async listOrganizations(opts: {
    q?: string;
    status?: OrganizationStatus;
    includeGuests: boolean;
    page: number;
    limit: number;
  }) {
    const { total, rows } = await platformRepository.listOrganizations(opts);
    return {
      total,
      page: opts.page,
      limit: opts.limit,
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        status: row.status,
        isGuest: isGuestWorkspace(row.slug),
        createdAt: row.createdAt,
        owner: row.memberships[0]?.user ?? null,
        counts: {
          members: row._count.memberships,
          quotations: row._count.quotations,
          invoices: row._count.invoices,
        },
      })),
    };
  },

  async getOrganization(id: number) {
    const found = await platformRepository.getOrganization(id);
    if (!found) throw new ApiError(404, "Workspace not found.");
    const { organization, lastActivityAt, audit } = found;
    return {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      status: organization.status,
      isGuest: isGuestWorkspace(organization.slug),
      createdAt: organization.createdAt,
      lastActivityAt,
      counts: {
        members: organization._count.memberships,
        quotations: organization._count.quotations,
        invoices: organization._count.invoices,
        customers: organization._count.customers,
      },
      members: organization.memberships.map((member) => ({
        userId: member.user.id,
        name: member.user.name,
        email: member.user.email,
        role: member.role,
        membershipStatus: member.status,
        accountStatus: member.user.status,
        isPlatformAdmin: member.user.platformRole === "SUPPORT_ADMIN",
        joinedAt: member.joinedAt,
      })),
      audit,
    };
  },

  listPlatformAudit(page: number, limit: number) {
    return platformRepository.listPlatformAudit(page, limit);
  },

  /** Suspends or reactivates a workspace. A reason is mandatory and is written to the audit log. */
  async setOrganizationStatus(
    actor: SafeUser,
    organizationId: number,
    status: Extract<OrganizationStatus, "ACTIVE" | "SUSPENDED">,
    reason: string,
    ip?: string,
  ) {
    const organization = await platformRepository.organizationStatus(organizationId);
    if (!organization) throw new ApiError(404, "Workspace not found.");
    if (organization.status === status)
      throw new ApiError(409, `This workspace is already ${status === "ACTIVE" ? "active" : "suspended"}.`);
    if (status === "ACTIVE" && organization.status !== "SUSPENDED")
      throw new ApiError(409, "Only a suspended workspace can be reactivated.");

    if (status === "SUSPENDED") {
      // Never lock a platform admin out of their own account.
      const members = await platformRepository.findOrganizationMembers(organizationId);
      if (organizationId === actor.organizationId || members.some((m) => m.user.platformRole === "SUPPORT_ADMIN"))
        throw new ApiError(409, "A workspace that contains a platform admin cannot be suspended.");
    }

    await platformRepository.setOrganizationStatus(organizationId, status);
    await recordAudit({
      organizationId,
      actorUserId: actor.id,
      action: status === "SUSPENDED" ? "platform.organization_suspended" : "platform.organization_reactivated",
      entityType: "Organization",
      entityId: organizationId,
      metadata: { reason, workspace: organization.name },
      ipAddress: ip,
    });
    return this.getOrganization(organizationId);
  },

  /** Disables or re-enables a person's account everywhere. Platform admins cannot be changed here. */
  async setUserStatus(actor: SafeUser, userId: number, status: UserStatus, reason: string, ip?: string) {
    if (userId === actor.id) throw new ApiError(400, "You cannot change your own account.");
    const user = await platformRepository.findUser(userId);
    if (!user) throw new ApiError(404, "User not found.");
    if (user.platformRole === "SUPPORT_ADMIN")
      throw new ApiError(403, "Platform admin accounts are managed with the platform-admin command.");
    if (user.status === status)
      throw new ApiError(409, `This account is already ${status === "ACTIVE" ? "active" : "disabled"}.`);

    await platformRepository.setUserStatus(userId, status);
    await recordAudit({
      // Recorded in the person's own workspace so its history shows who acted on the account.
      organizationId: user.memberships[0]?.organizationId ?? actor.organizationId,
      actorUserId: actor.id,
      action: status === "DISABLED" ? "platform.user_disabled" : "platform.user_enabled",
      entityType: "User",
      entityId: userId,
      metadata: { reason, email: user.email },
      ipAddress: ip,
    });
    return { userId, status };
  },
};
