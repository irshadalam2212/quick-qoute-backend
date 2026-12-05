import { randomUUID } from "node:crypto";
import jwt, { type SignOptions } from "jsonwebtoken";
import type { User } from "@prisma/client";
import { env } from "../config/env.js";

export interface AccessTokenPayload {
  id: number;
  email: string;
  name: string;
  organizationId: number;
}

export interface RefreshTokenPayload {
  id: number;
  organizationId: number;
  /** The session this token belongs to; absent on tokens issued before reuse detection existed. */
  sid?: number;
  /** Unix seconds; always present because refresh tokens are always signed with an expiry. */
  exp: number;
}

type TokenType = "access" | "refresh";

const ALGORITHM = "HS256";

// Expiry comes from env as a plain string (e.g. "1d"); jsonwebtoken types it as a ms-style literal.
const signOptions = (expiresIn: string, jwtid?: string): SignOptions => ({
  algorithm: ALGORITHM,
  expiresIn: expiresIn as NonNullable<SignOptions["expiresIn"]>,
  ...(jwtid && { jwtid }),
});

export const generateAccessToken = (
  user: Pick<User, "id" | "email" | "name">,
  organizationId: number,
): string => {
  const payload: AccessTokenPayload & { typ: TokenType } = {
    id: user.id,
    email: user.email,
    name: user.name,
    organizationId,
    typ: "access",
  };

  return jwt.sign(
    payload,
    env.ACCESS_TOKEN_SECRET,
    signOptions(env.ACCESS_TOKEN_EXPIRY),
  );
};

export const generateRefreshToken = (
  userId: number,
  organizationId: number,
  sessionId?: number,
): string => {
  const payload = {
    id: userId,
    organizationId,
    ...(sessionId !== undefined && { sid: sessionId }),
    typ: "refresh" as TokenType,
  };

  // A random jti keeps tokens unique even when issued within the same second,
  // which the unique refreshTokenHash column relies on.
  return jwt.sign(
    payload,
    env.REFRESH_TOKEN_SECRET,
    signOptions(env.REFRESH_TOKEN_EXPIRY, randomUUID()),
  );
};

const verifyTyped = <T extends { typ?: unknown }>(
  token: string,
  secret: string,
  type: TokenType,
): T => {
  const decoded = jwt.verify(token, secret, { algorithms: [ALGORITHM] });
  if (
    typeof decoded !== "object" ||
    decoded === null ||
    (decoded as { typ?: unknown }).typ !== type
  ) {
    throw new jwt.JsonWebTokenError("Wrong token type");
  }
  return decoded as T;
};

export const verifyAccessToken = (token: string): AccessTokenPayload =>
  verifyTyped<AccessTokenPayload & { typ: unknown }>(
    token,
    env.ACCESS_TOKEN_SECRET,
    "access",
  );

export const verifyRefreshToken = (token: string): RefreshTokenPayload =>
  verifyTyped<RefreshTokenPayload & { typ: unknown }>(
    token,
    env.REFRESH_TOKEN_SECRET,
    "refresh",
  );

export const isTokenError = (error: unknown): boolean =>
  error instanceof jwt.JsonWebTokenError ||
  error instanceof jwt.TokenExpiredError ||
  error instanceof jwt.NotBeforeError;
