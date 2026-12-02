import type { UploadApiResponse } from "cloudinary";
import type { UpdateProfileBody } from "../types/api.js";
import type { UploadedFields } from "../middleware/multer.middleware.js";
import { ApiError } from "../utils/apierror.js";
import {
  deleteCloudinaryUrls,
  deleteFromCloudinary,
  uploadToCloudinary,
} from "../utils/cloudinary.js";
import { optionalText } from "../utils/text.js";
import { userRepository } from "../repositories/user.repository.js";

const ORG_FIELDS = [
  "companyName",
  "mobileNumber",
  "alternateMobile",
  "website",
  "gstNumber",
  "panNumber",
  "services",
  "address",
  "defaultTerms",
  "bankAccountName",
  "bankName",
  "bankAccountNumber",
  "bankIfsc",
] as const;

export const userService = {
  async getProfile(userId: number, organizationId: number) {
    const user = await userRepository.findProfile(userId, organizationId);
    if (!user) throw new ApiError(404, "User not found.");
    return user;
  },

  async listUsers(organizationId: number, role: string) {
    if (role !== "ADMIN")
      throw new ApiError(403, "You are not allowed to view users.");
    return userRepository.findUsers(organizationId);
  },

  async updateProfile(
    userId: number,
    organizationId: number,
    isAdmin: boolean,
    body: UpdateProfileBody,
    files?: UploadedFields,
  ) {
    const logoFile = files?.logo?.[0];
    const signatureFile = files?.signature?.[0];

    const current = await userRepository.findProfile(userId, organizationId);
    if (!current) throw new ApiError(404, "User not found.");

    const validityDays =
      body.quotationValidityDays === undefined || String(body.quotationValidityDays).trim() === ""
        ? undefined
        : Number(body.quotationValidityDays);

    // Company details and branding are shared by the whole workspace. The profile form
    // always posts every field, so only genuine changes count as editing them.
    const touchesWorkspace =
      Boolean(logoFile || signatureFile) ||
      (validityDays !== undefined && validityDays !== current.quotationValidityDays) ||
      ORG_FIELDS.some(
        (field) =>
          body[field] !== undefined &&
          (optionalText(body[field]) ?? null) !== (current[field] ?? null),
      );
    if (touchesWorkspace && !isAdmin)
      throw new ApiError(403, "Only workspace admins can change company details.");

    const uploaded: UploadApiResponse[] = [];
    const track = async (
      buffer: Buffer | undefined,
      folder: string,
    ): Promise<UploadApiResponse | undefined> => {
      if (!buffer) return undefined;
      const result = await uploadToCloudinary(buffer, folder);
      uploaded.push(result);
      return result;
    };

    try {
      const [logo, signature] = await Promise.all([
        track(logoFile?.buffer, "quickquote/organizations/logos"),
        track(signatureFile?.buffer, "quickquote/organizations/signatures"),
      ]);

      const orgUpdates = isAdmin
        ? {
            ...Object.fromEntries(
              ORG_FIELDS.filter((field) => body[field] !== undefined).map((field) => [
                field,
                optionalText(body[field]),
              ]),
            ),
            // A blank validity keeps the current value; the column cannot be empty.
            ...(validityDays !== undefined && { quotationValidityDays: validityDays }),
          }
        : {};

      await userRepository.updateProfile({
        userId,
        organizationId,
        ...(body.name !== undefined && { name: body.name.trim() }),
        ...orgUpdates,
      });
      if (logo || signature) {
        await userRepository.updateOrganizationImages(organizationId, {
          ...(logo && { logoUrl: logo.secure_url }),
          ...(signature && { signatureUrl: signature.secure_url }),
        });
        // The replaced images are now unreferenced.
        await deleteCloudinaryUrls([
          logo ? current.logo : null,
          signature ? current.signature : null,
        ]);
      }
    } catch (error) {
      // Nothing references these uploads if the update failed.
      await deleteFromCloudinary(uploaded);
      throw error;
    }
    return userRepository.findProfile(userId, organizationId);
  },
};
