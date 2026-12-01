import { Router } from "express";
import {
  createCategory,
  getAllCategories,
  getCategoryById,
  updateCategory,
  deleteCategory,
} from "../controllers/category.controller.js";
import { requireAdmin, verifyJWT } from "../middleware/auth.middleware.js";

const router = Router();

router.route("/")
  .post(verifyJWT, requireAdmin, createCategory)
  .get(verifyJWT, getAllCategories);

router.route("/:categoryId")
  .get(verifyJWT, getCategoryById)
  .put(verifyJWT, requireAdmin, updateCategory)
  .delete(verifyJWT, requireAdmin, deleteCategory);

export default router;
