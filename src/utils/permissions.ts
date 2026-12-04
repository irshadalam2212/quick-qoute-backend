import type { MembershipRole } from "@prisma/client";
import type { SafeUser } from "../types/user.js";

export type Permission =
  | "quotation:write"
  | "invoice:write"
  | "payment:write"
  | "catalog:write"
  | "customer:write"
  | "workspace:settings"
  | "members:manage"
  | "ai:use";

const ALL: Permission[] = [
  "quotation:write",
  "invoice:write",
  "payment:write",
  "catalog:write",
  "customer:write",
  "workspace:settings",
  "members:manage",
  "ai:use",
];

/**
 * Role -> permission matrix. Reading workspace data is open to every member;
 * only writes are gated. Keep the frontend's `permissions.ts` in sync.
 */
export const ROLE_PERMISSIONS: Record<MembershipRole, readonly Permission[]> = {
  OWNER: ALL,
  ADMIN: ALL,
  ESTIMATOR: ["quotation:write", "customer:write", "ai:use"],
  ACCOUNTANT: ["invoice:write", "payment:write", "customer:write", "ai:use"],
  VIEWER: [],
};

/**
 * Workspace permissions come only from the member's role in that workspace. A platform
 * admin gets no extra rights inside customer workspaces; their powers are the separate
 * /platform routes, which deliberately never expose business content.
 */
export const can = (
  user: Pick<SafeUser, "membershipRole">,
  permission: Permission,
): boolean => ROLE_PERMISSIONS[user.membershipRole].includes(permission);

export const isPlatformAdmin = (user: Pick<SafeUser, "platformRole">): boolean =>
  user.platformRole === "SUPPORT_ADMIN";

/** Roles an invitation or role change may assign (ownership transfer is out of scope). */
export const ASSIGNABLE_ROLES = ["ADMIN", "ESTIMATOR", "ACCOUNTANT", "VIEWER"] as const;
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];
