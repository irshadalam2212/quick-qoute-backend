import { Router } from "express";
import { verifyJWT } from "../middleware/auth.middleware.js";
import {
  createInvoice,
  deleteInvoice,
  getAllInvoices,
  getInvoiceById,
  updateInvoice,
} from "../controllers/invoice.controller.js";
import { validate } from "../middleware/validator.middleware.js";
import {
  idParam,
  invoiceBodyAlias,
  invoiceValidator,
} from "../validators/index.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .post(invoiceBodyAlias, invoiceValidator(), validate, createInvoice)
  .get(getAllInvoices);
router.route("/:invoiceId")
  .get(idParam("invoiceId"), validate, getInvoiceById)
  .put(idParam("invoiceId"), invoiceBodyAlias, invoiceValidator(), validate, updateInvoice)
  .delete(idParam("invoiceId"), validate, deleteInvoice);

export default router;
