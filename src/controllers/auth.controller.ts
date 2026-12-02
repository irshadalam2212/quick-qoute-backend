import jwt from "jsonwebtoken";
import type { CookieOptions, Response } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import { env } from "../config/env.js";
import type { UploadedFields } from "../middleware/multer.middleware.js";
import type {
  LoginBody,
  RefreshTokenBody,
  RegisterUserBody,
} from "../types/api.js";
import { ApiError } from "../utils/apierror.js";
import { ApiResponse } from "../utils/apiresponse.js";
import { asyncHandler } from "../utils/asynchandler.js";
import { getAuthUser } from "../utils/auth.js";
import { authService } from "../services/auth.service.js";

const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.IS_PRODUCTION,
  sameSite: "lax",
  path: "/",
};

/** Cookie that expires together with the JWT it carries. */
const tokenCookie = (token: string): CookieOptions => {
  const exp = (jwt.decode(token) as { exp?: number } | null)?.exp;
  return exp ? { ...cookieOptions, expires: new Date(exp * 1000) } : cookieOptions;
};

const setSessionCookies = (
  res: Response,
  session: { accessToken: string; refreshToken: string },
): Response =>
  res
    .cookie("accessToken", session.accessToken, tokenCookie(session.accessToken))
    .cookie("refreshToken", session.refreshToken, tokenCookie(session.refreshToken));

const registerUser = asyncHandler<ParamsDictionary, RegisterUserBody>(
  async (req, res) => {
    const user = await authService.register(
      req.body,
      req.files as UploadedFields | undefined,
    );
    const message = user.warnings.length
      ? "User registered, but some images could not be saved"
      : "User registered";
    return res.status(201).json(new ApiResponse(201, {}, message));
  },
);

const login = asyncHandler<ParamsDictionary, LoginBody>(async (req, res) => {
  const session = await authService.login(req.body.email, req.body.password);
  return setSessionCookies(res.status(200), session).json(
    new ApiResponse(200, session, "User logged in"),
  );
});

const guestLogin = asyncHandler(async (_req, res) => {
  const session = await authService.startGuestSession();
  return setSessionCookies(res.status(200), session).json(
    new ApiResponse(200, session, "Guest session started"),
  );
});

const logout = asyncHandler<ParamsDictionary, RefreshTokenBody>(async (req, res) => {
  await authService.logout(
    getAuthUser(req).id,
    req.cookies?.refreshToken || req.body?.refreshToken,
  );
  return res
    .status(200)
    .clearCookie("accessToken", cookieOptions)
    .clearCookie("refreshToken", cookieOptions)
    .json(new ApiResponse(200, {}, "User logged out"));
});

const refreshAccessToken = asyncHandler<ParamsDictionary, RefreshTokenBody>(
  async (req, res) => {
    const token: string | undefined =
      req.cookies?.refreshToken || req.body?.refreshToken;
    if (typeof token !== "string" || !token) throw new ApiError(401, "Unauthorized access");
    const session = await authService.refreshSession(token);
    return setSessionCookies(res.status(200), session).json(
      new ApiResponse(200, session, "Access token refreshed"),
    );
  },
);

export {
  registerUser,
  login,
  guestLogin,
  logout,
  refreshAccessToken,
};
