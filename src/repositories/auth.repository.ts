import type { MembershipRole, Prisma } from "@prisma/client";
import prisma from "../lib/prisma.js";
import type { SafeUser } from "../types/user.js";

const authUserInclude = {
  memberships: {
    where: {
      status: "ACTIVE",
      organization: { status: "ACTIVE" },
    },
    include: { organization: { include: { settings: true } } },
    orderBy: { joinedAt: "asc" },
  },
} satisfies Prisma.UserInclude;

type AuthUserRecord = Prisma.UserGetPayload<{
  include: typeof authUserInclude;
}>;

const legacyRole = (
  role: MembershipRole,
  platformRole: AuthUserRecord["platformRole"],
): SafeUser["role"] =>
  role === "OWNER" || role === "ADMIN" || platformRole === "SUPPORT_ADMIN"
    ? "ADMIN"
    : "USER";

const toSafeUser = (
  user: AuthUserRecord,
  organizationId?: number,
): SafeUser | null => {
  const membership = user.memberships.find(
    (entry) =>
      entry.status === "ACTIVE" &&
      (organizationId === undefined || entry.organizationId === organizationId),
  );
  if (!membership) return null;
  const settings = membership.organization.settings;

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    platformRole: user.platformRole,
    status: user.status,
    organizationId: membership.organizationId,
    membershipRole: membership.role,
    role: legacyRole(membership.role, user.platformRole),
    companyName: settings?.companyName ?? settings?.legalName ?? membership.organization.name,
    mobileNumber: settings?.phone ?? null,
    alternateMobile: settings?.alternatePhone ?? null,
    website: settings?.website ?? null,
    gstNumber: settings?.gstNumber ?? null,
    panNumber: settings?.panNumber ?? null,
    services: settings?.services ?? null,
    address: settings?.address ?? null,
    logo: settings?.logoUrl ?? null,
    signature: settings?.signatureUrl ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
};

export const authRepository = {
  findByEmail(email: string) {
    return prisma.user.findUnique({
      where: { email },
      include: authUserInclude,
    });
  },

  async findAccessUser(id: number, organizationId: number) {
    const user = await prisma.user.findUnique({
      where: { id, status: "ACTIVE" },
      include: authUserInclude,
    });
    return user ? toSafeUser(user, organizationId) : null;
  },

  async findProfile(id: number, organizationId: number) {
    const user = await prisma.user.findUnique({
      where: { id },
      include: authUserInclude,
    });
    return user ? toSafeUser(user, organizationId) : null;
  },

  createRegisteredUser(input: {
    name: string;
    email: string;
    passwordHash: string;
    companyName: string;
    organizationSlug: string;
    mobileNumber?: string | null;
    alternateMobile?: string | null;
    website?: string | null;
    gstNumber?: string | null;
    panNumber?: string | null;
    services?: string | null;
    address?: string | null;
  }) {
    const {
      companyName,
      organizationSlug,
      mobileNumber,
      alternateMobile,
      website,
      gstNumber,
      panNumber,
      services,
      address,
      ...userData
    } = input;
    return prisma.user.create({
      data: {
        ...userData,
        memberships: {
          create: {
            role: "OWNER",
            organization: {
              create: {
                name: companyName,
                slug: organizationSlug,
                settings: {
                  create: {
                    companyName,
                    phone: mobileNumber,
                    alternatePhone: alternateMobile,
                    website,
                    gstNumber,
                    panNumber,
                    services,
                    address,
                  },
                },
                categories: {
                  create: { name: "General", code: "GENERAL" },
                },
              },
            },
          },
        },
      },
      include: authUserInclude,
    });
  },

  saveOrganizationImages(
    organizationId: number,
    data: { logoUrl?: string; signatureUrl?: string },
  ) {
    return prisma.organizationSettings.upsert({
      where: { organizationId },
      create: { organizationId, ...data },
      update: data,
    });
  },

  createSession(input: {
    userId: number;
    organizationId: number;
    refreshTokenHash: string;
    expiresAt: Date;
  }) {
    return prisma.authSession.create({ data: input });
  },

  findSession(refreshTokenHash: string) {
    return prisma.authSession.findFirst({
      where: {
        refreshTokenHash,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: { user: { include: authUserInclude } },
    });
  },

  rotateSession(id: number, refreshTokenHash: string, expiresAt: Date) {
    return prisma.authSession.update({
      where: { id },
      data: { refreshTokenHash, expiresAt, lastUsedAt: new Date() },
    });
  },

  revokeSession(refreshTokenHash: string) {
    return prisma.authSession.updateMany({
      where: { refreshTokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  },

  async listOrganizationUsers(organizationId: number) {
    const members = await prisma.organizationMember.findMany({
      where: { organizationId, status: "ACTIVE" },
      include: {
        user: true,
        organization: { include: { settings: true } },
      },
      orderBy: { joinedAt: "desc" },
    });
    return members.map(({ user, role, organization }) => ({
      id: user.id,
      name: user.name,
      email: user.email,
      companyName: organization.settings?.companyName ?? organization.name,
      mobileNumber: organization.settings?.phone ?? null,
      alternateMobile: organization.settings?.alternatePhone ?? null,
      logo: organization.settings?.logoUrl ?? null,
      role: legacyRole(role, user.platformRole),
      membershipRole: role,
      createdAt: user.createdAt,
    }));
  },

  async updateProfile(input: {
    userId: number;
    organizationId: number;
    name?: string;
    companyName?: string | null;
    mobileNumber?: string | null;
    alternateMobile?: string | null;
    website?: string | null;
    gstNumber?: string | null;
    panNumber?: string | null;
    services?: string | null;
    address?: string | null;
  }) {
    const { userId, organizationId, name, ...settings } = input;
    return prisma.$transaction(async (tx) => {
      if (name !== undefined) {
        await tx.user.update({ where: { id: userId }, data: { name } });
      }
      await tx.organizationSettings.upsert({
        where: { organizationId },
        create: {
          organizationId,
          companyName: settings.companyName,
          phone: settings.mobileNumber,
          alternatePhone: settings.alternateMobile,
          website: settings.website,
          gstNumber: settings.gstNumber,
          panNumber: settings.panNumber,
          services: settings.services,
          address: settings.address,
        },
        update: {
          ...(settings.companyName !== undefined && { companyName: settings.companyName }),
          ...(settings.mobileNumber !== undefined && { phone: settings.mobileNumber }),
          ...(settings.alternateMobile !== undefined && { alternatePhone: settings.alternateMobile }),
          ...(settings.website !== undefined && { website: settings.website }),
          ...(settings.gstNumber !== undefined && { gstNumber: settings.gstNumber }),
          ...(settings.panNumber !== undefined && { panNumber: settings.panNumber }),
          ...(settings.services !== undefined && { services: settings.services }),
          ...(settings.address !== undefined && { address: settings.address }),
        },
      });
      const user = await tx.user.findUnique({
        where: { id: userId },
        include: authUserInclude,
      });
      return user ? toSafeUser(user, organizationId) : null;
    });
  },
};
