import { Router } from "express";
import { publicQuotation, publicRespond } from "../controllers/share.controller.js";
import {
  publicRespondRateLimit,
  publicViewRateLimit,
} from "../middleware/login-rate-limit.middleware.js";
import { validate } from "../middleware/validator.middleware.js";
import { customerResponseValidator, shareTokenParam } from "../validators/index.js";

const router = Router();

// No login: access is granted by the secret token in the link.
router.get("/quotations/:token", publicViewRateLimit, shareTokenParam(), validate, publicQuotation);
router.post(
  "/quotations/:token/respond",
  publicRespondRateLimit,
  shareTokenParam(),
  customerResponseValidator(),
  validate,
  publicRespond,
);

export default router;
