import { Router } from "express";
import {
  createCategory,
  getAllCategories,
  getCategoryById,
  updateCategory,
  deleteCategory,
} from "../controllers/category.controller.js";
import { requirePermission, verifyJWT } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validator.middleware.js";
import { categoryValidator, idParam } from "../validators/index.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .post(requirePermission("catalog:write"), categoryValidator(false), validate, createCategory)
  .get(getAllCategories);

router.route("/:categoryId")
  .get(idParam("categoryId"), validate, getCategoryById)
  .put(requirePermission("catalog:write"), idParam("categoryId"), categoryValidator(true), validate, updateCategory)
  .delete(requirePermission("catalog:write"), idParam("categoryId"), validate, deleteCategory);

export default router;
