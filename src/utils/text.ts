/**
 * Trims optional form text, storing blank values as null. Multipart form posts turn
 * newlines into CRLF, so line endings are normalised to LF before saving.
 */
export const optionalText = (value: string | null | undefined) =>
  value == null ? value : value.replace(/\r\n?/g, "\n").trim() || null;
