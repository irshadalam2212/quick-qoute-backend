import type { RequestHandler } from "express";
import { body, param, type ValidationChain } from "express-validator";

// Plain Prisma `String` columns are VARCHAR(191) on MySQL.
const VARCHAR_MAX = 191;
const TEXT_MAX = 2000;

const GSTIN_PATTERN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_PATTERN = /^[A-Z]{5}\d{4}[A-Z]$/;

const nameRule = () =>
  body("name")
    .trim()
    .notEmpty()
    .withMessage("Name is required")
    .isLength({ min: 2 })
    .withMessage("Name must be at least 2 characters")
    .isLength({ max: 100 })
    .withMessage("Name must be at most 100 characters");

// Blank form fields arrive as "" in multipart bodies, so treat falsy as absent.
const optionalField = (field: string) =>
  body(field).optional({ values: "falsy" }).trim();

const mobileRule = (field: string, label: string) =>
  optionalField(field)
    .isMobilePhone("en-IN")
    .withMessage(`${label} must be a valid 10-digit Indian mobile number`);

// Shared by registration and profile updates so both enforce the same rules.
const companyProfileRules = (): ValidationChain[] => [
  optionalField("companyName")
    .isLength({ max: VARCHAR_MAX })
    .withMessage(`Company name must be at most ${VARCHAR_MAX} characters`),
  mobileRule("mobileNumber", "Mobile number"),
  mobileRule("alternateMobile", "Alternate mobile number"),
  optionalField("website")
    .isLength({ max: VARCHAR_MAX })
    .withMessage(`Website URL must be at most ${VARCHAR_MAX} characters`)
    .isURL()
    .withMessage("Website URL is not valid"),
  optionalField("gstNumber")
    .toUpperCase()
    .matches(GSTIN_PATTERN)
    .withMessage("GST number is not valid"),
  optionalField("panNumber")
    .toUpperCase()
    .matches(PAN_PATTERN)
    .withMessage("PAN number is not valid"),
  optionalField("services")
    .isLength({ max: TEXT_MAX })
    .withMessage(`Services must be at most ${TEXT_MAX} characters`),
  optionalField("address")
    .isLength({ max: TEXT_MAX })
    .withMessage(`Address must be at most ${TEXT_MAX} characters`),
];

const userRegisterValidator = (): ValidationChain[] => {
  return [
    // Personal Information
    nameRule(),

    body("email")
      .trim()
      .notEmpty()
      .withMessage("Email is required")
      .isEmail()
      .withMessage("Email is not valid"),

    // Never trim passwords: login compares the raw value.
    body("password")
      .notEmpty()
      .withMessage("Password is required")
      .isLength({ min: 8 })
      .withMessage("Password must be at least 8 characters")
      // bcrypt ignores everything past 72 bytes.
      .isByteLength({ max: 72 })
      .withMessage("Password must be at most 72 bytes")
      .matches(/[A-Za-z]/)
      .withMessage("Password must contain at least one letter")
      .matches(/\d/)
      .withMessage("Password must contain at least one number"),

    // Company Information
    ...companyProfileRules(),
  ];
};

const userLoginValidator = (): ValidationChain[] => {
  return [
    body("email")
      .trim()
      .notEmpty()
      .withMessage("Email is required")
      .isEmail()
      .withMessage("Email is not valid"),
    // Never trim passwords: they are compared exactly as registered.
    body("password").notEmpty().withMessage("Password is required"),
  ];
};

const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;

// Printed on quotations and invoices; only editable together with the company profile.
const documentSettingsRules = (): ValidationChain[] => [
  optionalField("defaultTerms").isLength({ max: 5000 }).withMessage("Terms must be at most 5000 characters"),
  optionalField("quotationValidityDays")
    .isInt({ min: 1, max: 365 })
    .withMessage("Quotation validity must be between 1 and 365 days"),
  optionalField("bankAccountName").isLength({ max: VARCHAR_MAX }).withMessage("Account name is too long"),
  optionalField("bankName").isLength({ max: VARCHAR_MAX }).withMessage("Bank name is too long"),
  optionalField("bankAccountNumber")
    .isLength({ min: 6, max: 34 })
    .withMessage("Account number must be 6 to 34 characters")
    .matches(/^[A-Za-z0-9 -]+$/)
    .withMessage("Account number can only contain letters, digits, spaces and dashes"),
  optionalField("bankIfsc").toUpperCase().matches(IFSC_PATTERN).withMessage("IFSC code is not valid"),
];

const profileUpdateValidator = (): ValidationChain[] => [
  nameRule(),
  ...companyProfileRules(),
  ...documentSettingsRules(),
];



// ---------------------------------------------------------------------------
// Resource validators
// ---------------------------------------------------------------------------

const QUOTATION_STATUSES = [
  "DRAFT", "SENT", "VIEWED", "ACCEPTED", "REJECTED", "EXPIRED", "CONVERTED", "CANCELLED",
];
const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "UPI", "CARD", "CHEQUE", "OTHER"];
const MAX_LINE_ITEMS = 200;
const MAX_MONEY = 999_999_999_999;

const idParam = (name: string): ValidationChain =>
  param(name).isInt({ min: 1, max: 2_147_483_647 }).withMessage(`${name} must be a positive integer`);

const optionalString = (field: string, max: number): ValidationChain =>
  body(field)
    .optional({ values: "null" })
    .isString()
    .withMessage(`${field} must be text`)
    .bail()
    .trim()
    .isLength({ max })
    .withMessage(`${field} must be at most ${max} characters`);

const numberField = (field: string, min: number, max: number, optional = false): ValidationChain => {
  const chain = body(field);
  return (optional ? chain.optional({ values: "null" }) : chain)
    .isFloat({ min, max })
    .withMessage(`${field} must be a number between ${min} and ${max}`);
};

type RequestWithBody = { body?: Record<string, unknown> };

/** Lump-sum lines are a single amount, so quantity and unit only apply to the other mode. */
const isLumpSumLine = (req: unknown, key: string, path: string): boolean => {
  const index = Number(/\[(\d+)\]/.exec(path)?.[1]);
  const lines = (req as RequestWithBody).body?.[key];
  const line = Array.isArray(lines) ? (lines[index] as { pricingMode?: unknown } | undefined) : undefined;
  return line?.pricingMode === "LUMP_SUM";
};

const lineItemRules = (key: string): ValidationChain[] => [
  body(key)
    .isArray({ min: 1, max: MAX_LINE_ITEMS })
    .withMessage(`Provide between 1 and ${MAX_LINE_ITEMS} line items`),
  body(`${key}.*.description`)
    .isString()
    .withMessage("Item description is required")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("Item description is required")
    .isLength({ max: 5000 })
    .withMessage("Item description must be at most 5000 characters"),
  body(`${key}.*.pricingMode`)
    .optional({ values: "null" })
    .isIn(["LUMP_SUM", "QUANTITY_RATE"])
    .withMessage("pricingMode must be LUMP_SUM or QUANTITY_RATE"),
  body(`${key}.*.unitId`).custom((value, { req, path }) => {
    if (isLumpSumLine(req, key, path)) return true;
    if (!Number.isInteger(Number(value)) || Number(value) < 1) throw new Error("Item unit is required");
    return true;
  }),
  body(`${key}.*.unitName`).optional({ values: "null" }).isString().withMessage("unitName must be text"),
  body(`${key}.*.quantity`).custom((value, { req, path }) => {
    if (isLumpSumLine(req, key, path)) return true;
    const quantity = Number(value);
    if (value === "" || value === null || !Number.isFinite(quantity) || quantity <= 0 || quantity > 999_999_999)
      throw new Error("Item quantity must be greater than 0");
    return true;
  }),
  body(`${key}.*.price`)
    .isFloat({ min: 0, max: MAX_MONEY })
    .withMessage("Item rate must be 0 or more"),
  body(`${key}.*.taxRate`)
    .optional({ values: "null" })
    .isFloat({ min: 0, max: 100 })
    .withMessage("Item GST must be between 0 and 100"),
];

/** Required unless a saved record that would supply it (customer, site, quotation) is chosen. */
const requiredUnless = (field: string, max: number, ...otherFields: string[]): ValidationChain =>
  body(field)
    .if((_value, { req }) => {
      const payload = (req as RequestWithBody).body ?? {};
      return !otherFields.some((other) => Boolean(payload[other]));
    })
    .isString()
    .withMessage(`${field} is required`)
    .bail()
    .trim()
    .notEmpty()
    .withMessage(`${field} is required`)
    .isLength({ max })
    .withMessage(`${field} must be at most ${max} characters`);

const optionalId = (field: string): ValidationChain =>
  body(field).optional({ values: "null" }).isInt({ min: 1 }).withMessage(`${field} is not valid`);

const documentTotalRules = (): ValidationChain[] => [
  numberField("taxRate", 0, 100, true),
  numberField("discount", 0, MAX_MONEY, true),
];

const quotationValidator = (): ValidationChain[] => [
  requiredUnless("clientName", 191, "customerId"),
  requiredUnless("address", 5000, "projectId", "customerId"),
  optionalId("customerId"),
  optionalId("projectId"),
  optionalString("quotationNo", 50),
  optionalString("projectName", 191),
  optionalString("instructions", 5000),
  optionalString("terms", 5000),
  body("validUntil").optional({ values: "falsy" }).isISO8601().withMessage("validUntil must be a valid date"),
  body("date").optional({ values: "falsy" }).isISO8601().withMessage("date must be a valid date"),
  body("status").optional({ values: "falsy" }).isIn(QUOTATION_STATUSES).withMessage("status is not valid"),
  ...lineItemRules("quotation"),
  ...documentTotalRules(),
];

/** The invoice form historically posts line items as `invoice`; accept both keys. */
const invoiceBodyAlias: RequestHandler = (req, _res, next) => {
  const payload = req.body as { items?: unknown; invoice?: unknown };
  if (payload && payload.items === undefined && payload.invoice !== undefined) {
    payload.items = payload.invoice;
  }
  next();
};

const invoiceValidator = (): ValidationChain[] => [
  requiredUnless("clientName", 191, "customerId", "quotationId"),
  requiredUnless("address", 5000, "projectId", "customerId", "quotationId"),
  optionalId("customerId"),
  optionalId("projectId"),
  body("quotationId").optional({ values: "null" }).isInt({ min: 1 }).withMessage("quotationId is not valid"),
  ...lineItemRules("items"),
  ...documentTotalRules(),
];

const paymentValidator = (): ValidationChain[] => [
  body("invoiceId").isInt({ min: 1 }).withMessage("Invoice is required"),
  body("amount")
    .isFloat({ gt: 0, max: MAX_MONEY })
    .withMessage("Amount must be greater than 0"),
  body("date").isISO8601().withMessage("Payment date is not valid"),
  body("method")
    .isString()
    .trim()
    .toUpperCase()
    .isIn(PAYMENT_METHODS)
    .withMessage(`Method must be one of ${PAYMENT_METHODS.join(", ")}`),
  optionalString("reference", 191),
  optionalString("notes", 5000),
];

const itemValidator = (partial: boolean): ValidationChain[] => {
  const opt = <T extends ValidationChain>(chain: T): ValidationChain =>
    (partial ? chain.optional() : chain) as ValidationChain;
  return [
    opt(body("description").isString().trim().notEmpty().isLength({ max: 5000 }))
      .withMessage("Description is required (max 5000 characters)"),
    opt(body("categoryId").isInt({ min: 1 })).withMessage("Category is required"),
    opt(body("unitId").isInt({ min: 1 })).withMessage("Unit is required"),
    opt(body("baseRate").isFloat({ min: 0, max: MAX_MONEY })).withMessage("Rate must be 0 or more"),
    body("taxRate").optional({ values: "null" }).isFloat({ min: 0, max: 100 }).withMessage("GST must be between 0 and 100"),
    optionalString("notes", 5000),
  ];
};

const categoryValidator = (partial: boolean): ValidationChain[] => {
  const opt = (chain: ValidationChain): ValidationChain => (partial ? chain.optional() : chain);
  return [
    opt(body("name").isString().trim().notEmpty().isLength({ max: 120 }))
      .withMessage("Name is required (max 120 characters)"),
    opt(body("code").isString().trim().notEmpty().isLength({ max: 40 }))
      .withMessage("Code is required (max 40 characters)"),
    optionalString("description", 5000),
    body("isActive").optional().isBoolean().withMessage("isActive must be true or false").toBoolean(),
  ];
};

const aiPromptValidator = (): ValidationChain[] => [
  body("prompt")
    .isString()
    .withMessage("Prompt is required")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("Prompt is required")
    .isLength({ max: 1000 })
    .withMessage("Prompt must be at most 1000 characters"),
];

const memberUpdateValidator = (): ValidationChain[] => [
  body("role").optional().isIn(["ADMIN", "ESTIMATOR", "ACCOUNTANT", "VIEWER"]).withMessage("role is not valid"),
  body("status").optional().isIn(["ACTIVE", "SUSPENDED"]).withMessage("status is not valid"),
  body().custom((value: { role?: unknown; status?: unknown }) => {
    if (value?.role === undefined && value?.status === undefined)
      throw new Error("Provide a role or a status");
    return true;
  }),
];

const inviteValidator = (): ValidationChain[] => [
  body("email").trim().isEmail().withMessage("Email is not valid").isLength({ max: VARCHAR_MAX }),
  body("role").isIn(["ADMIN", "ESTIMATOR", "ACCOUNTANT", "VIEWER"]).withMessage("role is not valid"),
];

const invitationTokenParam = (): ValidationChain =>
  param("token").isString().isLength({ min: 20, max: 200 }).withMessage("Invitation link is not valid");

const acceptInvitationValidator = (): ValidationChain[] => [
  body("token").isString().isLength({ min: 20, max: 200 }).withMessage("Invitation link is not valid"),
  nameRule(),
  body("password")
    .isString()
    .withMessage("Password is required")
    .bail()
    .isLength({ min: 8 })
    .withMessage("Password must be at least 8 characters")
    .isByteLength({ max: 72 })
    .withMessage("Password must be at most 72 bytes")
    .matches(/[A-Za-z]/)
    .withMessage("Password must contain at least one letter")
    .matches(/\d/)
    .withMessage("Password must contain at least one number"),
];

const CUSTOMER_TYPES = ["INDIVIDUAL", "BUSINESS", "SOCIETY", "OTHER"];

const customerValidator = (partial: boolean): ValidationChain[] => [
  (partial ? body("name").optional() : body("name"))
    .isString()
    .trim()
    .notEmpty()
    .isLength({ max: VARCHAR_MAX })
    .withMessage(`Name is required (max ${VARCHAR_MAX} characters)`),
  body("type").optional().isIn(CUSTOMER_TYPES).withMessage("type is not valid"),
  optionalString("contactName", VARCHAR_MAX),
  body("email").optional({ values: "falsy" }).trim().isEmail().isLength({ max: VARCHAR_MAX }).withMessage("Email is not valid"),
  optionalString("phone", 40),
  optionalString("alternatePhone", 40),
  body("gstNumber").optional({ values: "falsy" }).trim().toUpperCase().matches(GSTIN_PATTERN).withMessage("GST number is not valid"),
  body("panNumber").optional({ values: "falsy" }).trim().toUpperCase().matches(PAN_PATTERN).withMessage("PAN number is not valid"),
  optionalString("billingAddress", TEXT_MAX),
  optionalString("notes", TEXT_MAX),
  body("isActive").optional().isBoolean().withMessage("isActive must be true or false").toBoolean(),
];

const projectValidator = (partial: boolean): ValidationChain[] => [
  (partial ? body("name").optional() : body("name"))
    .isString()
    .trim()
    .notEmpty()
    .isLength({ max: VARCHAR_MAX })
    .withMessage(`Name is required (max ${VARCHAR_MAX} characters)`),
  optionalId("customerId"),
  optionalString("reference", 100),
  optionalString("siteAddress", TEXT_MAX),
  optionalString("notes", TEXT_MAX),
  body("isActive").optional().isBoolean().withMessage("isActive must be true or false").toBoolean(),
];

const STATUS_CHOICES = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "CANCELLED"];

const statusChangeValidator = (): ValidationChain[] => [
  body("status").isIn(STATUS_CHOICES).withMessage(`status must be one of ${STATUS_CHOICES.join(", ")}`),
  optionalString("note", 1000),
];

const shareTokenParam = (): ValidationChain =>
  param("token").isString().isLength({ min: 20, max: 200 }).withMessage("Link is not valid");

const customerResponseValidator = (): ValidationChain[] => [
  body("response").isIn(["ACCEPTED", "REJECTED"]).withMessage("response must be ACCEPTED or REJECTED"),
  body("name")
    .isString()
    .withMessage("Enter your name")
    .bail()
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage("Enter your name (2 to 100 characters)"),
  optionalString("note", 1000),
];

const platformReasonValidator = (): ValidationChain[] => [
  body("reason")
    .isString()
    .withMessage("A reason is required")
    .bail()
    .trim()
    .isLength({ min: 5, max: 500 })
    .withMessage("Give a reason of 5 to 500 characters"),
];

const platformUserStatusValidator = (): ValidationChain[] => [
  body("status").isIn(["ACTIVE", "DISABLED"]).withMessage("status must be ACTIVE or DISABLED"),
  ...platformReasonValidator(),
];

export {
  platformReasonValidator,
  platformUserStatusValidator,
  statusChangeValidator,
  shareTokenParam,
  customerResponseValidator,
  customerValidator,
  projectValidator,
  memberUpdateValidator,
  inviteValidator,
  invitationTokenParam,
  acceptInvitationValidator,
  userRegisterValidator,
  userLoginValidator,
  profileUpdateValidator,
  idParam,
  quotationValidator,
  invoiceBodyAlias,
  invoiceValidator,
  paymentValidator,
  itemValidator,
  categoryValidator,
  aiPromptValidator,
};
