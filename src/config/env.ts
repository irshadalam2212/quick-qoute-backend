const required = (name: string): string => {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
};

// Anything other than an explicit "development"/"test" is treated as production so a
// missing NODE_ENV can never expose stack traces or relax security defaults.
const NODE_ENV = process.env.NODE_ENV ?? "production";
const IS_PRODUCTION = NODE_ENV !== "development" && NODE_ENV !== "test";

const ACCESS_TOKEN_SECRET = required("ACCESS_TOKEN_SECRET");
const REFRESH_TOKEN_SECRET = required("REFRESH_TOKEN_SECRET");

if (ACCESS_TOKEN_SECRET === REFRESH_TOKEN_SECRET) {
  throw new Error("ACCESS_TOKEN_SECRET and REFRESH_TOKEN_SECRET must be different.");
}

required("DATABASE_URL");

const list = (value: string | undefined, fallback: string[]): string[] => {
  const items = (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry && entry !== "*");
  return items.length ? items : fallback;
};

type SameSite = "lax" | "strict" | "none";
const sameSiteValue = process.env.COOKIE_SAMESITE?.toLowerCase();
// The SPA and API are usually on different sites in production, which needs SameSite=None
// (always with Secure). Locally both run on localhost, where Lax is enough.
const COOKIE_SAMESITE: SameSite =
  sameSiteValue === "lax" || sameSiteValue === "strict" || sameSiteValue === "none"
    ? sameSiteValue
    : IS_PRODUCTION
      ? "none"
      : "lax";

export const env = {
  NODE_ENV,
  IS_PRODUCTION,
  COOKIE_SAMESITE,
  PORT: Number(process.env.PORT) || 4321,
  REDIS_URL: process.env.REDIS_URL,

  // Comma-separated browser origins allowed to call the API.
  CORS_ORIGINS: list(process.env.CORS_ORIGIN, [
    "http://localhost:4000",
    "https://quickqoute.netlify.app",
  ]),
  // Number of reverse proxies in front of the API (0 = none). Needed so req.ip is the
  // real client, not the proxy, which keeps per-IP rate limits meaningful.
  TRUST_PROXY: Number(process.env.TRUST_PROXY ?? (IS_PRODUCTION ? 1 : 0)) || 0,

  ACCESS_TOKEN_SECRET,
  ACCESS_TOKEN_EXPIRY: process.env.ACCESS_TOKEN_EXPIRY || "2h",
  REFRESH_TOKEN_SECRET,
  REFRESH_TOKEN_EXPIRY: process.env.REFRESH_TOKEN_EXPIRY || "30d",

  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET,

  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
} as const;
