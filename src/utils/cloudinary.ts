import type { UploadApiResponse } from "cloudinary";
import cloudinary from "../config/cloudinary.js";
import { env } from "../config/env.js";
import { ApiError } from "./apierror.js";

const UPLOAD_TIMEOUT_MS = 20_000;

const assertConfigured = () => {
  if (!env.CLOUDINARY_CLOUD_NAME || !env.CLOUDINARY_API_KEY || !env.CLOUDINARY_API_SECRET)
    throw new ApiError(503, "Image uploads are not configured.");
};

export const uploadToCloudinary = (
  fileBuffer: Buffer,
  folder: string,
): Promise<UploadApiResponse> => {
  assertConfigured();
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
        timeout: UPLOAD_TIMEOUT_MS,
      },
      (error, result) => {
        if (error || !result) {
          reject(error ?? new Error("Cloudinary upload returned no result"));
        } else {
          resolve(result);
        }
      },
    );

    uploadStream.end(fileBuffer);
  });
};

const destroyPublicIds = async (publicIds: string[]): Promise<void> => {
  const results = await Promise.allSettled(
    publicIds.map((id) => cloudinary.uploader.destroy(id, { resource_type: "image" })),
  );
  results.forEach((result, index) => {
    if (result.status === "rejected")
      console.error(`Failed to delete Cloudinary image ${publicIds[index]}:`, result.reason);
  });
};

/**
 * Best-effort removal of uploads that ended up unused. Failures are logged
 * rather than thrown so they never mask the error that triggered the cleanup.
 */
export const deleteFromCloudinary = async (
  uploads: UploadApiResponse[],
): Promise<void> => {
  if (uploads.length === 0) return;
  await destroyPublicIds(uploads.map((upload) => upload.public_id));
};

const DELIVERY_URL =
  /^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/(?:v\d+\/)?(quickquote\/.+?)(?:\.[a-z0-9]+)?$/i;

/** Extracts the public id from a Cloudinary delivery URL (ignores URLs from other hosts). */
const publicIdFromUrl = (url: string): string | null => DELIVERY_URL.exec(url)?.[1] ?? null;

/** Best-effort removal of images that were replaced and are no longer referenced. */
export const deleteCloudinaryUrls = async (
  urls: Array<string | null | undefined>,
): Promise<void> => {
  const ids = urls
    .map((url) => (url ? publicIdFromUrl(url) : null))
    .filter((id): id is string => id !== null);
  if (ids.length > 0) await destroyPublicIds(ids);
};
