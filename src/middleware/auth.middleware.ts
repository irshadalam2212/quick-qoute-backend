import { asyncHandler } from "../utils/asynchandler.js";
import { ApiError } from "../utils/apierror.js";
import { isTokenError, verifyAccessToken } from "../utils/jwt.js";
import { authRepository } from "../repositories/auth.repository.js";
import { getAuthUser } from "../utils/auth.js";
import type { SafeUser } from "../types/user.js";
import { can, type Permission } from "../utils/permissions.js";

export const isOrgAdmin = (user: SafeUser): boolean => can(user, "members:manage");

/** Rejects the request unless the signed-in member's role grants `permission`. */
export const requirePermission = (permission: Permission) =>
  asyncHandler(async (req, _res, next) => {
    if (!can(getAuthUser(req), permission)) {
      throw new ApiError(403, "You do not have permission to perform this action.");
    }
    next();
  });

/** Authorization header wins over the cookie so a stale cookie cannot break a valid bearer token. */
const readToken = (req: {
  header(name: string): string | undefined;
  cookies?: Record<string, string | undefined>;
}): string | undefined => {
  const match = /^Bearer\s+(.+)$/i.exec(req.header("Authorization")?.trim() ?? "");
  return match?.[1] || req.cookies?.accessToken || undefined;
};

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
