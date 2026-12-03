import jwt from "jsonwebtoken";
import type { CookieOptions, Request, Response } from "express";
import { env } from "../config/env.js";

export const REFRESH_COOKIE = "refreshToken";

// Scoped to the auth routes so the refresh token is never sent with ordinary API calls.
const baseOptions: CookieOptions = {
  httpOnly: true,
  // SameSite=None is only honoured by browsers together with Secure.
  secure: env.COOKIE_SAMESITE === "none" ? true : env.IS_PRODUCTION,
  sameSite: env.COOKIE_SAMESITE,
  path: "/api/v1/auth",
};

/** Cookies written by earlier versions lived on "/" and included the access token. */
const clearLegacyCookies = (res: Response) => {
  res.clearCookie("accessToken", { path: "/" });
  res.clearCookie(REFRESH_COOKIE, { path: "/" });
};

/** Stores the refresh token in an HttpOnly cookie that expires together with the token. */
export const setRefreshCookie = (res: Response, refreshToken: string): Response => {
  const exp = (jwt.decode(refreshToken) as { exp?: number } | null)?.exp;
  clearLegacyCookies(res);
  return res.cookie(REFRESH_COOKIE, refreshToken, {
    ...baseOptions,
    ...(exp && { expires: new Date(exp * 1000) }),
  });
};

export const clearRefreshCookie = (res: Response): Response => {
  clearLegacyCookies(res);
  return res.clearCookie(REFRESH_COOKIE, baseOptions);
};

export const readRefreshCookie = (req: Request): string | undefined => {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
  return typeof value === "string" && value ? value : undefined;
};
