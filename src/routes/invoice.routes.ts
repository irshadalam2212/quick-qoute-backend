import { Router } from "express";
import { requirePermission, verifyJWT } from "../middleware/auth.middleware.js";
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
  .post(requirePermission("invoice:write"), invoiceBodyAlias, invoiceValidator(), validate, createInvoice)
  .get(getAllInvoices);
router.route("/:invoiceId")
  .get(idParam("invoiceId"), validate, getInvoiceById)
  .put(requirePermission("invoice:write"), idParam("invoiceId"), invoiceBodyAlias, invoiceValidator(), validate, updateInvoice)
  .delete(requirePermission("invoice:write"), idParam("invoiceId"), validate, deleteInvoice);

export default router;
