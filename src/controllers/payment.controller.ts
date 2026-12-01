import type { ParamsDictionary } from "express-serve-static-core";
import type { PaymentBody } from "../types/api.js";
import { asyncHandler } from "../utils/asynchandler.js";
import { ApiResponse } from "../utils/apiresponse.js";
import { getAuthUser } from "../utils/auth.js";
import { paymentService } from "../services/payment.service.js";

type PaymentParams = { paymentId: string };

const listPayments = asyncHandler(async (req, res) => {
  const payments = await paymentService.list(getAuthUser(req).organizationId);
  return res
    .status(200)
    .json(new ApiResponse(200, payments, "Payments fetched."));
});

const createPayment = asyncHandler<ParamsDictionary, PaymentBody>(
  async (req, res) => {
    const user = getAuthUser(req);
    const payment = await paymentService.create(user.id, user.organizationId, req.body);
    return res.status(201).json(new ApiResponse(201, payment, "Payment recorded."));
  },
);

const updatePayment = asyncHandler<PaymentParams, PaymentBody>(
  async (req, res) => {
    const user = getAuthUser(req);
    const payment = await paymentService.update(
      Number(req.params.paymentId),
      user.id,
      user.organizationId,
      req.body,
    );
    return res.status(200).json(new ApiResponse(200, payment, "Payment updated."));
  },
);

const deletePayment = asyncHandler<PaymentParams>(async (req, res) => {
  const user = getAuthUser(req);
  await paymentService.delete(
    Number(req.params.paymentId),
    user.id,
    user.organizationId,
  );
  return res.status(200).json(new ApiResponse(200, null, "Payment deleted."));
});

export { listPayments, createPayment, updatePayment, deletePayment };
