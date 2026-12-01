import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import { Prisma, type User } from "@prisma/client";
import type { RegisterUserBody } from "../types/api.js";
import type { SafeUser } from "../types/user.js";
import {
  isAllowedImage,
  MAX_IMAGE_SIZE,
  type UploadedFields,
} from "../middleware/multer.middleware.js";
import { ApiError } from "../utils/apierror.js";
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} from "../utils/jwt.js";
import { authRepository } from "../repositories/auth.repository.js";
import {
  deleteFromCloudinary,
  uploadToCloudinary,
} from "../utils/cloudinary.js";
import { optionalText } from "../utils/text.js";

const GUEST_ACCOUNT_EMAIL = "guest@quickquote.local";
const REFRESH_SESSION_DAYS = 30;
const tokenHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70);

const organizationContext = (user: { memberships: Array<{ organizationId: number }> }) => user.memberships[0];

const safeRegistrationProfile = (user: {
  id: number;
  name: string;
  email: string;
  memberships: Array<{
    role: SafeUser["membershipRole"];
    organizationId: number;
    organization: { name: string; settings: {
      companyName: string | null; phone: string | null; alternatePhone: string | null;
      website: string | null; gstNumber: string | null; panNumber: string | null;
      services: string | null; address: string | null; logoUrl: string | null;
      signatureUrl: string | null;
    } | null };
  }>;
}) => {
  const selected = user.memberships[0];
  if (!selected) throw new ApiError(500, "Organization setup failed.");
  const settings = selected.organization.settings;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: selected.role === "OWNER" || selected.role === "ADMIN" ? "ADMIN" : "USER",
    companyName: settings?.companyName ?? selected.organization.name,
    mobileNumber: settings?.phone ?? null,
    alternateMobile: settings?.alternatePhone ?? null,
    website: settings?.website ?? null,
    gstNumber: settings?.gstNumber ?? null,
    panNumber: settings?.panNumber ?? null,
    services: settings?.services ?? null,
    address: settings?.address ?? null,
    logo: settings?.logoUrl ?? null,
    signature: settings?.signatureUrl ?? null,
    organizationId: selected.organizationId,
  };
};

let guestPasswordHashPromise: Promise<string> | undefined;

export const authService = {
  async register(body: RegisterUserBody, files?: UploadedFields) {
    const {
      name,
      email,
      password,
      companyName,
      mobileNumber,
      alternateMobile,
      website,
      gstNumber,
      panNumber,
      services,
      address,
    } = body;
    const normalizedEmail = email.toLowerCase().trim();
    if (normalizedEmail === GUEST_ACCOUNT_EMAIL)
      throw new ApiError(409, "This email address is reserved.");
    if (await authRepository.findByEmail(normalizedEmail))
      throw new ApiError(409, "User already exists");

    const hashedPassword = await bcrypt.hash(password, 10);
    const company = optionalText(companyName) || name.trim();
    let user;
    try {
      user = await authRepository.createRegisteredUser({
        name: name.trim(),
        email: normalizedEmail,
        passwordHash: hashedPassword,
        companyName: company,
        organizationSlug: `${slugify(company) || "workspace"}-${randomBytes(3).toString("hex")}`,
        mobileNumber: optionalText(mobileNumber),
        alternateMobile: optionalText(alternateMobile),
        website: optionalText(website),
        gstNumber: optionalText(gstNumber),
        panNumber: optionalText(panNumber),
        services: optionalText(services),
        address: optionalText(address),
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) throw new ApiError(409, "User or workspace already exists.");
      throw error;
    }

    const membership = organizationContext(user);
    if (!membership) throw new ApiError(500, "Organization setup failed.");
    const profile = safeRegistrationProfile(user);
    const warnings = await this.attachRegistrationImages(
      user.id,
      membership.organizationId,
      files,
    );
    return { ...profile, warnings };
  },

  async attachRegistrationImages(
    userId: number,
    organizationId: number,
    files?: UploadedFields,
  ): Promise<string[]> {
    const warnings: string[] = [];
    const images = [
      { field: "logo", label: "Logo", folder: "quickquote/organizations/logos" },
      { field: "signature", label: "Signature", folder: "quickquote/organizations/signatures" },
    ] as const;

    const uploads = await Promise.all(images.map(async ({ field, label, folder }) => {
      const file = files?.[field]?.[0];
      if (!file) return null;
      if (file.size > MAX_IMAGE_SIZE || !isAllowedImage(file.buffer)) {
        warnings.push(`${label} was skipped: only JPG, PNG or WEBP images up to 5 MB are allowed.`);
        return null;
      }
      try {
        return { field, upload: await uploadToCloudinary(file.buffer, folder) };
      } catch (error) {
        console.error(`Registration ${field} upload failed:`, error);
        warnings.push(`${label} could not be uploaded. You can add it from your profile.`);
        return null;
      }
    }));

    const uploaded = uploads.filter((entry) => entry !== null);
    if (uploaded.length === 0) return warnings;
    try {
      await authRepository.saveOrganizationImages(organizationId, {
        ...Object.fromEntries(uploaded.map(({ field, upload }) => [
          field === "logo" ? "logoUrl" : "signatureUrl",
          upload.secure_url,
        ])),
      });
    } catch (error) {
      console.error("Saving organization images failed:", error);
      await deleteFromCloudinary(uploaded.map(({ upload }) => upload));
      warnings.push("Images could not be saved. You can add them from your profile.");
    }
    void userId;
    return warnings;
  },

  async login(email: string, password: string) {
    const user = await authRepository.findByEmail(email.toLowerCase().trim());
    if (!user || user.status !== "ACTIVE" || !(await bcrypt.compare(password, user.passwordHash)))
      throw new ApiError(401, "Invalid email or password");
    const membership = organizationContext(user);
    if (!membership) throw new ApiError(403, "No active organization membership.");
    return this.generateTokens(user, membership.organizationId);
  },

  async startGuestSession() {
    const existing = await authRepository.findByEmail(GUEST_ACCOUNT_EMAIL);
    let user = existing;
    if (!user) {
      guestPasswordHashPromise ??= bcrypt.hash(randomBytes(32).toString("hex"), 10);
      try {
        user = await authRepository.createRegisteredUser({
          name: "Guest User",
          email: GUEST_ACCOUNT_EMAIL,
          passwordHash: await guestPasswordHashPromise,
          companyName: "QuickQuote Demo",
          organizationSlug: `quickquote-demo-${randomBytes(3).toString("hex")}`,
          services: "Construction and interior work",
        });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") throw error;
        user = await authRepository.findByEmail(GUEST_ACCOUNT_EMAIL);
      }
    }
    if (!user) throw new ApiError(500, "Guest account setup failed.");
    const membership = organizationContext(user);
    if (!membership) throw new ApiError(403, "Guest organization is unavailable.");
    return this.generateTokens(user, membership.organizationId);
  },

  async logout(_userId: number, refreshToken?: string) {
    if (refreshToken) await authRepository.revokeSession(tokenHash(refreshToken));
  },

  async refreshSession(token: string) {
    let decoded;
    try {
      decoded = verifyRefreshToken(token);
    } catch {
      throw new ApiError(401, "Invalid refresh token");
    }
    const hash = tokenHash(token);
    const session = await authRepository.findSession(hash);
    if (!session || session.userId !== decoded.id)
      throw new ApiError(401, "Invalid refresh token");
    const user = await authRepository.findAccessUser(session.userId, session.organizationId);
    if (!user) throw new ApiError(401, "Invalid refresh token");
    return this.generateTokens(session.user, session.organizationId, session.id);
  },

  async generateTokens(
    user: Pick<User, "id" | "email" | "name">,
    organizationId: number,
    sessionId?: number,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const accessToken = generateAccessToken(user as User, organizationId);
    const refreshToken = generateRefreshToken(user.id, organizationId);
    const expiresAt = new Date(Date.now() + REFRESH_SESSION_DAYS * 24 * 60 * 60 * 1000);
    if (sessionId) {
      await authRepository.rotateSession(sessionId, tokenHash(refreshToken), expiresAt);
    } else {
      await authRepository.createSession({
        userId: user.id,
        organizationId,
        refreshTokenHash: tokenHash(refreshToken),
        expiresAt,
      });
    }
    return { accessToken, refreshToken };
  },
};
