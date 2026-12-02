import { Router } from "express";
import {
  createCategory,
  getAllCategories,
  getCategoryById,
  updateCategory,
  deleteCategory,
} from "../controllers/category.controller.js";
import { requireAdmin, verifyJWT } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validator.middleware.js";
import { categoryValidator, idParam } from "../validators/index.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .post(requireAdmin, categoryValidator(false), validate, createCategory)
  .get(getAllCategories);

router.route("/:categoryId")
  .get(idParam("categoryId"), validate, getCategoryById)
  .put(requireAdmin, idParam("categoryId"), categoryValidator(true), validate, updateCategory)
  .delete(requireAdmin, idParam("categoryId"), validate, deleteCategory);

export default router;
