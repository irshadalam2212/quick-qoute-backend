import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma.js";
import { ApiError } from "../utils/apierror.js";
import { optionalText } from "../utils/text.js";
import { projectRepository } from "../repositories/project.repository.js";

export interface ProjectBody {
  name?: string;
  customerId?: number | string | null;
  reference?: string | null;
  siteAddress?: string | null;
  notes?: string | null;
  isActive?: boolean;
}

const assertCustomer = async (customerId: number, organizationId: number) => {
  const customer = await prisma.customer.findFirst({
    where: { id: customerId, organizationId },
    select: { id: true },
  });
  if (!customer) throw new ApiError(400, "Choose a customer from this workspace.");
};

const duplicateReference = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
    ? new ApiError(409, "A site with this reference already exists.")
    : error;

const clean = async (organizationId: number, body: ProjectBody) => {
  const customerId =
    body.customerId === undefined ? undefined : body.customerId === null ? null : Number(body.customerId);
  if (customerId) await assertCustomer(customerId, organizationId);
  return {
    ...(body.name !== undefined && { name: body.name.trim() }),
    ...(customerId !== undefined && { customerId }),
    ...(body.reference !== undefined && { reference: optionalText(body.reference) }),
    ...(body.siteAddress !== undefined && { siteAddress: optionalText(body.siteAddress) }),
    ...(body.notes !== undefined && { notes: optionalText(body.notes) }),
    ...(body.isActive !== undefined && { isActive: body.isActive }),
  };
};

export const projectService = {
  list(organizationId: number, opts: { q?: string; customerId?: number; includeInactive?: boolean }) {
    return projectRepository.list(organizationId, { ...opts, q: opts.q?.trim() || undefined });
  },

  async get(id: number, organizationId: number) {
    const project = await projectRepository.findById(id, organizationId);
    if (!project) throw new ApiError(404, "Site not found.");
    return project;
  },

  async create(organizationId: number, body: ProjectBody) {
    try {
      return await projectRepository.create(organizationId, { name: "", ...(await clean(organizationId, body)) });
    } catch (error) {
      throw duplicateReference(error);
    }
  },

  async update(id: number, organizationId: number, body: ProjectBody) {
    try {
      if (!(await projectRepository.update(id, organizationId, await clean(organizationId, body))))
        throw new ApiError(404, "Site not found.");
    } catch (error) {
      throw duplicateReference(error);
    }
    return this.get(id, organizationId);
  },

  async delete(id: number, organizationId: number) {
    await this.get(id, organizationId);
    const usage = await projectRepository.usage(id, organizationId);
    if (usage.quotations || usage.invoices)
      throw new ApiError(
        409,
        "This site is used by existing quotations or invoices. Mark it inactive instead of deleting it.",
      );
    await projectRepository.delete(id, organizationId);
  },
};
