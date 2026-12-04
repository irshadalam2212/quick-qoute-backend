import { Router } from "express";
import { requirePlatformAdmin, verifyJWT } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validator.middleware.js";
import {
  getOrganization,
  getStats,
  listOrganizations,
  listPlatformAudit,
  reactivateOrganization,
  setUserStatus,
  suspendOrganization,
} from "../controllers/platform.controller.js";
import {
  idParam,
  platformReasonValidator,
  platformUserStatusValidator,
} from "../validators/index.js";

const router = Router();

router.use(verifyJWT, requirePlatformAdmin);

router.get("/stats", getStats);
router.get("/organizations", listOrganizations);
router.get("/organizations/:organizationId", idParam("organizationId"), validate, getOrganization);
router.post(
  "/organizations/:organizationId/suspend",
  idParam("organizationId"),
  platformReasonValidator(),
  validate,
  suspendOrganization,
);
router.post(
  "/organizations/:organizationId/reactivate",
  idParam("organizationId"),
  platformReasonValidator(),
  validate,
  reactivateOrganization,
);
router.patch("/users/:userId", idParam("userId"), platformUserStatusValidator(), validate, setUserStatus);
router.get("/audit", listPlatformAudit);

export default router;
