import { Router } from "express";
import { verifyJWT } from "../middleware/auth.middleware.js";
import {
  createQuotation,
  getAllQuotation,
  getQuotationById,
  updateQuotation,
  deleteQuotation,
} from "../controllers/quotation.controller.js";
import { validate } from "../middleware/validator.middleware.js";
import { idParam, quotationValidator } from "../validators/index.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .post(quotationValidator(), validate, createQuotation)
  .get(getAllQuotation);
router.route("/:quotationId")
  .get(idParam("quotationId"), validate, getQuotationById)
  .put(idParam("quotationId"), quotationValidator(), validate, updateQuotation)
  .delete(idParam("quotationId"), validate, deleteQuotation);

export default router;
