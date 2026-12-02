import type { Customer, Project } from "@prisma/client";
import prisma from "../lib/prisma.js";
import type { Numeric } from "../types/api.js";
import { ApiError } from "./apierror.js";

export interface ResolvedParties {
  customer: Customer | null;
  project: Project | null;
  /** undefined = leave the link unchanged, null = remove it, number = link to that record. */
  customerId: number | null | undefined;
  projectId: number | null | undefined;
}

const toId = (value: Numeric | null | undefined): number | null | undefined =>
  value === undefined || value === null || value === "" ? (value === undefined ? undefined : null) : Number(value);

/**
 * Looks up the customer and site a document points at, scoped to the workspace.
 * Documents keep text snapshots, so later edits to a customer never rewrite history.
 */
export const resolveParties = async (
  organizationId: number,
  body: { customerId?: Numeric | null; projectId?: Numeric | null },
): Promise<ResolvedParties> => {
  const customerId = toId(body.customerId);
  const projectId = toId(body.projectId);

  const customer = customerId
    ? await prisma.customer.findFirst({ where: { id: customerId, organizationId, isActive: true } })
    : null;
  if (customerId && !customer) throw new ApiError(400, "Choose a customer from this workspace.");

  const project = projectId
    ? await prisma.project.findFirst({ where: { id: projectId, organizationId, isActive: true } })
    : null;
  if (projectId && !project) throw new ApiError(400, "Choose a site from this workspace.");

  if (customer && project?.customerId && project.customerId !== customer.id)
    throw new ApiError(400, "This site belongs to a different customer.");

  return { customer, project, customerId, projectId };
};
