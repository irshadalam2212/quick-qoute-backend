import { Router } from "express";
import { requirePermission, verifyJWT } from "../middleware/auth.middleware.js";
import {
  createPayment,
  deletePayment,
  listPayments,
  updatePayment,
} from "../controllers/payment.controller.js";
import { validate } from "../middleware/validator.middleware.js";
import { idParam, paymentValidator } from "../validators/index.js";

const router = Router();

router.use(verifyJWT);
router.route("/")
  .get(listPayments)
  .post(requirePermission("payment:write"), paymentValidator(), validate, createPayment);
router.route("/:paymentId")
  .put(requirePermission("payment:write"), idParam("paymentId"), paymentValidator(), validate, updatePayment)
  .delete(requirePermission("payment:write"), idParam("paymentId"), validate, deletePayment);

export default router;
