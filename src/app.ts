import express, { type Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import helmet from "helmet";

import { env } from "./config/env.js";

import healthCheckRouter from "./routes/healthcheck.routes.js";
import authRouter from "./routes/auth.routes.js";
import userRouter from "./routes/user.routes.js";
import itemRouter from "./routes/item.routes.js";
import quotationRouter from "./routes/quotation.routes.js";
import invoiceRouter from "./routes/invoice.routes.js";
import dashboardRouter from "./routes/dashboard.routes.js";
import unitRouter from "./routes/unit.routes.js";
import aiRouter from "./routes/ai.routes.js";
import memberRouter from "./routes/member.routes.js";
import publicRouter from "./routes/public.routes.js";
import platformRouter from "./routes/platform.routes.js";
import { customerRouter, projectRouter } from "./routes/party.routes.js";
import categoryRouter from "./routes/category.routes.js";
import paymentRouter from "./routes/payment.routes.js";
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/error.middleware.js";

const app: Express = express();

app.disable("x-powered-by");
// Behind a reverse proxy, trust its forwarded IP so per-IP rate limits see real clients.
if (env.TRUST_PROXY > 0) app.set("trust proxy", env.TRUST_PROXY);

// The API is consumed cross-origin by the SPA, so resources must be readable cross-origin.
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));

// Apply CORS first so clients can read errors from request middleware.
app.use(
  cors({
    origin: env.CORS_ORIGINS,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  }),
);

// Quotations/invoices carry long line-item descriptions, so JSON needs more room than 16 KB.
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "16kb" }));
app.use(cookieParser());
// Express 5 leaves req.body undefined when no body is sent; give handlers a safe default.
app.use((req, _res, next) => {
  req.body ??= {};
  next();
});

// Public routes (categories and the rest of the API below require a JWT)
app.use("/api/v1/healthcheck", healthCheckRouter);
app.use("/api/v1/uom", unitRouter);
app.use("/api/v1/categories", categoryRouter);

// Customer-facing share links (secured by an unguessable token, not a login)
app.use("/api/v1/public", publicRouter);

// Authenticated routes
app.use("/api/v1/auth", authRouter);
app.use("/api/v1", userRouter);
app.use("/api/v1/items", itemRouter);
app.use("/api/v1/quotations", quotationRouter);
app.use("/api/v1/invoices", invoiceRouter);
app.use("/api/v1/payments", paymentRouter);
app.use("/api/v1/members", memberRouter);
app.use("/api/v1/platform", platformRouter);
app.use("/api/v1/customers", customerRouter);
app.use("/api/v1/projects", projectRouter);
app.use("/api/v1", dashboardRouter);

// AI routes
app.use("/api/v1", aiRouter);

// Error handling must be registered after all routes
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
