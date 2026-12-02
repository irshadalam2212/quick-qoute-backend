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

const profileUpdateValidator = (): ValidationChain[] => [
  nameRule(),
  ...companyProfileRules(),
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

const requiredString = (field: string, max: number): ValidationChain =>
  body(field)
    .isString()
    .withMessage(`${field} is required`)
    .bail()
    .trim()
    .notEmpty()
    .withMessage(`${field} is required`)
    .isLength({ max })
    .withMessage(`${field} must be at most ${max} characters`);

const numberField = (field: string, min: number, max: number, optional = false): ValidationChain => {
  const chain = body(field);
  return (optional ? chain.optional({ values: "null" }) : chain)
    .isFloat({ min, max })
    .withMessage(`${field} must be a number between ${min} and ${max}`);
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
  body(`${key}.*.unitId`).isInt({ min: 1 }).withMessage("Item unit is required"),
  body(`${key}.*.unitName`).optional({ values: "null" }).isString().withMessage("unitName must be text"),
  body(`${key}.*.quantity`)
    .isFloat({ gt: 0, max: 999_999_999 })
    .withMessage("Item quantity must be greater than 0"),
  body(`${key}.*.price`)
    .isFloat({ min: 0, max: MAX_MONEY })
    .withMessage("Item rate must be 0 or more"),
  body(`${key}.*.taxRate`)
    .optional({ values: "null" })
    .isFloat({ min: 0, max: 100 })
    .withMessage("Item GST must be between 0 and 100"),
];

const documentTotalRules = (): ValidationChain[] => [
  numberField("taxRate", 0, 100, true),
  numberField("discount", 0, MAX_MONEY, true),
];

const quotationValidator = (): ValidationChain[] => [
  requiredString("clientName", 191),
  requiredString("address", 5000),
  optionalString("quotationNo", 50),
  optionalString("projectName", 191),
  optionalString("instructions", 5000),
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
  requiredString("clientName", 191),
  requiredString("address", 5000),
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

export {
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
