import type { ParamsDictionary } from "express-serve-static-core";
import { ApiResponse } from "../utils/apiresponse.js";
import { asyncHandler } from "../utils/asynchandler.js";
import { getAuthUser } from "../utils/auth.js";
import { customerService, type CustomerBody } from "../services/customer.service.js";
import { projectService, type ProjectBody } from "../services/project.service.js";

const flag = (value: unknown) => value === "true" || value === "1";
const text = (value: unknown) => (typeof value === "string" ? value : undefined);

// ---- customers -----------------------------------------------------------

export const listCustomers = asyncHandler(async (req, res) => {
  const customers = await customerService.list(
    getAuthUser(req).organizationId,
    text(req.query.q),
    flag(req.query.includeInactive),
  );
  return res.status(200).json(new ApiResponse(200, customers, "Customers fetched"));
});

export const getCustomer = asyncHandler<{ customerId: string }>(async (req, res) => {
  const customer = await customerService.get(Number(req.params.customerId), getAuthUser(req).organizationId);
  return res.status(200).json(new ApiResponse(200, customer, "Customer fetched"));
});

export const createCustomer = asyncHandler<ParamsDictionary, CustomerBody>(async (req, res) => {
  const customer = await customerService.create(getAuthUser(req).organizationId, req.body);
  return res.status(201).json(new ApiResponse(201, customer, "Customer created"));
});

export const updateCustomer = asyncHandler<{ customerId: string }, CustomerBody>(async (req, res) => {
  const customer = await customerService.update(
    Number(req.params.customerId),
    getAuthUser(req).organizationId,
    req.body,
  );
  return res.status(200).json(new ApiResponse(200, customer, "Customer updated"));
});

export const deleteCustomer = asyncHandler<{ customerId: string }>(async (req, res) => {
  await customerService.delete(Number(req.params.customerId), getAuthUser(req).organizationId);
  return res.status(200).json(new ApiResponse(200, null, "Customer deleted"));
});

// ---- sites / projects ----------------------------------------------------

export const listProjects = asyncHandler(async (req, res) => {
  const customerId = Number(req.query.customerId);
  const projects = await projectService.list(getAuthUser(req).organizationId, {
    q: text(req.query.q),
    customerId: Number.isInteger(customerId) && customerId > 0 ? customerId : undefined,
    includeInactive: flag(req.query.includeInactive),
  });
  return res.status(200).json(new ApiResponse(200, projects, "Sites fetched"));
});

export const getProject = asyncHandler<{ projectId: string }>(async (req, res) => {
  const project = await projectService.get(Number(req.params.projectId), getAuthUser(req).organizationId);
  return res.status(200).json(new ApiResponse(200, project, "Site fetched"));
});

export const createProject = asyncHandler<ParamsDictionary, ProjectBody>(async (req, res) => {
  const project = await projectService.create(getAuthUser(req).organizationId, req.body);
  return res.status(201).json(new ApiResponse(201, project, "Site created"));
});

export const updateProject = asyncHandler<{ projectId: string }, ProjectBody>(async (req, res) => {
  const project = await projectService.update(
    Number(req.params.projectId),
    getAuthUser(req).organizationId,
    req.body,
  );
  return res.status(200).json(new ApiResponse(200, project, "Site updated"));
});

export const deleteProject = asyncHandler<{ projectId: string }>(async (req, res) => {
  await projectService.delete(Number(req.params.projectId), getAuthUser(req).organizationId);
  return res.status(200).json(new ApiResponse(200, null, "Site deleted"));
});
