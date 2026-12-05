import type { Response } from "express";
import type { ParamsDictionary } from "express-serve-static-core";
import type { UploadedFields } from "../middleware/multer.middleware.js";
import type { LoginBody, RegisterUserBody } from "../types/api.js";
import { ApiError } from "../utils/apierror.js";
import { ApiResponse } from "../utils/apiresponse.js";
import { asyncHandler } from "../utils/asynchandler.js";
import { getAuthUser } from "../utils/auth.js";
import {
  clearRefreshCookie,
  readRefreshCookie,
  setRefreshCookie,
} from "../utils/session-cookie.js";
import { authService } from "../services/auth.service.js";

/**
 * Sends the new session: the refresh token goes only into an HttpOnly cookie (script code
 * can never read it), and the response body carries just the short-lived access token.
 */
export const sendSession = (
  res: Response,
  status: number,
  session: { accessToken: string; refreshToken: string },
  message: string,
) => {
  res.setHeader("Cache-Control", "no-store");
  return setRefreshCookie(res.status(status), session.refreshToken).json(
    new ApiResponse(status, { accessToken: session.accessToken }, message),
  );
};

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
  return sendSession(res, 200, session, "User logged in");
});

const guestLogin = asyncHandler(async (_req, res) => {
  const session = await authService.startGuestSession();
  return sendSession(res, 200, session, "Guest session started");
});

const logout = asyncHandler(async (req, res) => {
  await authService.logout(getAuthUser(req).id, readRefreshCookie(req));
  res.setHeader("Cache-Control", "no-store");
  return clearRefreshCookie(res.status(200)).json(new ApiResponse(200, {}, "User logged out"));
});

const refreshAccessToken = asyncHandler(async (req, res) => {
  const token = readRefreshCookie(req);
  if (!token) throw new ApiError(401, "Unauthorized access");
  try {
    const session = await authService.refreshSession(token, req.ip);
    return sendSession(res, 200, session, "Access token refreshed");
  } catch (error) {
    // A rejected token is useless; drop it so the browser stops presenting it.
    if (error instanceof ApiError && error.code === 401) clearRefreshCookie(res);
    throw error;
  }
});

export {
  registerUser,
  login,
  guestLogin,
  logout,
  refreshAccessToken,
};
