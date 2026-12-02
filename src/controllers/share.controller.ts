import type { ParamsDictionary } from "express-serve-static-core";
import type { QuotationStatus } from "@prisma/client";
import { ApiResponse } from "../utils/apiresponse.js";
import { asyncHandler } from "../utils/asynchandler.js";
import { getAuthUser } from "../utils/auth.js";
import { shareService } from "../services/share.service.js";
import { quotationService } from "../services/quotation.service.js";

type QuotationParams = { quotationId: string };

export const createShare = asyncHandler<QuotationParams>(async (req, res) => {
  const share = await shareService.create(getAuthUser(req), Number(req.params.quotationId));
  return res.status(201).json(new ApiResponse(201, share, "Share link created"));
});

export const listShares = asyncHandler<QuotationParams>(async (req, res) => {
  const shares = await shareService.list(getAuthUser(req).organizationId, Number(req.params.quotationId));
  return res.status(200).json(new ApiResponse(200, shares, "Share links fetched"));
});

export const revokeShare = asyncHandler<{ quotationId: string; shareId: string }>(async (req, res) => {
  await shareService.revoke(
    getAuthUser(req).organizationId,
    Number(req.params.quotationId),
    Number(req.params.shareId),
  );
  return res.status(200).json(new ApiResponse(200, null, "Share link revoked"));
});

export const changeStatus = asyncHandler<QuotationParams, { status: QuotationStatus; note?: string }>(
  async (req, res) => {
    const user = getAuthUser(req);
    const quotation = await quotationService.changeStatus(
      Number(req.params.quotationId),
      user.organizationId,
      user.id,
      req.body.status,
      req.body.note,
    );
    return res.status(200).json(new ApiResponse(200, quotation, "Status updated"));
  },
);

export const getHistory = asyncHandler<QuotationParams>(async (req, res) => {
  const history = await quotationService.history(Number(req.params.quotationId), getAuthUser(req).organizationId);
  return res.status(200).json(new ApiResponse(200, history, "History fetched"));
});

export const getRevision = asyncHandler<{ quotationId: string; revision: string }>(async (req, res) => {
  const revision = await quotationService.revision(
    Number(req.params.quotationId),
    getAuthUser(req).organizationId,
    Number(req.params.revision),
  );
  return res.status(200).json(new ApiResponse(200, revision, "Revision fetched"));
});

// ---- public (customer) endpoints: no login, secured by the secret link token ----

export const publicQuotation = asyncHandler<{ token: string }>(async (req, res) => {
  const view = await shareService.publicView(req.params.token);
  // Never cache a page that is addressed by a bearer secret.
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json(new ApiResponse(200, view, "Quotation fetched"));
});

export const publicRespond = asyncHandler<
  { token: string },
  { response: "ACCEPTED" | "REJECTED"; name: string; note?: string }
>(async (req, res) => {
  const result = await shareService.publicRespond(
    req.params.token,
    req.body.response,
    req.body.name,
    req.body.note,
    req.ip,
  );
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json(new ApiResponse(200, result, "Response recorded"));
});

export type { ParamsDictionary };
