import type { OrganizationStatus, UserStatus } from "@prisma/client";
import { ApiResponse } from "../utils/apiresponse.js";
import { asyncHandler } from "../utils/asynchandler.js";
import { getAuthUser } from "../utils/auth.js";
import { platformService } from "../services/platform.service.js";

const text = (value: unknown) => (typeof value === "string" ? value : undefined);
const positiveInt = (value: unknown, fallback: number, max: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, max) : fallback;
};

export const getStats = asyncHandler(async (_req, res) => {
  return res.status(200).json(new ApiResponse(200, await platformService.stats(), "Platform stats"));
});

export const listOrganizations = asyncHandler(async (req, res) => {
  const status = text(req.query.status);
  const result = await platformService.listOrganizations({
    q: text(req.query.q)?.trim() || undefined,
    status: status === "ACTIVE" || status === "SUSPENDED" || status === "CLOSED" ? status : undefined,
    includeGuests: req.query.includeGuests === "true",
    page: positiveInt(req.query.page, 1, 100_000),
    limit: positiveInt(req.query.limit, 25, 100),
  });
  return res.status(200).json(new ApiResponse(200, result, "Workspaces fetched"));
});

export const getOrganization = asyncHandler<{ organizationId: string }>(async (req, res) => {
  const organization = await platformService.getOrganization(Number(req.params.organizationId));
  return res.status(200).json(new ApiResponse(200, organization, "Workspace fetched"));
});

export const suspendOrganization = asyncHandler<{ organizationId: string }, { reason: string }>(
  async (req, res) => {
    const organization = await platformService.setOrganizationStatus(
      getAuthUser(req),
      Number(req.params.organizationId),
      "SUSPENDED" satisfies OrganizationStatus,
      req.body.reason,
      req.ip,
    );
    return res.status(200).json(new ApiResponse(200, organization, "Workspace suspended"));
  },
);

export const reactivateOrganization = asyncHandler<{ organizationId: string }, { reason: string }>(
  async (req, res) => {
    const organization = await platformService.setOrganizationStatus(
      getAuthUser(req),
      Number(req.params.organizationId),
      "ACTIVE" satisfies OrganizationStatus,
      req.body.reason,
      req.ip,
    );
    return res.status(200).json(new ApiResponse(200, organization, "Workspace reactivated"));
  },
);

export const setUserStatus = asyncHandler<{ userId: string }, { status: UserStatus; reason: string }>(
  async (req, res) => {
    const result = await platformService.setUserStatus(
      getAuthUser(req),
      Number(req.params.userId),
      req.body.status,
      req.body.reason,
      req.ip,
    );
    return res.status(200).json(new ApiResponse(200, result, "Account updated"));
  },
);

export const listPlatformAudit = asyncHandler(async (req, res) => {
  const result = await platformService.listPlatformAudit(
    positiveInt(req.query.page, 1, 100_000),
    positiveInt(req.query.limit, 25, 100),
  );
  return res.status(200).json(new ApiResponse(200, result, "Platform activity fetched"));
});
