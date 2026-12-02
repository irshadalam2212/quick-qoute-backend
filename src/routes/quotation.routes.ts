import { Router } from "express";
import { requirePermission, verifyJWT } from "../middleware/auth.middleware.js";
import {
  createQuotation,
  getAllQuotation,
  getQuotationById,
  updateQuotation,
  deleteQuotation,
} from "../controllers/quotation.controller.js";
import { validate } from "../middleware/validator.middleware.js";
import {
  createShare,
  changeStatus,
  getHistory,
  getRevision,
  listShares,
  revokeShare,
} from "../controllers/share.controller.js";
import { idParam, quotationValidator, statusChangeValidator } from "../validators/index.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .post(requirePermission("quotation:write"), quotationValidator(), validate, createQuotation)
  .get(getAllQuotation);
router.route("/:quotationId")
  .get(idParam("quotationId"), validate, getQuotationById)
  .put(requirePermission("quotation:write"), idParam("quotationId"), quotationValidator(), validate, updateQuotation)
  .delete(requirePermission("quotation:write"), idParam("quotationId"), validate, deleteQuotation);

router.route("/:quotationId/status")
  .post(requirePermission("quotation:write"), idParam("quotationId"), statusChangeValidator(), validate, changeStatus);
router.route("/:quotationId/history").get(idParam("quotationId"), validate, getHistory);
router.route("/:quotationId/revisions/:revision")
  .get(idParam("quotationId"), idParam("revision"), validate, getRevision);
router.route("/:quotationId/shares")
  .get(idParam("quotationId"), validate, listShares)
  .post(requirePermission("quotation:write"), idParam("quotationId"), validate, createShare);
router.route("/:quotationId/shares/:shareId")
  .delete(requirePermission("quotation:write"), idParam("quotationId"), idParam("shareId"), validate, revokeShare);

export default router;
