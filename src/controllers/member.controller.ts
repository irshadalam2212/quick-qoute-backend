import type { ParamsDictionary } from "express-serve-static-core";
import type { MembershipRole, MembershipStatus } from "@prisma/client";
import { ApiResponse } from "../utils/apiresponse.js";
import { asyncHandler } from "../utils/asynchandler.js";
import { getAuthUser } from "../utils/auth.js";
import { memberService } from "../services/member.service.js";
import { sendSession } from "./auth.controller.js";

export const listMembers = asyncHandler(async (req, res) => {
  const members = await memberService.list(getAuthUser(req).organizationId);
  return res.status(200).json(new ApiResponse(200, members, "Members fetched"));
});

export const updateMember = asyncHandler<
  { userId: string },
  { role?: MembershipRole; status?: MembershipStatus }
>(async (req, res) => {
  const result = await memberService.update(
    getAuthUser(req),
    Number(req.params.userId),
    { role: req.body.role, status: req.body.status },
    req.ip,
  );
  return res.status(200).json(new ApiResponse(200, result, "Member updated"));
});

export const listInvitations = asyncHandler(async (req, res) => {
  const invitations = await memberService.listInvitations(getAuthUser(req).organizationId);
  return res.status(200).json(new ApiResponse(200, invitations, "Invitations fetched"));
});

export const createInvitation = asyncHandler<
  ParamsDictionary,
  { email: string; role: MembershipRole }
>(async (req, res) => {
  const invitation = await memberService.invite(
    getAuthUser(req),
    req.body.email,
    req.body.role,
    req.ip,
  );
  return res.status(201).json(new ApiResponse(201, invitation, "Invitation created"));
});

export const revokeInvitation = asyncHandler<{ invitationId: string }>(async (req, res) => {
  await memberService.revokeInvitation(getAuthUser(req), Number(req.params.invitationId), req.ip);
  return res.status(200).json(new ApiResponse(200, null, "Invitation revoked"));
});

export const previewInvitation = asyncHandler<{ token: string }>(async (req, res) => {
  const preview = await memberService.previewInvitation(req.params.token);
  return res.status(200).json(new ApiResponse(200, preview, "Invitation found"));
});

export const acceptInvitation = asyncHandler<
  ParamsDictionary,
  { token: string; name: string; password: string }
>(async (req, res) => {
  const session = await memberService.acceptInvitation(
    req.body.token,
    req.body.name,
    req.body.password,
    req.ip,
  );
  return sendSession(res, 201, session, "Invitation accepted");
});
