import type { QuotationStatus } from "@prisma/client";

/** Numeric fields arrive from JSON / form bodies as either numbers or strings. */
export type Numeric = number | string;

export interface LineItemInput {
  description: string;
  /** Defaults to QUANTITY_RATE. LUMP_SUM lines are a single amount in `price`. */
  pricingMode?: "LUMP_SUM" | "QUANTITY_RATE";
  unitName?: string;
  unitId?: Numeric | null;
  quantity?: Numeric;
  price: Numeric;
  taxRate?: Numeric;
  total: Numeric;
}

export interface RegisterUserBody {
  name: string;
  email: string;
  password: string;
  companyName?: string;
  mobileNumber?: string;
  alternateMobile?: string;
  website?: string;
  gstNumber?: string;
  panNumber?: string;
  services?: string;
  address?: string;
}

export interface LoginBody {
  email: string;
  password: string;
}

export interface RefreshTokenBody {
  refreshToken?: string;
}

export interface UpdateProfileBody {
  name?: string;
  companyName?: string;
  mobileNumber?: string;
  alternateMobile?: string;
  website?: string;
  gstNumber?: string;
  panNumber?: string;
  services?: string;
  address?: string;
  logo?: string;
  signature?: string;
  defaultTerms?: string;
  quotationValidityDays?: string | number;
  bankAccountName?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
}

export interface CreateCategoryBody {
  name: string;
  code: string;
  description?: string;
}

export interface UpdateCategoryBody {
  name?: string;
  code?: string;
  description?: string;
  isActive?: boolean;
}

export interface ItemBody {
  description: string;
  categoryId: Numeric;
  unitId: Numeric;
  baseRate: Numeric;
  taxRate?: Numeric;
  notes?: string;
}

export interface QuotationBody {
  customerId?: Numeric | null;
  projectId?: Numeric | null;
  quotationNo?: string;
  date?: string;
  clientName?: string;
  projectName?: string;
  address: string;
  instructions?: string;
  /** Terms printed on this quotation; defaults to the workspace's default terms. */
  terms?: string | null;
  /** Last day the prices hold (YYYY-MM-DD); defaults to issue date + the workspace validity. */
  validUntil?: string | null;
  quotation: LineItemInput[];
  subtotal: number;
  taxRate?: number;
  taxAmount?: number;
  discount?: number;
  grandTotal: number;
  status?: QuotationStatus;
}

export interface InvoiceBody {
  customerId?: Numeric | null;
  projectId?: Numeric | null;
  clientName?: string;
  address?: string;
  items?: LineItemInput[];
  /** Legacy invoice form key accepted for compatibility with existing clients. */
  invoice?: LineItemInput[];
  subtotal: number;
  taxRate?: number;
  taxAmount?: number;
  discount?: number;
  grandTotal: number;
  paymentStatus?: string;
  quotationId?: Numeric;
}

export interface PaymentBody {
  invoiceId: Numeric;
  amount: Numeric;
  date: string;
  method: string;
  reference?: string;
  notes?: string;
}

export interface GenerateDescriptionBody {
  prompt?: string;
}
