import { Router } from "express";
import { requirePermission, verifyJWT } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validator.middleware.js";
import {
  createInvitation,
  listInvitations,
  listMembers,
  revokeInvitation,
  updateMember,
} from "../controllers/member.controller.js";
import {
  idParam,
  inviteValidator,
  memberUpdateValidator,
} from "../validators/index.js";

const router = Router();

router.use(verifyJWT, requirePermission("members:manage"));

router.route("/").get(listMembers);
// Registered before "/:userId" so "invitations" is not read as a user id.
router.route("/invitations")
  .get(listInvitations)
  .post(inviteValidator(), validate, createInvitation);
router.route("/invitations/:invitationId")
  .delete(idParam("invitationId"), validate, revokeInvitation);
router.route("/:userId")
  .patch(idParam("userId"), memberUpdateValidator(), validate, updateMember);

export default router;
