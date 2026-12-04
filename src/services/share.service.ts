import { createHash, randomBytes } from "node:crypto";
import type { SafeUser } from "../types/user.js";
import { ApiError } from "../utils/apierror.js";
import { recordAudit } from "../utils/audit.js";
import { optionalText } from "../utils/text.js";
import { shareRepository } from "../repositories/share.repository.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_LINK_DAYS = 30;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const GONE = "This link is no longer valid. Ask the sender for a new one.";

const num = (value: unknown) => (value == null ? 0 : Number(value));

export const shareService = {
  async create(actor: SafeUser, quotationId: number) {
    const quotation = await shareRepository.findQuotation(quotationId, actor.organizationId);
    if (!quotation) throw new ApiError(404, "Quotation not found");
    if (!["DRAFT", "SENT", "VIEWED"].includes(quotation.status))
      throw new ApiError(409, `A ${quotation.status.toLowerCase()} quotation cannot be sent to a customer.`);

    // The link stops working the day after the quotation's validity ends.
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    let expiresAt = new Date(Date.now() + DEFAULT_LINK_DAYS * DAY_MS);
    if (quotation.validUntil) {
      if (quotation.validUntil.getTime() < today.getTime())
        throw new ApiError(409, "This quotation has expired. Extend its valid-until date before sending it.");
      expiresAt = new Date(quotation.validUntil.getTime() + DAY_MS);
    }

    const token = randomBytes(32).toString("base64url");
    const share = await shareRepository.createShare({
      quotationId,
      actorUserId: actor.id,
      tokenHash: hashToken(token),
      expiresAt,
    });
    // The raw token is returned once; only its hash is stored.
    return { id: share.id, token, expiresAt: share.expiresAt };
  },

  async list(organizationId: number, quotationId: number) {
    if (!(await shareRepository.findQuotation(quotationId, organizationId)))
      throw new ApiError(404, "Quotation not found");
    const now = Date.now();
    const shares = await shareRepository.listShares(quotationId);
    return shares.map((share) => ({
      ...share,
      active: share.response === "PENDING" && (!share.expiresAt || share.expiresAt.getTime() > now),
    }));
  },

  async revoke(organizationId: number, quotationId: number, shareId: number) {
    if (!(await shareRepository.findQuotation(quotationId, organizationId)))
      throw new ApiError(404, "Quotation not found");
    if (!(await shareRepository.revokeShare(quotationId, shareId)))
      throw new ApiError(404, "Active link not found");
  },

  /** Loads a share and rejects links that are unknown, expired, revoked or outdated. */
  async loadUsable(token: string) {
    const share = await shareRepository.findByHash(hashToken(token));
    if (!share) throw new ApiError(404, GONE);
    if (share.expiresAt && share.expiresAt.getTime() <= Date.now()) throw new ApiError(410, GONE);
    // A suspended workspace must not keep serving customer links.
    if (share.quotation.organization.status !== "ACTIVE") throw new ApiError(410, GONE);
    if (await shareRepository.editedSince(share.quotationId, share.createdAt))
      throw new ApiError(410, "This quotation was revised after it was sent. Ask the sender for the latest link.");
    return share;
  },

  /** What a customer sees: the document and the sender's branding, with no internal identifiers. */
  async publicView(token: string) {
    const share = await this.loadUsable(token);
    const q = share.quotation;
    await shareRepository.recordView(share.id, q.id, share.firstViewedAt !== null);

    const org = q.organization;
    const settings = org.settings;
    return {
      quotationNo: q.quotationNo,
      status: q.status,
      issueDate: q.issueDate,
      validUntil: q.validUntil,
      response: share.response,
      respondedAt: share.respondedAt,
      // A customer can only answer while the quotation is still open.
      canRespond: share.response === "PENDING" && (q.status === "SENT" || q.status === "VIEWED"),
      company: {
        name: settings?.companyName ?? org.name,
        address: settings?.address ?? null,
        phone: settings?.phone ?? null,
        alternatePhone: settings?.alternatePhone ?? null,
        email: settings?.email ?? null,
        website: settings?.website ?? null,
        gstNumber: settings?.gstNumber ?? null,
        panNumber: settings?.panNumber ?? null,
        logo: settings?.logoUrl ?? null,
        signature: settings?.signatureUrl ?? null,
        bank: {
          accountName: settings?.bankAccountName ?? null,
          bankName: settings?.bankName ?? null,
          accountNumber: settings?.bankAccountNumber ?? null,
          ifsc: settings?.bankIfsc ?? null,
        },
      },
      clientName: q.customerNameSnapshot,
      projectName: q.projectNameSnapshot,
      address: q.siteAddressSnapshot ?? q.billingAddressSnapshot,
      instructions: q.notes,
      terms: q.termsSnapshot,
      items: q.items.map((item) => ({
        description: item.description,
        pricingMode: item.pricingMode,
        unitName: item.unitNameSnapshot,
        quantity: num(item.quantity),
        price: num(item.unitPrice),
        taxRate: num(item.taxRate),
        total: num(item.lineTotal),
      })),
      subtotal: num(q.subtotal),
      taxRate: num(q.taxRate),
      taxAmount: num(q.taxAmount),
      discount: num(q.discountAmount),
      grandTotal: num(q.total),
    };
  },

  async publicRespond(
    token: string,
    response: "ACCEPTED" | "REJECTED",
    respondentName: string,
    note: string | undefined,
    ip?: string,
  ) {
    const share = await this.loadUsable(token);
    const q = share.quotation;
    if (share.response !== "PENDING") throw new ApiError(409, "This quotation has already been answered.");
    if (q.status !== "SENT" && q.status !== "VIEWED")
      throw new ApiError(409, "This quotation can no longer be answered.");

    await shareRepository.respond({
      shareId: share.id,
      quotationId: q.id,
      response,
      note: optionalText(note) ?? null,
      respondentName: respondentName.trim(),
      ip,
    });
    await recordAudit({
      organizationId: q.organizationId,
      action: `quotation.${response.toLowerCase()}_by_customer`,
      entityType: "Quotation",
      entityId: q.id,
      metadata: { respondentName: respondentName.trim(), quotationNo: q.quotationNo },
      ipAddress: ip,
    });
    return { response, quotationNo: q.quotationNo };
  },
};
