import { Router } from "express";
import { requireAdmin, verifyJWT } from "../middleware/auth.middleware.js";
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
  .post(requireAdmin, itemValidator(false), validate, createItems)
  .get(getAllItems);
router.route("/:itemId")
  .get(idParam("itemId"), validate, getItemById)
  .put(requireAdmin, idParam("itemId"), itemValidator(true), validate, updateItem)
  .delete(requireAdmin, idParam("itemId"), validate, deleteItem);

export default router;
