import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import { Prisma, type MembershipRole, type MembershipStatus } from "@prisma/client";
import type { SafeUser } from "../types/user.js";
import { ApiError } from "../utils/apierror.js";
import { recordAudit } from "../utils/audit.js";
import { ASSIGNABLE_ROLES } from "../utils/permissions.js";
import { memberRepository } from "../repositories/member.repository.js";
import { authService } from "./auth.service.js";

const INVITE_DAYS = 7;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Only owners (and platform support) may grant or change the admin role. */
const canTouchAdmins = (actor: SafeUser) =>
  actor.membershipRole === "OWNER" || actor.platformRole === "SUPPORT_ADMIN";

const isGuestEmail = (email: string) =>
  email === "guest@quickquote.local" || email.endsWith("@guest.quickquote.local");

export const memberService = {
  list(organizationId: number) {
    return memberRepository.list(organizationId);
  },

  async update(
    actor: SafeUser,
    userId: number,
    changes: { role?: MembershipRole; status?: MembershipStatus },
    ip?: string,
  ) {
    if (userId === actor.id) throw new ApiError(400, "You cannot change your own membership.");
    const target = await memberRepository.find(actor.organizationId, userId);
    if (!target) throw new ApiError(404, "Member not found.");
    if (target.role === "OWNER") throw new ApiError(403, "The workspace owner cannot be changed.");
    if (
      (target.role === "ADMIN" || changes.role === "ADMIN") &&
      !canTouchAdmins(actor)
    )
      throw new ApiError(403, "Only the workspace owner can manage admins.");

    const updated = await memberRepository.update(actor.organizationId, userId, changes);
    await recordAudit({
      organizationId: actor.organizationId,
      actorUserId: actor.id,
      action: changes.status && changes.status !== target.status ? `member.${changes.status.toLowerCase()}` : "member.role_changed",
      entityType: "OrganizationMember",
      entityId: userId,
      metadata: { from: { role: target.role, status: target.status }, to: changes },
      ipAddress: ip,
    });
    return { userId, role: updated.role, status: updated.status };
  },

  listInvitations(organizationId: number) {
    return memberRepository.listPendingInvitations(organizationId);
  },

  async invite(actor: SafeUser, email: string, role: MembershipRole, ip?: string) {
    const normalized = email.toLowerCase().trim();
    if (!ASSIGNABLE_ROLES.includes(role as (typeof ASSIGNABLE_ROLES)[number]))
      throw new ApiError(400, "That role cannot be assigned by invitation.");
    if (role === "ADMIN" && !canTouchAdmins(actor))
      throw new ApiError(403, "Only the workspace owner can invite admins.");
    if (isGuestEmail(normalized)) throw new ApiError(409, "This email address is reserved.");
    // A session is bound to one workspace, so an existing account cannot be added to a second.
    if (await memberRepository.findUserByEmail(normalized))
      throw new ApiError(409, "This email already has an account and cannot be invited.");

    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60 * 1000);
    const invitation = await memberRepository.createInvitation({
      organizationId: actor.organizationId,
      email: normalized,
      role,
      tokenHash: hashToken(token),
      invitedByUserId: actor.id,
      expiresAt,
    });
    await recordAudit({
      organizationId: actor.organizationId,
      actorUserId: actor.id,
      action: "member.invited",
      entityType: "OrganizationInvitation",
      entityId: invitation.id,
      metadata: { email: normalized, role },
      ipAddress: ip,
    });
    // The raw token is only ever returned here; only its hash is stored.
    return { id: invitation.id, email: normalized, role, expiresAt, token };
  },

  async revokeInvitation(actor: SafeUser, id: number, ip?: string) {
    if (!(await memberRepository.revokeInvitation(actor.organizationId, id)))
      throw new ApiError(404, "Invitation not found.");
    await recordAudit({
      organizationId: actor.organizationId,
      actorUserId: actor.id,
      action: "member.invitation_revoked",
      entityType: "OrganizationInvitation",
      entityId: id,
      ipAddress: ip,
    });
  },

  async previewInvitation(token: string) {
    const invitation = await this.findUsable(token);
    return {
      email: invitation.email,
      role: invitation.role,
      organizationName: invitation.organization.name,
      expiresAt: invitation.expiresAt,
    };
  },

  async findUsable(token: string) {
    const invitation = await memberRepository.findInvitationByHash(hashToken(token));
    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.revokedAt ||
      invitation.expiresAt <= new Date() ||
      invitation.organization.status !== "ACTIVE"
    )
      throw new ApiError(404, "This invitation is invalid or has expired.");
    return invitation;
  },

  async acceptInvitation(token: string, name: string, password: string, ip?: string) {
    const invitation = await this.findUsable(token);
    let user;
    try {
      user = await memberRepository.acceptInvitation({
        invitationId: invitation.id,
        organizationId: invitation.organizationId,
        role: invitation.role,
        name: name.trim(),
        email: invitation.email,
        passwordHash: await bcrypt.hash(password, 10),
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
        throw new ApiError(409, "An account with this email already exists.");
      throw error;
    }
    if (!user) throw new ApiError(404, "This invitation is invalid or has expired.");
    await recordAudit({
      organizationId: invitation.organizationId,
      actorUserId: user.id,
      action: "member.joined",
      entityType: "OrganizationMember",
      entityId: user.id,
      metadata: { role: invitation.role },
      ipAddress: ip,
    });
    return authService.generateTokens(user, invitation.organizationId);
  },
};
