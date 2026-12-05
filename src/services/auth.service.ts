import { createHash, randomBytes, randomUUID } from "node:crypto";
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
import { recordAudit } from "../utils/audit.js";
import {
  generateAccessToken,
  generateRefreshToken,
  isTokenError,
  verifyRefreshToken,
} from "../utils/jwt.js";
import { authRepository } from "../repositories/auth.repository.js";
import {
  deleteFromCloudinary,
  uploadToCloudinary,
} from "../utils/cloudinary.js";
import { optionalText } from "../utils/text.js";

const LEGACY_GUEST_EMAIL = "guest@quickquote.local";
const GUEST_EMAIL_DOMAIN = "@guest.quickquote.local";
const GUEST_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const GUEST_CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
// Re-using an old refresh token within this window is treated as a harmless race, not theft.
const REUSE_GRACE_MS = 10_000;
// Compared against when the email is unknown so login timing does not reveal which emails exist.
const DUMMY_PASSWORD_HASH = bcrypt.hashSync("quickquote-dummy-password", 10);
let lastGuestCleanup = 0;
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
    if (
      normalizedEmail === LEGACY_GUEST_EMAIL ||
      normalizedEmail.endsWith(GUEST_EMAIL_DOMAIN)
    )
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
      membership.organizationId,
      files,
    );
    return { ...profile, warnings };
  },

  async attachRegistrationImages(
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
    return warnings;
  },

  async login(email: string, password: string) {
    const user = await authRepository.findByEmail(email.toLowerCase().trim());
    const passwordOk = await bcrypt.compare(
      password,
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
    );
    if (!user || user.status !== "ACTIVE" || !passwordOk)
      throw new ApiError(401, "Invalid email or password");
    const membership = organizationContext(user);
    if (!membership) throw new ApiError(403, "No active organization membership.");
    return this.generateTokens(user, membership.organizationId);
  },

  /** Each demo visitor gets an isolated throwaway workspace, never shared data. */
  async startGuestSession() {
    this.cleanupStaleGuests();
    const id = randomBytes(6).toString("hex");
    const user = await authRepository.createRegisteredUser({
      name: "Guest User",
      email: `guest-${id}${GUEST_EMAIL_DOMAIN}`,
      passwordHash: await bcrypt.hash(randomBytes(32).toString("hex"), 10),
      companyName: "QuickQuote Demo",
      organizationSlug: `guest-demo-${id}`,
      services: "Construction and interior work",
    });
    const membership = organizationContext(user);
    if (!membership) throw new ApiError(500, "Guest account setup failed.");
    return this.generateTokens(user, membership.organizationId);
  },

  /** Best-effort, throttled housekeeping; never blocks or fails a request. */
  cleanupStaleGuests(): void {
    const now = Date.now();
    if (now - lastGuestCleanup < GUEST_CLEANUP_INTERVAL_MS) return;
    lastGuestCleanup = now;
    authRepository
      .deleteStaleGuests(new Date(now - GUEST_RETENTION_MS))
      .catch((error) => console.error("Guest cleanup failed:", error));
  },

  async logout(userId: number, refreshToken?: string) {
    if (refreshToken) await authRepository.revokeSession(userId, tokenHash(refreshToken));
  },

  /**
   * A genuine refresh token whose session no longer holds it has been used before. Seconds
   * apart, that is two tabs or a retried request racing; later, someone else may hold a
   * copy of the token chain, so the whole session is ended and the user signs in again.
   */
  async handlePossibleReuse(
    decoded: { id: number; sid?: number },
    ip?: string,
  ): Promise<void> {
    if (decoded.sid === undefined) return;
    const session = await authRepository.findSessionById(decoded.sid);
    if (!session || session.userId !== decoded.id || session.revokedAt) return;
    const lastUsed = (session.lastUsedAt ?? session.createdAt).getTime();
    if (Date.now() - lastUsed < REUSE_GRACE_MS) return;

    await authRepository.revokeSessionById(session.id);
    await recordAudit({
      organizationId: session.organizationId,
      actorUserId: session.userId,
      action: "auth.refresh_token_reuse",
      entityType: "AuthSession",
      entityId: session.id,
      metadata: { reason: "An already-used refresh token was presented; the session was ended." },
      ipAddress: ip,
    });
  },

  async refreshSession(token: string, ip?: string) {
    let decoded;
    try {
      decoded = verifyRefreshToken(token);
    } catch (error) {
      if (isTokenError(error)) throw new ApiError(401, "Invalid refresh token");
      throw error;
    }
    const hash = tokenHash(token);
    const session = await authRepository.findSession(hash);
    if (!session || session.userId !== decoded.id) {
      await this.handlePossibleReuse(decoded, ip);
      throw new ApiError(401, "Invalid refresh token");
    }
    const user = await authRepository.findAccessUser(session.userId, session.organizationId);
    if (!user) throw new ApiError(401, "Invalid refresh token");
    return this.generateTokens(session.user, session.organizationId, {
      id: session.id,
      currentHash: hash,
    });
  },

  async generateTokens(
    user: Pick<User, "id" | "email" | "name">,
    organizationId: number,
    rotate?: { id: number; currentHash: string },
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const accessToken = generateAccessToken(user, organizationId);
    if (rotate) {
      const refreshToken = generateRefreshToken(user.id, organizationId, rotate.id);
      // The stored session lives exactly as long as the token itself.
      const expiresAt = new Date(verifyRefreshToken(refreshToken).exp * 1000);
      const rotated = await authRepository.rotateSession(
        rotate.id,
        rotate.currentHash,
        tokenHash(refreshToken),
        expiresAt,
      );
      // Another request already used this refresh token.
      if (!rotated) throw new ApiError(401, "Invalid refresh token");
      return { accessToken, refreshToken };
    }

    await authRepository.pruneSessions(user.id);
    // The token embeds its session id, so the session row is created first with a placeholder
    // that nothing can match, then given the real token hash.
    const session = await authRepository.createSession({
      userId: user.id,
      organizationId,
      refreshTokenHash: `pending:${randomUUID()}`,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const refreshToken = generateRefreshToken(user.id, organizationId, session.id);
    await authRepository.setSessionToken(
      session.id,
      tokenHash(refreshToken),
      new Date(verifyRefreshToken(refreshToken).exp * 1000),
    );
    return { accessToken, refreshToken };
  },
};
