import type { ErrorRequestHandler, RequestHandler } from "express";
import multer from "multer";
import { Prisma } from "@prisma/client";
import { env } from "../config/env.js";
import { ApiError } from "../utils/apierror.js";

/** Maps Prisma's known request error codes to client-facing API errors. */
const fromPrismaError = (
  error: Prisma.PrismaClientKnownRequestError,
): ApiError | null => {
  switch (error.code) {
    case "P2000":
      return new ApiError(400, "A value is too long for its field.");
    case "P2002":
      return new ApiError(409, "A record with this value already exists.");
    case "P2003":
      return new ApiError(
        409,
        "A related record does not exist, or this record is still in use by other records.",
      );
    case "P2020":
      return new ApiError(400, "A numeric value is out of the allowed range.");
    case "P2025":
      return new ApiError(404, "Record not found.");
    case "P2034":
      return new ApiError(409, "The request conflicted with another update. Please retry.");
    default:
      return null;
  }
};

// Connection-level Prisma errors: the database is down, restarting or out of connections.
const DB_UNAVAILABLE_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);

const toApiError = (error: unknown): ApiError => {
  if (error instanceof ApiError) return error;

  if (
    error instanceof Prisma.PrismaClientInitializationError ||
    (error instanceof Prisma.PrismaClientKnownRequestError && DB_UNAVAILABLE_CODES.has(error.code))
  ) {
    return new ApiError(503, "The service is temporarily unavailable. Please try again shortly.");
  }

  if (error instanceof multer.MulterError) {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    const message = status === 413 ? "Uploaded file is too large." : error.message;
    return new ApiError(status, message);
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return fromPrismaError(error) ?? new ApiError(500);
  }

  if (error instanceof Prisma.PrismaClientValidationError) {
    return new ApiError(400, "Received data is not valid.");
  }

  // Only errors that opt in to being shown to clients (http-errors from body-parser
  // etc. set `expose`) keep their status; upstream SDK errors must not leak through.
  const candidate = error as {
    status?: unknown;
    statusCode?: unknown;
    message?: unknown;
    expose?: unknown;
  } | null;
  const status = candidate?.status ?? candidate?.statusCode;
  if (
    candidate?.expose === true &&
    typeof status === "number" &&
    status >= 400 &&
    status < 500
  ) {
    const message = typeof candidate?.message === "string"
      ? candidate.message
      : "The request could not be processed.";
    return new ApiError(status, message);
  }

  const message = env.IS_PRODUCTION
    ? "Internal server error. Please try again later."
    : error instanceof Error && error.message
      ? error.message
      : "An unexpected error occurred.";
  return new ApiError(500, message);
};
export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
};

export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  const apiError = toApiError(error);

  if (apiError.code >= 500) {
    console.error(`${req.method} ${req.originalUrl} failed:`, error);
  }

  res.status(apiError.code).json({
    code: apiError.code,
    data: apiError.data,
    message: apiError.message,
    success: false,
    errors: apiError.errors,
    ...(!env.IS_PRODUCTION &&
      error instanceof Error && { stack: error.stack }),
  });
};
