import type { ParamsDictionary } from "express-serve-static-core";
import type { QuotationBody } from "../types/api.js";
import { asyncHandler } from "../utils/asynchandler.js";
import { ApiResponse } from "../utils/apiresponse.js";
import { getAuthUser } from "../utils/auth.js";
import { quotationService } from "../services/quotation.service.js";

type QuotationParams = { quotationId: string };

const createQuotation = asyncHandler<ParamsDictionary, QuotationBody>(
  async (req, res) => {
    const user = getAuthUser(req);
    await quotationService.create(user.id, user.organizationId, req.body);
    return res.status(201).json(new ApiResponse(201, [], "Quotation created"));
  },
);

const getAllQuotation = asyncHandler(async (req, res) => {
  const quotations = await quotationService.list(getAuthUser(req).organizationId);
  return res
    .status(200)
    .json(new ApiResponse(200, quotations, "Quotation fetched"));
});

const getQuotationById = asyncHandler<QuotationParams>(async (req, res) => {
  const quotation = await quotationService.get(
    Number(req.params.quotationId),
    getAuthUser(req).organizationId,
  );
  return res
    .status(200)
    .json(new ApiResponse(200, quotation, "Quotation fetched"));
});

const updateQuotation = asyncHandler<QuotationParams, QuotationBody>(
  async (req, res) => {
    const user = getAuthUser(req);
    await quotationService.update(
      Number(req.params.quotationId),
      user.organizationId,
      user.id,
      req.body,
    );
    return res.status(200).json(new ApiResponse(200, [], "Quotation updated"));
  },
);

const deleteQuotation = asyncHandler<QuotationParams>(async (req, res) => {
  await quotationService.delete(
    Number(req.params.quotationId),
    getAuthUser(req).organizationId,
  );
  return res.status(200).json(new ApiResponse(200, null, "Quotation deleted"));
});

export {
  createQuotation,
  getAllQuotation,
  getQuotationById,
  updateQuotation,
  deleteQuotation,
};
