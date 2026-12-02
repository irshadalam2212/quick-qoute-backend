import { Router } from "express";
import { verifyJWT } from "../middleware/auth.middleware.js";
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
  .post(paymentValidator(), validate, createPayment);
router.route("/:paymentId")
  .put(idParam("paymentId"), paymentValidator(), validate, updatePayment)
  .delete(idParam("paymentId"), validate, deletePayment);

export default router;
