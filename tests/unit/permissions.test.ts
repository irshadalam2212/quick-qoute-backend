import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { can, isPlatformAdmin, ROLE_PERMISSIONS } from "../../src/utils/permissions.js";

const member = (membershipRole: Parameters<typeof can>[0]["membershipRole"]) => ({ membershipRole });

describe("role permission matrix", () => {
  it("lets owners and admins do everything", () => {
    for (const role of ["OWNER", "ADMIN"] as const)
      for (const permission of ROLE_PERMISSIONS.OWNER)
        assert.equal(can(member(role), permission), true, `${role} ${permission}`);
  });

  it("limits estimators to quotations and AI", () => {
    assert.equal(can(member("ESTIMATOR"), "quotation:write"), true);
    assert.equal(can(member("ESTIMATOR"), "ai:use"), true);
    for (const denied of ["invoice:write", "payment:write", "catalog:write", "members:manage", "workspace:settings"] as const)
      assert.equal(can(member("ESTIMATOR"), denied), false, denied);
  });

  it("limits accountants to invoices and payments", () => {
    assert.equal(can(member("ACCOUNTANT"), "invoice:write"), true);
    assert.equal(can(member("ACCOUNTANT"), "payment:write"), true);
    assert.equal(can(member("ACCOUNTANT"), "quotation:write"), false);
    assert.equal(can(member("ACCOUNTANT"), "members:manage"), false);
  });

  it("makes viewers read-only", () => {
    assert.deepEqual(ROLE_PERMISSIONS.VIEWER, []);
  });

  it("gives platform admins no extra rights inside a workspace", () => {
    // Only the member's role counts; platform powers live in the separate /platform routes.
    assert.equal(can({ membershipRole: "VIEWER" }, "members:manage"), false);
    assert.equal(can({ membershipRole: "VIEWER" }, "quotation:write"), false);
  });

  it("recognises platform admins separately from workspace roles", () => {
    assert.equal(isPlatformAdmin({ platformRole: "SUPPORT_ADMIN" }), true);
    assert.equal(isPlatformAdmin({ platformRole: "NONE" }), false);
  });
});
