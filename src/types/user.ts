import type { MembershipRole, PlatformRole, UserStatus } from "@prisma/client";

/** Authenticated account with the selected organization context attached. */
export interface SafeUser {
  id: number;
  name: string;
  email: string;
  platformRole: PlatformRole;
  status: UserStatus;
  organizationId: number;
  membershipRole: MembershipRole;
  /** Compatibility value used by the existing administrator UI. */
  role: "ADMIN" | "USER" | "GUEST";
  companyName: string | null;
  mobileNumber: string | null;
  alternateMobile: string | null;
  website: string | null;
  gstNumber: string | null;
  panNumber: string | null;
  services: string | null;
  address: string | null;
  logo: string | null;
  signature: string | null;
  /** Default quotation terms and validity, bank details printed on documents. */
  defaultTerms: string | null;
  quotationValidityDays: number;
  bankAccountName: string | null;
  bankName: string | null;
  bankAccountNumber: string | null;
  bankIfsc: string | null;
  createdAt: Date;
  updatedAt: Date;
}
