import { Router } from "express";
import { generateDescription } from "../controllers/ai.controller.js";
import { requirePermission, verifyJWT } from "../middleware/auth.middleware.js";
import { aiRateLimit } from "../middleware/login-rate-limit.middleware.js";
import { validate } from "../middleware/validator.middleware.js";
import { aiPromptValidator } from "../validators/index.js";

const router = Router();

router.post(
  "/generate",
  verifyJWT,
  requirePermission("ai:use"),
  aiRateLimit,
  aiPromptValidator(),
  validate,
  generateDescription,
);

export default router;
