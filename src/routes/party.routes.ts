import { Router } from "express";
import { requirePermission, verifyJWT } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validator.middleware.js";
import {
  createCustomer,
  createProject,
  deleteCustomer,
  deleteProject,
  getCustomer,
  getProject,
  listCustomers,
  listProjects,
  updateCustomer,
  updateProject,
} from "../controllers/party.controller.js";
import { customerValidator, idParam, projectValidator } from "../validators/index.js";

const write = requirePermission("customer:write");

export const customerRouter = Router();
customerRouter.use(verifyJWT);
customerRouter.route("/")
  .get(listCustomers)
  .post(write, customerValidator(false), validate, createCustomer);
customerRouter.route("/:customerId")
  .get(idParam("customerId"), validate, getCustomer)
  .put(write, idParam("customerId"), customerValidator(true), validate, updateCustomer)
  .delete(write, idParam("customerId"), validate, deleteCustomer);

export const projectRouter = Router();
projectRouter.use(verifyJWT);
projectRouter.route("/")
  .get(listProjects)
  .post(write, projectValidator(false), validate, createProject);
projectRouter.route("/:projectId")
  .get(idParam("projectId"), validate, getProject)
  .put(write, idParam("projectId"), projectValidator(true), validate, updateProject)
  .delete(write, idParam("projectId"), validate, deleteProject);
