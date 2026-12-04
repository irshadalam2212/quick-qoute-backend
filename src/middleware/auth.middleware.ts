import { asyncHandler } from "../utils/asynchandler.js";
import { ApiError } from "../utils/apierror.js";
import { isTokenError, verifyAccessToken } from "../utils/jwt.js";
import { authRepository } from "../repositories/auth.repository.js";
import { getAuthUser } from "../utils/auth.js";
import { env } from "../config/env.js";
import type { SafeUser } from "../types/user.js";
import { can, isPlatformAdmin, type Permission } from "../utils/permissions.js";

export const isOrgAdmin = (user: SafeUser): boolean => can(user, "members:manage");

/** Rejects the request unless the signed-in member's role grants `permission`. */
export const requirePermission = (permission: Permission) =>
  asyncHandler(async (req, _res, next) => {
    if (!can(getAuthUser(req), permission)) {
      throw new ApiError(403, "You do not have permission to perform this action.");
    }
    next();
  });

/**
 * Platform routes (managing workspaces and accounts) are for platform admins only. This is
 * a different thing from a workspace admin, who manages one business.
 */
export const requirePlatformAdmin = asyncHandler(async (req, _res, next) => {
  if (!isPlatformAdmin(getAuthUser(req))) {
    throw new ApiError(403, "This area is for platform administrators.");
  }
  next();
});

/**
 * Access tokens are accepted from the Authorization header only. A cookie-based access
 * token would be sent automatically by browsers, which opens the API to CSRF.
 */
const readToken = (req: { header(name: string): string | undefined }): string | undefined => {
  const match = /^Bearer\s+(.+)$/i.exec(req.header("Authorization")?.trim() ?? "");
  return match?.[1] || undefined;
};

/**
 * Cookie-authenticated routes (refresh, logout) must come from one of our own origins, so
 * another website cannot make a visitor's browser rotate or revoke their session.
 */
export const requireTrustedOrigin = asyncHandler(async (req, _res, next) => {
  const origin = req.header("Origin");
  if (origin && !env.CORS_ORIGINS.includes(origin)) {
    throw new ApiError(403, "Request origin is not allowed.");
  }
  next();
});

export const verifyJWT = asyncHandler(async (req, _res, next) => {
  const token = readToken(req);

  if (!token) {
    throw new ApiError(401, "Unauthorized request");
  }

  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch (error) {
    if (isTokenError(error)) throw new ApiError(401, "Invalid access token");
    throw error;
  }

  // Database failures propagate as 500s instead of masquerading as a bad token,
  // which would make clients log users out during an outage.
  const user = await authRepository.findAccessUser(
    decoded.id,
    decoded.organizationId,
  );

  if (!user) {
    throw new ApiError(401, "Invalid access token");
  }

  req.user = user;
  next();
});
