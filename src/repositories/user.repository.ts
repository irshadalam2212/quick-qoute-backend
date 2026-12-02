import { authRepository } from "./auth.repository.js";
import prisma from "../lib/prisma.js";

export const userRepository = {
  findProfile(userId: number, organizationId: number) {
    return authRepository.findProfile(userId, organizationId);
  },
  findUsers(organizationId: number) {
    return authRepository.listOrganizationUsers(organizationId);
  },
  updateProfile(input: {
    userId: number;
    organizationId: number;
    name?: string;
    companyName?: string | null;
    mobileNumber?: string | null;
    alternateMobile?: string | null;
    website?: string | null;
    gstNumber?: string | null;
    panNumber?: string | null;
    services?: string | null;
    address?: string | null;
    defaultTerms?: string | null;
    quotationValidityDays?: number;
    bankAccountName?: string | null;
    bankName?: string | null;
    bankAccountNumber?: string | null;
    bankIfsc?: string | null;
  }) {
    return authRepository.updateProfile(input);
  },
  updateOrganizationImages(
    organizationId: number,
    data: { logoUrl?: string; signatureUrl?: string },
  ) {
    return prisma.organizationSettings.upsert({
      where: { organizationId },
      create: { organizationId, ...data },
      update: data,
    });
  },
};
