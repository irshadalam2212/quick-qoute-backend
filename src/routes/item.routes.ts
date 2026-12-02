import { Router } from "express";
import { requirePermission, verifyJWT } from "../middleware/auth.middleware.js";
import {
  createItems,
  getAllItems,
  getItemById,
  updateItem,
  deleteItem,
} from "../controllers/item.controller.js";
import { validate } from "../middleware/validator.middleware.js";
import { idParam, itemValidator } from "../validators/index.js";

const router = Router();

router.use(verifyJWT);

router.route("/")
  .post(requirePermission("catalog:write"), itemValidator(false), validate, createItems)
  .get(getAllItems);
router.route("/:itemId")
  .get(idParam("itemId"), validate, getItemById)
  .put(requirePermission("catalog:write"), idParam("itemId"), itemValidator(true), validate, updateItem)
  .delete(requirePermission("catalog:write"), idParam("itemId"), validate, deleteItem);

export default router;
