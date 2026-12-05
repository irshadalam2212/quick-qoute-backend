// Integration tests: boots the real Express app in-process against DATABASE_URL.
// They create throwaway accounts (qqtest-*@example.invalid) and delete them afterwards.
// Run with: npm run test:integration   (needs a migrated database with units seeded)
import "dotenv/config";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";

const { default: app } = await import("../../src/app.js");
const { default: prisma } = await import("../../src/lib/prisma.js");
const { authService } = await import("../../src/services/auth.service.js");

const stamp = Date.now();
const PASSWORD = "Passw0rdTest";
const server = app.listen(0);
const BASE = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
const createdUserIds = new Set<number>();
const createdOrgIds = new Set<number>();

interface Result {
  status: number;
  json: any;
  /** Raw Set-Cookie header values. */
  setCookies: string[];
}

/** Pulls the refresh token cookie (value and attributes) out of a response. */
const refreshCookie = (result: Result) => {
  const raw = result.setCookies.find((cookie) => cookie.startsWith("refreshToken=") && !cookie.startsWith("refreshToken=;"));
  return raw ? { raw, value: raw.split(";")[0]!.slice("refreshToken=".length) } : null;
}

const call = async (
  method: string,
  path: string,
  options: { token?: string; body?: unknown; form?: FormData; cookie?: string; origin?: string } = {},
): Promise<Result> => {
  const res = await fetch(`${BASE}/${path}`, {
    method,
    headers: {
      ...(options.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.cookie ? { Cookie: options.cookie } : {}),
      ...(options.origin ? { Origin: options.origin } : {}),
    },
    body: options.form ?? (options.body !== undefined ? JSON.stringify(options.body) : undefined),
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    // empty body
  }
  return { status: res.status, json, setCookies: res.headers.getSetCookie() };
};

const decode = (jwt: string) => JSON.parse(Buffer.from(jwt.split(".")[1]!, "base64url").toString());
const track = (token: string) => {
  const payload = decode(token);
  createdUserIds.add(payload.id);
  createdOrgIds.add(payload.organizationId);
};

const registerAndLogin = async (tag: string) => {
  const email = `qqtest-${tag}-${stamp}@example.invalid`;
  // Created via the service so the suite is not throttled by the per-IP registration limit
  // (the HTTP register route itself is covered by the rate-limit unit of the e2e script).
  await authService.register({
    name: `QQTEST ${tag}`,
    email,
    password: PASSWORD,
    companyName: `QQTEST ${tag} ${stamp}`,
  });
  // Service-level login: the HTTP login route is covered by the cookie test below, and
  // going through it here would use up the per-IP login limit.
  const session = await authService.login(email, PASSWORD);
  track(session.accessToken);
  return { email, accessToken: session.accessToken, refreshCookie: session.refreshToken };
};

/** Invites `email` with `role` as `inviter` and accepts the invitation. */
const joinAs = async (inviterToken: string, tag: string, role: string) => {
  const email = `qqtest-${tag}-${stamp}@example.invalid`;
  const invite = await call("POST", "members/invitations", { token: inviterToken, body: { email, role } });
  assert.equal(invite.status, 201, JSON.stringify(invite.json));
  const accepted = await call("POST", "auth/accept-invitation", {
    body: { token: invite.json.data.token, name: `QQTEST ${tag}`, password: PASSWORD },
  });
  assert.equal(accepted.status, 201, JSON.stringify(accepted.json));
  track(accepted.json.data.accessToken);
  return { email, token: accepted.json.data.accessToken as string, userId: decode(accepted.json.data.accessToken).id as number };
};

let unitId = 1;
const line = (over: Record<string, unknown> = {}) => ({
  description: "Providing and fixing vitrified tiles",
  unitId,
  quantity: 10,
  price: 100,
  taxRate: 0,
  total: 1,
  ...over,
});
const quotationBody = (over: Record<string, unknown> = {}) => ({
  clientName: "Ravi Kumar",
  address: "12 MG Road",
  quotation: [line()],
  subtotal: 1,
  grandTotal: 1,
  ...over,
});

before(async () => {
  const units = await call("GET", "uom");
  assert.ok(units.json?.data?.length > 0, "database needs seeded units (npm run seed)");
  unitId = units.json.data[0].id;
});

after(async () => {
  server.close();
  const orgIds = [...createdOrgIds];
  const userIds = [...createdUserIds];
  // Only ever delete the throwaway accounts this run created.
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true } });
  const safe = users.filter((u) => /^qqtest-.*@example\.invalid$/.test(u.email) || /^guest-[0-9a-f]{12}@guest\.quickquote\.local$/.test(u.email));
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: safe.map((u) => u.id) } } });
  await prisma.$disconnect();
});

describe("tenant isolation", () => {
  it("never shows one workspace's records to another", async () => {
    const a = await registerAndLogin("iso-a");
    const b = await registerAndLogin("iso-b");

    const created = await call("POST", "quotations", { token: a.accessToken, body: quotationBody() });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    const quotation = (await call("GET", "quotations", { token: a.accessToken })).json.data[0];

    assert.equal((await call("GET", "quotations", { token: b.accessToken })).json.data.length, 0);
    assert.equal((await call("GET", `quotations/${quotation.id}`, { token: b.accessToken })).status, 404);
    assert.equal((await call("PUT", `quotations/${quotation.id}`, { token: b.accessToken, body: quotationBody() })).status, 404);
    assert.equal((await call("DELETE", `quotations/${quotation.id}`, { token: b.accessToken })).status, 404);

    // B cannot raise an invoice from A's quotation or point an item at A's category.
    const invoice = await call("POST", "invoices", {
      token: b.accessToken,
      body: { clientName: "x", address: "y", quotationId: quotation.id, items: [line()] },
    });
    assert.equal(invoice.status, 404);
    const categoriesA = (await call("GET", "categories", { token: a.accessToken })).json.data;
    const item = await call("POST", "items", {
      token: b.accessToken,
      body: { categoryId: categoriesA[0].id, unitId, baseRate: 10, description: "stolen category" },
    });
    assert.equal(item.status, 400);

    // Tenant boundaries also cover the team list.
    const membersB = (await call("GET", "members", { token: b.accessToken })).json.data;
    assert.ok(membersB.every((m: { email: string }) => !m.email.includes("iso-a")));
  });
});

describe("roles and team management", () => {
  let owner: { accessToken: string };
  let admin: { token: string; userId: number };
  let estimator: { token: string; userId: number };
  let accountant: { token: string; userId: number };
  let viewer: { token: string; userId: number };
  let quotationId: number;

  before(async () => {
    owner = await registerAndLogin("roles-owner");
    admin = await joinAs(owner.accessToken, "roles-admin", "ADMIN");
    estimator = await joinAs(owner.accessToken, "roles-est", "ESTIMATOR");
    accountant = await joinAs(owner.accessToken, "roles-acc", "ACCOUNTANT");
    viewer = await joinAs(owner.accessToken, "roles-view", "VIEWER");
  });

  it("lets every role read workspace data", async () => {
    for (const who of [estimator, accountant, viewer]) {
      for (const path of ["quotations", "invoices", "payments", "items", "categories", "metrics", "profile"])
        assert.equal((await call("GET", path, { token: who.token })).status, 200, path);
    }
  });

  it("keeps viewers read-only", async () => {
    const t = viewer.token;
    assert.equal((await call("POST", "quotations", { token: t, body: quotationBody() })).status, 403);
    assert.equal((await call("POST", "invoices", { token: t, body: { clientName: "x", address: "y", items: [line()] } })).status, 403);
    assert.equal((await call("POST", "payments", { token: t, body: { invoiceId: 1, amount: 1, date: "2026-01-01", method: "CASH" } })).status, 403);
    assert.equal((await call("POST", "items", { token: t, body: { categoryId: 1, unitId, baseRate: 1, description: "x" } })).status, 403);
    assert.equal((await call("POST", "generate", { token: t, body: { prompt: "tiles" } })).status, 403);
    assert.equal((await call("GET", "members", { token: t })).status, 403);
  });

  it("lets estimators manage quotations but not invoices or the catalog", async () => {
    const created = await call("POST", "quotations", { token: estimator.token, body: quotationBody() });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    quotationId = (await call("GET", "quotations", { token: estimator.token })).json.data[0].id;
    assert.equal((await call("PUT", `quotations/${quotationId}`, { token: estimator.token, body: quotationBody({ clientName: "Edited" }) })).status, 200);
    assert.equal((await call("POST", "invoices", { token: estimator.token, body: { clientName: "x", address: "y", items: [line()] } })).status, 403);
    assert.equal((await call("POST", "items", { token: estimator.token, body: { categoryId: 1, unitId, baseRate: 1, description: "x" } })).status, 403);
  });

  it("lets accountants manage invoices and payments but not quotations", async () => {
    assert.equal((await call("POST", "quotations", { token: accountant.token, body: quotationBody() })).status, 403);
    assert.equal((await call("DELETE", `quotations/${quotationId}`, { token: accountant.token })).status, 403);
    const invoice = await call("POST", "invoices", {
      token: accountant.token,
      body: { clientName: "Ravi", address: "y", quotationId, items: [line()] },
    });
    assert.equal(invoice.status, 201, JSON.stringify(invoice.json));
    const payment = await call("POST", "payments", {
      token: accountant.token,
      body: { invoiceId: invoice.json.data.id, amount: 400, date: "2026-12-01", method: "upi" },
    });
    assert.equal(payment.status, 201, JSON.stringify(payment.json));
    const tooMuch = await call("POST", "payments", {
      token: accountant.token,
      body: { invoiceId: invoice.json.data.id, amount: 700, date: "2026-12-01", method: "CASH" },
    });
    assert.equal(tooMuch.status, 400);
  });

  it("limits who can manage the team", async () => {
    // Members cannot invite or change anyone.
    for (const who of [estimator, accountant, viewer])
      assert.equal((await call("POST", "members/invitations", { token: who.token, body: { email: `x-${stamp}@example.invalid`, role: "VIEWER" } })).status, 403);

    const ownerId = decode(owner.accessToken).id;
    // Nobody can modify the owner or themselves.
    assert.equal((await call("PATCH", `members/${ownerId}`, { token: admin.token, body: { status: "SUSPENDED" } })).status, 403);
    assert.equal((await call("PATCH", `members/${admin.userId}`, { token: admin.token, body: { role: "VIEWER" } })).status, 400);
    // Admins cannot create or change admins; owners can.
    const adminInvite = await call("POST", "members/invitations", { token: admin.token, body: { email: `adm2-${stamp}@example.invalid`, role: "ADMIN" } });
    assert.equal(adminInvite.status, 403);
    assert.equal((await call("PATCH", `members/${estimator.userId}`, { token: admin.token, body: { role: "ADMIN" } })).status, 403);
    // Roles cannot be set to OWNER.
    assert.equal((await call("PATCH", `members/${viewer.userId}`, { token: owner.accessToken, body: { role: "OWNER" } })).status, 422);
    // Admins can manage the other roles, and the change takes effect immediately.
    const promoted = await call("PATCH", `members/${viewer.userId}`, { token: admin.token, body: { role: "ESTIMATOR" } });
    assert.equal(promoted.status, 200, JSON.stringify(promoted.json));
    assert.equal((await call("POST", "quotations", { token: viewer.token, body: quotationBody() })).status, 201);
  });

  it("locks out suspended members right away and restores them", async () => {
    assert.equal((await call("PATCH", `members/${estimator.userId}`, { token: admin.token, body: { status: "SUSPENDED" } })).status, 200);
    assert.equal((await call("GET", "quotations", { token: estimator.token })).status, 401);
    assert.equal((await call("PATCH", `members/${estimator.userId}`, { token: owner.accessToken, body: { status: "ACTIVE" } })).status, 200);
    assert.equal((await call("GET", "quotations", { token: estimator.token })).status, 200);
  });

  it("records team changes in the audit log", async () => {
    const orgId = decode(owner.accessToken).organizationId;
    const actions = (await prisma.auditLog.findMany({ where: { organizationId: orgId } })).map((e) => e.action);
    for (const expected of ["member.invited", "member.joined", "member.role_changed", "member.suspended"])
      assert.ok(actions.includes(expected), `missing audit action ${expected}`);
  });

  it("validates invitations: single use, revocable, no existing accounts", async () => {
    const email = `qqtest-once-${stamp}@example.invalid`;
    const invite = await call("POST", "members/invitations", { token: owner.accessToken, body: { email, role: "VIEWER" } });
    const token = invite.json.data.token as string;
    const preview = await call("GET", `auth/invitations/${token}`);
    assert.equal(preview.status, 200);
    assert.equal(preview.json.data.email, email);

    const first = await call("POST", "auth/accept-invitation", { body: { token, name: "Once", password: PASSWORD } });
    assert.equal(first.status, 201);
    track(first.json.data.accessToken);
    const second = await call("POST", "auth/accept-invitation", { body: { token, name: "Twice", password: PASSWORD } });
    assert.equal(second.status, 404);

    // Inviting someone who already has an account is refused (sessions are single-workspace).
    const existing = await call("POST", "members/invitations", { token: owner.accessToken, body: { email, role: "VIEWER" } });
    assert.equal(existing.status, 409);

    const revoked = await call("POST", "members/invitations", { token: owner.accessToken, body: { email: `rev-${stamp}@example.invalid`, role: "VIEWER" } });
    assert.equal((await call("DELETE", `members/invitations/${revoked.json.data.id}`, { token: owner.accessToken })).status, 200);
    assert.equal((await call("GET", `auth/invitations/${revoked.json.data.token}`)).status, 404);
  });

  it("only lets admins change company details", async () => {
    const form = new FormData();
    form.set("name", "QQTEST roles-est");
    form.set("companyName", "Hijacked Co");
    assert.equal((await call("PUT", "profile", { token: accountant.token, form })).status, 403);

    // Unchanged company fields (the form always posts them) must not block a name change.
    const profile = (await call("GET", "profile", { token: accountant.token })).json.data;
    const nameOnly = new FormData();
    nameOnly.set("name", "Renamed Accountant");
    nameOnly.set("companyName", profile.companyName ?? "");
    assert.equal((await call("PUT", "profile", { token: accountant.token, form: nameOnly })).status, 200);
  });
});

describe("financial correctness", () => {
  let token: string;
  before(async () => {
    token = (await registerAndLogin("money")).accessToken;
  });

  it("ignores client-supplied totals and stores fractional quantities", async () => {
    const created = await call("POST", "quotations", {
      token,
      body: quotationBody({
        quotation: [line({ quantity: 12.5, price: 80, taxRate: 0 }), line({ quantity: 3, price: 10.5, taxRate: 0 })],
        subtotal: 1,
        taxAmount: 1,
        grandTotal: 1,
        discount: 31.5,
        taxRate: 10,
      }),
    });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    const stored = (await call("GET", "quotations", { token })).json.data[0];
    // 12.5*80 = 1000, 3*10.5 = 31.5 -> 1031.5; GST 10% = 103.15; minus 31.5 discount
    assert.equal(stored.subtotal, 1031.5);
    assert.equal(stored.taxAmount, 103.15);
    assert.equal(stored.grandTotal, 1103.15);
    assert.equal(stored.items[0].quantity, 12.5);
  });

  it("rejects bad money input", async () => {
    const bad = (over: Record<string, unknown>) => call("POST", "quotations", { token, body: quotationBody(over) });
    assert.equal((await bad({ quotation: [line({ quantity: 0 })] })).status, 422);
    assert.equal((await bad({ quotation: [line({ price: -5 })] })).status, 422);
    assert.equal((await bad({ quotation: [line({ unitId: 99999999 })] })).status, 400);
    assert.equal((await bad({ discount: 99999 })).status, 400);
    assert.equal((await bad({ taxRate: 150 })).status, 422);
    assert.equal((await bad({ quotation: [] })).status, 422);
  });

  it("refuses GST on both the lines and the document", async () => {
    const both = await call("POST", "quotations", {
      token,
      body: quotationBody({ quotation: [line({ taxRate: 18 })], taxRate: 5 }),
    });
    assert.equal(both.status, 400);
    assert.match(both.json.message, /either on each line or on the whole document/);
    assert.equal((await call("POST", "quotations", { token, body: quotationBody({ quotation: [line({ taxRate: 18 })] }) })).status, 201);
  });
});

describe("sessions", () => {
  it("keeps the refresh token in an HttpOnly cookie, never in the response body", async () => {
    const email = `qqtest-cookie-${stamp}@example.invalid`;
    await authService.register({ name: "QQTEST cookie", email, password: PASSWORD, companyName: `QQTEST cookie ${stamp}` });
    const login = await call("POST", "auth/login", { body: { email, password: PASSWORD } });
    assert.equal(login.status, 200);
    track(login.json.data.accessToken);

    // The body carries only the short-lived access token.
    assert.deepEqual(Object.keys(login.json.data), ["accessToken"]);
    const cookie = refreshCookie(login);
    assert.ok(cookie, "refresh cookie was not set");
    assert.match(cookie.raw, /HttpOnly/i);
    assert.match(cookie.raw, /Path=\/api\/v1\/auth/);
    assert.match(cookie.raw, /SameSite=Lax/i);
    assert.match(cookie.raw, /Expires=/i);
    // No access-token cookie any more: it would be sent automatically on every request.
    assert.ok(!login.setCookies.some((c) => c.startsWith("accessToken=") && !c.startsWith("accessToken=;")));
    assert.equal(login.json.data.refreshToken, undefined);
  });

  it("only accepts the access token from the Authorization header", async () => {
    const user = await registerAndLogin("bearer");
    assert.equal((await call("GET", "profile", { cookie: `accessToken=${user.accessToken}` })).status, 401);
    assert.equal((await call("GET", "profile", { token: user.accessToken })).status, 200);
  });

  it("rotates the refresh cookie and rejects replays", async () => {
    const user = await registerAndLogin("session");
    const refreshed = await call("POST", "auth/refresh-token", { cookie: `refreshToken=${user.refreshCookie}` });
    assert.equal(refreshed.status, 200, JSON.stringify(refreshed.json));
    assert.ok(refreshed.json.data.accessToken);
    const next = refreshCookie(refreshed);
    assert.ok(next && next.value !== user.refreshCookie, "refresh cookie was not rotated");
    assert.equal((await call("GET", "profile", { token: refreshed.json.data.accessToken })).status, 200);

    // The old cookie is dead (and the response tells the browser to drop it).
    const replay = await call("POST", "auth/refresh-token", { cookie: `refreshToken=${user.refreshCookie}` });
    assert.equal(replay.status, 401);
    assert.ok(replay.setCookies.some((c) => c.startsWith("refreshToken=;")), "rejected cookie was not cleared");
    // The new one still works.
    assert.equal((await call("POST", "auth/refresh-token", { cookie: `refreshToken=${next.value}` })).status, 200);
  });

  it("does not accept tokens from the body and keeps token types separate", async () => {
    const user = await registerAndLogin("types");
    assert.equal((await call("POST", "auth/refresh-token", { body: { refreshToken: user.refreshCookie } })).status, 401);
    assert.equal((await call("POST", "auth/refresh-token")).status, 401);
    assert.equal((await call("GET", "profile", { token: user.refreshCookie })).status, 401);
    assert.equal((await call("POST", "auth/refresh-token", { cookie: `refreshToken=${user.accessToken}` })).status, 401);
  });

  it("ends the session when an old refresh token is replayed after the grace period", async () => {
    const user = await registerAndLogin("reuse");
    const userId = decode(user.accessToken).id as number;
    const orgId = decode(user.accessToken).organizationId as number;
    const first = `refreshToken=${user.refreshCookie}`;

    const rotated = await call("POST", "auth/refresh-token", { cookie: first });
    assert.equal(rotated.status, 200);
    const second = `refreshToken=${refreshCookie(rotated)!.value}`;

    // Seconds later this looks like two tabs racing, so it is refused but the session survives.
    assert.equal((await call("POST", "auth/refresh-token", { cookie: first })).status, 401);
    const stillGood = await call("POST", "auth/refresh-token", { cookie: second });
    assert.equal(stillGood.status, 200, "a replay inside the grace period must not end the real session");
    const third = `refreshToken=${refreshCookie(stillGood)!.value}`;

    // Much later the same replay means someone else holds an old copy: end the whole session.
    await prisma.authSession.updateMany({ where: { userId }, data: { lastUsedAt: new Date(Date.now() - 60_000) } });
    const replay = await call("POST", "auth/refresh-token", { cookie: first });
    assert.equal(replay.status, 401);
    assert.equal((await call("POST", "auth/refresh-token", { cookie: third })).status, 401, "the genuine holder is signed out too");

    const audit = await prisma.auditLog.findFirst({ where: { organizationId: orgId, action: "auth.refresh_token_reuse" } });
    assert.ok(audit, "the reuse was not audited");
    assert.equal(audit.actorUserId, userId);
  });

  it("does not let one session's replay affect the same person's other sessions", async () => {
    const email = `qqtest-multi-${stamp}@example.invalid`;
    await authService.register({ name: "QQTEST multi", email, password: PASSWORD, companyName: `QQTEST multi ${stamp}` });
    const laptop = await authService.login(email, PASSWORD);
    const phone = await authService.login(email, PASSWORD);
    track(laptop.accessToken);
    const laptopOld = `refreshToken=${laptop.refreshToken}`;
    const rotated = await call("POST", "auth/refresh-token", { cookie: laptopOld });
    assert.equal(rotated.status, 200);
    await prisma.authSession.updateMany({ where: { userId: decode(laptop.accessToken).id, revokedAt: null }, data: { lastUsedAt: new Date(Date.now() - 60_000) } });

    // Replaying the laptop's old token ends the laptop session only.
    assert.equal((await call("POST", "auth/refresh-token", { cookie: laptopOld })).status, 401);
    assert.equal((await call("POST", "auth/refresh-token", { cookie: `refreshToken=${refreshCookie(rotated)!.value}` })).status, 401);
    assert.equal((await call("POST", "auth/refresh-token", { cookie: `refreshToken=${phone.refreshToken}` })).status, 200);
  });

  it("refuses cookie requests from other websites", async () => {
    const user = await registerAndLogin("origin");
    const cookie = `refreshToken=${user.refreshCookie}`;
    const evil = await call("POST", "auth/refresh-token", { cookie, origin: "https://evil.example" });
    assert.equal(evil.status, 403);
    assert.equal((await call("POST", "auth/logout", { token: user.accessToken, cookie, origin: "https://evil.example" })).status, 403);
    // The blocked attempt must not have rotated or revoked anything.
    assert.equal((await call("POST", "auth/refresh-token", { cookie, origin: "http://localhost:4000" })).status, 200);
  });

  it("logout revokes the session and clears the cookie", async () => {
    const user = await registerAndLogin("logout");
    const cookie = `refreshToken=${user.refreshCookie}`;
    const out = await call("POST", "auth/logout", { token: user.accessToken, cookie });
    assert.equal(out.status, 200);
    assert.ok(out.setCookies.some((c) => c.startsWith("refreshToken=;")));
    assert.equal((await call("POST", "auth/refresh-token", { cookie })).status, 401);
  });

  it("lets concurrent refreshes with one cookie succeed only once", async () => {
    const user = await registerAndLogin("race");
    const cookie = `refreshToken=${user.refreshCookie}`;
    const results = await Promise.all([1, 2, 3].map(() => call("POST", "auth/refresh-token", { cookie })));
    assert.equal(results.filter((r) => r.status === 200).length, 1, results.map((r) => r.status).join(","));
  });

  it("reports health: liveness, and readiness with database and Redis status", async () => {
    assert.equal((await call("GET", "healthcheck")).status, 200);
    const ready = await call("GET", "healthcheck/ready");
    assert.equal(ready.status, 200, JSON.stringify(ready.json));
    assert.equal(ready.json.data.database, "ok");
    assert.ok(["ok", "unavailable", "not_configured"].includes(ready.json.data.redis));
  });

  it("gives each guest an isolated workspace", async () => {
    const one = await call("POST", "auth/guest-login");
    const two = await call("POST", "auth/guest-login");
    assert.equal(one.status, 200);
    track(one.json.data.accessToken);
    track(two.json.data.accessToken);
    await call("POST", "quotations", { token: one.json.data.accessToken, body: quotationBody() });
    assert.equal((await call("GET", "quotations", { token: two.json.data.accessToken })).json.data.length, 0);
  });
});

describe("customers, sites and flexible line items", () => {
  let owner: { accessToken: string };
  let viewer: { token: string };
  let accountant: { token: string };
  let other: { accessToken: string };
  let customerId: number;
  let projectId: number;

  before(async () => {
    owner = await registerAndLogin("party-owner");
    viewer = await joinAs(owner.accessToken, "party-view", "VIEWER");
    accountant = await joinAs(owner.accessToken, "party-acc", "ACCOUNTANT");
    other = await registerAndLogin("party-other");
  });

  it("manages customers by role and keeps them per workspace", async () => {
    const body = {
      name: "Sharma Constructions",
      type: "BUSINESS",
      email: "sharma@example.invalid",
      phone: "9876543210",
      gstNumber: "27aapfu0939f1zv",
      billingAddress: "Plot 4, Andheri East",
    };
    assert.equal((await call("POST", "customers", { token: viewer.token, body })).status, 403);
    const created = await call("POST", "customers", { token: accountant.token, body });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    customerId = created.json.data.id;
    assert.equal(created.json.data.gstNumber, "27AAPFU0939F1ZV");

    assert.equal((await call("GET", "customers", { token: viewer.token })).json.data.length, 1);
    assert.equal((await call("GET", "customers?q=sharma", { token: viewer.token })).json.data.length, 1);
    assert.equal((await call("GET", "customers?q=nomatch", { token: viewer.token })).json.data.length, 0);
    assert.equal((await call("GET", `customers/${customerId}`, { token: other.accessToken })).status, 404);
    assert.equal((await call("GET", "customers", { token: other.accessToken })).json.data.length, 0);
    assert.equal((await call("POST", "customers", { token: owner.accessToken, body: { name: "" } })).status, 422);
    assert.equal((await call("POST", "customers", { token: owner.accessToken, body: { name: "Bad GST", gstNumber: "123" } })).status, 422);
  });

  it("manages sites, scoped to a customer and unique by reference", async () => {
    const created = await call("POST", "projects", {
      token: owner.accessToken,
      body: { name: "Flat 4B", customerId, reference: "BLDG-A/W2/402", siteAddress: "Wing 2, Sunrise Heights" },
    });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    projectId = created.json.data.id;
    assert.equal(created.json.data.customer.name, "Sharma Constructions");

    const duplicate = await call("POST", "projects", { token: owner.accessToken, body: { name: "Again", reference: "BLDG-A/W2/402" } });
    assert.equal(duplicate.status, 409);
    const foreignCustomer = await call("POST", "projects", { token: other.accessToken, body: { name: "Steal", customerId } });
    assert.equal(foreignCustomer.status, 400);
    assert.equal((await call("GET", `projects?customerId=${customerId}`, { token: viewer.token })).json.data.length, 1);
    assert.equal((await call("GET", `projects/${projectId}`, { token: other.accessToken })).status, 404);
  });

  it("links quotations to a customer and site and keeps text snapshots", async () => {
    const created = await call("POST", "quotations", {
      token: owner.accessToken,
      body: { customerId, projectId, quotation: [line()] },
    });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    const quotation = (await call("GET", "quotations", { token: owner.accessToken })).json.data[0];
    assert.equal(quotation.customerId, customerId);
    assert.equal(quotation.projectId, projectId);
    assert.equal(quotation.clientName, "Sharma Constructions");
    assert.equal(quotation.projectName, "Flat 4B");
    assert.equal(quotation.address, "Wing 2, Sunrise Heights");
    assert.match(quotation.quotationNo, /^SC-/);

    // Editing the customer later must not rewrite documents already issued.
    assert.equal((await call("PUT", `customers/${customerId}`, { token: owner.accessToken, body: { name: "Sharma Group" } })).status, 200);
    const after = (await call("GET", `quotations/${quotation.id}`, { token: owner.accessToken })).json.data;
    assert.equal(after.clientName, "Sharma Constructions");

    // Another workspace cannot attach this customer, and a name is needed without one.
    const foreign = await call("POST", "quotations", { token: other.accessToken, body: { customerId, quotation: [line()] } });
    assert.equal(foreign.status, 400);
    const noCustomerNoName = await call("POST", "quotations", { token: owner.accessToken, body: { address: "x", quotation: [line()] } });
    assert.equal(noCustomerNoName.status, 422);
  });

  it("carries the customer and site onto invoices raised from a quotation", async () => {
    const quotation = (await call("GET", "quotations", { token: owner.accessToken })).json.data[0];
    const invoice = await call("POST", "invoices", {
      token: accountant.token,
      body: { quotationId: quotation.id, items: [line()] },
    });
    assert.equal(invoice.status, 201, JSON.stringify(invoice.json));
    assert.equal(invoice.json.data.customerId, customerId);
    assert.equal(invoice.json.data.projectId, projectId);
    assert.equal(invoice.json.data.clientName, "Sharma Constructions");
  });

  it("refuses to delete customers and sites that documents still use", async () => {
    assert.equal((await call("DELETE", `customers/${customerId}`, { token: owner.accessToken })).status, 409);
    assert.equal((await call("DELETE", `projects/${projectId}`, { token: owner.accessToken })).status, 409);
    const unused = await call("POST", "customers", { token: owner.accessToken, body: { name: "Temp" } });
    assert.equal((await call("DELETE", `customers/${unused.json.data.id}`, { token: owner.accessToken })).status, 200);
    assert.equal((await call("PUT", `customers/${customerId}`, { token: owner.accessToken, body: { isActive: false } })).status, 200);
    assert.equal((await call("GET", "customers", { token: owner.accessToken })).json.data.length, 0);
  });

  it("supports lump-sum lines without quantity or unit, mixed with measured lines", async () => {
    const body = {
      clientName: "Walk-in",
      address: "Shop 9",
      quotation: [
        { description: "Waterproofing, lump sum", pricingMode: "LUMP_SUM", price: 4500, taxRate: 0 },
        line({ quantity: 12.5, price: 80 }),
      ],
    };
    const created = await call("POST", "quotations", { token: owner.accessToken, body });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    const stored = (await call("GET", "quotations", { token: owner.accessToken })).json.data.find(
      (q: { clientName: string }) => q.clientName === "Walk-in",
    );
    assert.equal(stored.items[0].pricingMode, "LUMP_SUM");
    assert.equal(stored.items[0].quantity, 1);
    assert.equal(stored.items[0].total, 4500);
    assert.equal(stored.items[1].pricingMode, "QUANTITY_RATE");
    assert.equal(stored.grandTotal, 5500);

    const invoice = await call("POST", "invoices", {
      token: owner.accessToken,
      body: { clientName: "Walk-in", address: "Shop 9", items: body.quotation },
    });
    assert.equal(invoice.status, 201, JSON.stringify(invoice.json));
    assert.equal(invoice.json.data.items[0].pricingMode, "LUMP_SUM");
    assert.equal(invoice.json.data.items[1].pricingMode, "QUANTITY_RATE");

    const edited = await call("PUT", `quotations/${stored.id}`, {
      token: owner.accessToken,
      body: { ...body, quotation: [{ description: "Waterproofing", pricingMode: "LUMP_SUM", price: 6000 }] },
    });
    assert.equal(edited.status, 200, JSON.stringify(edited.json));
    assert.equal((await call("GET", `quotations/${stored.id}`, { token: owner.accessToken })).json.data.grandTotal, 6000);
  });

  it("still requires quantity and unit on measured lines and an amount on lump-sum lines", async () => {
    const post = (quotation: unknown[]) =>
      call("POST", "quotations", { token: owner.accessToken, body: { clientName: "x", address: "y", quotation } });
    assert.equal((await post([{ description: "no unit", quantity: 1, price: 5 }])).status, 422);
    assert.equal((await post([{ description: "no qty", unitId, price: 5 }])).status, 422);
    assert.equal((await post([{ description: "no amount", pricingMode: "LUMP_SUM" }])).status, 422);
    assert.equal((await post([{ description: "bad mode", pricingMode: "WEIRD", price: 5 }])).status, 422);
  });
});

describe("document settings, share links and customer approval", () => {
  let owner: { accessToken: string };
  let estimator: { token: string };
  let viewer: { token: string };
  let accountant: { token: string };
  let other: { accessToken: string };
  const DAY = 24 * 60 * 60 * 1000;

  const newQuotation = async (token: string, over: Record<string, unknown> = {}) => {
    const created = await call("POST", "quotations", { token, body: quotationBody({ clientName: `Client ${Math.random()}`, ...over }) });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    const list = (await call("GET", "quotations", { token })).json.data;
    return list.find((q: { clientName: string }) => q.clientName.startsWith("Client")) && list[0];
  };
  const share = async (token: string, id: number) => {
    const res = await call("POST", `quotations/${id}/shares`, { token });
    assert.equal(res.status, 201, JSON.stringify(res.json));
    return res.json.data as { id: number; token: string; expiresAt: string };
  };

  before(async () => {
    owner = await registerAndLogin("p4-owner");
    estimator = await joinAs(owner.accessToken, "p4-est", "ESTIMATOR");
    viewer = await joinAs(owner.accessToken, "p4-view", "VIEWER");
    accountant = await joinAs(owner.accessToken, "p4-acc", "ACCOUNTANT");
    other = await registerAndLogin("p4-other");
  });

  it("stores terms, validity and bank details with the company profile", async () => {
    const profile = (await call("GET", "profile", { token: owner.accessToken })).json.data;
    const form = new FormData();
    form.set("name", "QQTEST p4-owner");
    form.set("companyName", profile.companyName ?? "");
    form.set("defaultTerms", "1. 50% advance.\n2. Balance on completion.");
    form.set("quotationValidityDays", "30");
    form.set("bankAccountName", "Acme Interiors");
    form.set("bankName", "State Bank");
    form.set("bankAccountNumber", "123456789012");
    form.set("bankIfsc", "sbin0001234");
    const saved = await call("PUT", "profile", { token: owner.accessToken, form });
    assert.equal(saved.status, 200, JSON.stringify(saved.json));
    const after = (await call("GET", "profile", { token: owner.accessToken })).json.data;
    assert.equal(after.defaultTerms, "1. 50% advance.\n2. Balance on completion.");
    assert.equal(after.quotationValidityDays, 30);
    assert.equal(after.bankIfsc, "SBIN0001234");

    const bad = new FormData();
    bad.set("name", "QQTEST p4-owner");
    bad.set("bankIfsc", "not-an-ifsc");
    assert.equal((await call("PUT", "profile", { token: owner.accessToken, form: bad })).status, 422);
    const badDays = new FormData();
    badDays.set("name", "QQTEST p4-owner");
    badDays.set("quotationValidityDays", "0");
    assert.equal((await call("PUT", "profile", { token: owner.accessToken, form: badDays })).status, 422);

    const notAdmin = new FormData();
    notAdmin.set("name", "QQTEST p4-acc");
    notAdmin.set("defaultTerms", "Free work forever");
    assert.equal((await call("PUT", "profile", { token: accountant.token, form: notAdmin })).status, 403);
  });

  it("applies the workspace terms and validity to new quotations", async () => {
    const quotation = await newQuotation(estimator.token);
    assert.equal(quotation.terms, "1. 50% advance.\n2. Balance on completion.");
    const days = (new Date(quotation.validUntil).getTime() - new Date(quotation.date).getTime()) / DAY;
    assert.ok(Math.abs(days - 30) <= 1, `validity was ${days} days`);
    assert.equal(quotation.status, "DRAFT");

    const custom = await call("POST", "quotations", {
      token: estimator.token,
      body: quotationBody({ clientName: "Custom Terms", terms: "Cash only.", validUntil: "2099-01-31" }),
    });
    assert.equal(custom.status, 201);
    const stored = (await call("GET", "quotations", { token: estimator.token })).json.data.find((q: { clientName: string }) => q.clientName === "Custom Terms");
    assert.equal(stored.terms, "Cash only.");
    assert.equal(String(stored.validUntil).slice(0, 10), "2099-01-31");

    // Status cannot be set on create.
    await call("POST", "quotations", { token: estimator.token, body: quotationBody({ clientName: "Sneaky", status: "ACCEPTED" }) });
    const sneaky = (await call("GET", "quotations", { token: estimator.token })).json.data.find((q: { clientName: string }) => q.clientName === "Sneaky");
    assert.equal(sneaky.status, "DRAFT");
  });

  it("lets only quotation editors create share links", async () => {
    const quotation = await newQuotation(estimator.token);
    assert.equal((await call("POST", `quotations/${quotation.id}/shares`, { token: viewer.token })).status, 403);
    assert.equal((await call("POST", `quotations/${quotation.id}/shares`, { token: accountant.token })).status, 403);
    assert.equal((await call("POST", `quotations/${quotation.id}/shares`, { token: other.accessToken })).status, 404);
    const link = await share(estimator.token, quotation.id);
    assert.ok(link.token.length >= 40);
    assert.equal((await call("GET", `quotations/${quotation.id}`, { token: owner.accessToken })).json.data.status, "SENT");
    assert.equal((await call("GET", `quotations/${quotation.id}/shares`, { token: viewer.token })).json.data.length, 1);
    assert.equal((await call("GET", `quotations/${quotation.id}/shares`, { token: other.accessToken })).status, 404);
  });

  it("shows customers the quotation without login, and tracks the first view once", async () => {
    const quotation = await newQuotation(estimator.token);
    const { token } = await share(estimator.token, quotation.id);

    const view = await call("GET", `public/quotations/${token}`);
    assert.equal(view.status, 200, JSON.stringify(view.json));
    const data = view.json.data;
    assert.equal(data.quotationNo, quotation.quotationNo);
    assert.equal(data.canRespond, true);
    assert.equal(data.items.length, 1);
    assert.equal(data.grandTotal, quotation.grandTotal);
    assert.match(data.company.name, /QQTEST p4-owner/);
    assert.equal(data.company.bank.ifsc, "SBIN0001234");
    assert.equal(data.terms, "1. 50% advance.\n2. Balance on completion.");
    // No internal identifiers or staff details leak to the customer.
    const raw = JSON.stringify(data);
    assert.ok(!raw.includes("organizationId") && !raw.includes("createdBy") && !raw.includes("@example.invalid"));

    await call("GET", `public/quotations/${token}`);
    const detail = (await call("GET", `quotations/${quotation.id}`, { token: estimator.token })).json.data;
    assert.equal(detail.status, "VIEWED");
    const history = (await call("GET", `quotations/${quotation.id}/history`, { token: estimator.token })).json.data;
    assert.equal(history.events.filter((e: { eventType: string }) => e.eventType === "VIEWED").length, 1);

    assert.equal((await call("GET", "public/quotations/definitely-not-a-real-token-123456")).status, 404);
    assert.equal((await call("GET", "public/quotations/short")).status, 422);
  });

  it("records a customer acceptance once and locks the quotation", async () => {
    const quotation = await newQuotation(estimator.token);
    const { token } = await share(estimator.token, quotation.id);

    assert.equal((await call("POST", `public/quotations/${token}/respond`, { body: { response: "ACCEPTED" } })).status, 422);
    assert.equal((await call("POST", `public/quotations/${token}/respond`, { body: { response: "MAYBE", name: "Ravi" } })).status, 422);
    const accepted = await call("POST", `public/quotations/${token}/respond`, {
      body: { response: "ACCEPTED", name: "Ravi Kumar", note: "Please start Monday" },
    });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.json));
    assert.equal((await call("POST", `public/quotations/${token}/respond`, { body: { response: "REJECTED", name: "Ravi Kumar" } })).status, 409);

    const detail = (await call("GET", `quotations/${quotation.id}`, { token: owner.accessToken })).json.data;
    assert.equal(detail.status, "ACCEPTED");
    assert.ok(detail.acceptedAt);
    const view = (await call("GET", `public/quotations/${token}`)).json.data;
    assert.equal(view.response, "ACCEPTED");
    assert.equal(view.canRespond, false);

    const history = (await call("GET", `quotations/${quotation.id}/history`, { token: owner.accessToken })).json.data;
    const event = history.events.find((e: { eventType: string }) => e.eventType === "ACCEPTED");
    assert.equal(event.metadata.respondentName, "Ravi Kumar");
    assert.equal(event.message, "Please start Monday");
    const shares = (await call("GET", `quotations/${quotation.id}/shares`, { token: owner.accessToken })).json.data;
    assert.equal(shares[0].response, "ACCEPTED");
    assert.equal(shares[0].responseNote, "Please start Monday");

    const orgId = decode(owner.accessToken).organizationId;
    const audit = await prisma.auditLog.findMany({ where: { organizationId: orgId, action: "quotation.accepted_by_customer" } });
    assert.ok(audit.length >= 1);

    // Accepted content is frozen.
    assert.equal((await call("PUT", `quotations/${quotation.id}`, { token: owner.accessToken, body: quotationBody({ clientName: "Changed" }) })).status, 409);
  });

  it("invalidates a link when the quotation is revised and supersedes older links", async () => {
    const quotation = await newQuotation(estimator.token);
    const first = await share(estimator.token, quotation.id);
    assert.equal((await call("GET", `public/quotations/${first.token}`)).status, 200);

    // Editing after sending means the customer would no longer be answering what they were shown.
    await new Promise((resolve) => setTimeout(resolve, 1100));
    assert.equal((await call("PUT", `quotations/${quotation.id}`, { token: estimator.token, body: quotationBody({ clientName: quotation.clientName, quotation: [line({ price: 250 })] }) })).status, 200);
    const stale = await call("GET", `public/quotations/${first.token}`);
    assert.equal(stale.status, 410);
    assert.equal((await call("POST", `public/quotations/${first.token}/respond`, { body: { response: "ACCEPTED", name: "Ravi" } })).status, 410);

    const second = await share(estimator.token, quotation.id);
    const fresh = await call("GET", `public/quotations/${second.token}`);
    assert.equal(fresh.status, 200);
    assert.equal(fresh.json.data.grandTotal, 2500);
    // Creating a new link retires the previous one.
    const third = await share(estimator.token, quotation.id);
    assert.equal((await call("GET", `public/quotations/${second.token}`)).status, 410);
    assert.equal((await call("GET", `public/quotations/${third.token}`)).status, 200);

    const declined = await call("POST", `public/quotations/${third.token}/respond`, { body: { response: "REJECTED", name: "Ravi Kumar", note: "Too expensive" } });
    assert.equal(declined.status, 200);
    const detail = (await call("GET", `quotations/${quotation.id}`, { token: owner.accessToken })).json.data;
    assert.equal(detail.status, "REJECTED");
    assert.ok(detail.rejectedAt);
    // A declined quotation can be reopened and edited.
    assert.equal((await call("POST", `quotations/${quotation.id}/status`, { token: estimator.token, body: { status: "DRAFT" } })).status, 200);
    assert.equal((await call("PUT", `quotations/${quotation.id}`, { token: estimator.token, body: quotationBody({ clientName: quotation.clientName }) })).status, 200);
  });

  it("lets staff revoke a link and enforces status transitions", async () => {
    const quotation = await newQuotation(estimator.token);
    const link = await share(estimator.token, quotation.id);
    assert.equal((await call("DELETE", `quotations/${quotation.id}/shares/${link.id}`, { token: viewer.token })).status, 403);
    assert.equal((await call("DELETE", `quotations/${quotation.id}/shares/${link.id}`, { token: estimator.token })).status, 200);
    assert.equal((await call("GET", `public/quotations/${link.token}`)).status, 410);
    assert.equal((await call("DELETE", `quotations/${quotation.id}/shares/${link.id}`, { token: estimator.token })).status, 404);

    const status = (to: string, token = estimator.token) =>
      call("POST", `quotations/${quotation.id}/status`, { token, body: { status: to } });
    assert.equal((await status("DRAFT")).status, 200); // a sent quotation can be pulled back to draft
    assert.equal((await status("ACCEPTED")).status, 409); // but a draft cannot jump straight to accepted
  });

  it("supports manual approval and cancellation with a timeline", async () => {
    const quotation = await newQuotation(estimator.token);
    const status = (to: string, note?: string, token = estimator.token) =>
      call("POST", `quotations/${quotation.id}/status`, { token, body: { status: to, note } });
    assert.equal((await status("ACCEPTED")).status, 409); // DRAFT cannot jump to ACCEPTED
    assert.equal((await status("BOGUS")).status, 422);
    assert.equal((await status("SENT", "Emailed the PDF")).status, 200);
    assert.equal((await status("ACCEPTED", "Verbally agreed on site", viewer.token)).status, 403);
    const accepted = await status("ACCEPTED", "Verbally agreed on site");
    assert.equal(accepted.status, 200, JSON.stringify(accepted.json));
    assert.equal(accepted.json.data.status, "ACCEPTED");
    assert.equal((await status("DRAFT")).status, 409); // an accepted quotation can only be cancelled
    assert.equal((await status("CANCELLED")).status, 200);

    const history = (await call("GET", `quotations/${quotation.id}/history`, { token: viewer.token })).json.data;
    const types = history.events.map((e: { eventType: string }) => e.eventType);
    for (const expected of ["CREATED", "SENT", "ACCEPTED", "CANCELLED"]) assert.ok(types.includes(expected), expected);
    assert.equal(history.events.find((e: { eventType: string }) => e.eventType === "ACCEPTED").message, "Verbally agreed on site");
  });

  it("refuses to send expired quotations and marks stale ones expired", async () => {
    const expired = await call("POST", "quotations", {
      token: estimator.token,
      body: quotationBody({ clientName: "Already Expired", validUntil: "2020-01-01" }),
    });
    assert.equal(expired.status, 201);
    const list = (await call("GET", "quotations", { token: estimator.token })).json.data;
    const row = list.find((q: { clientName: string }) => q.clientName === "Already Expired");
    assert.equal((await call("POST", `quotations/${row.id}/shares`, { token: estimator.token })).status, 409);

    // A sent quotation whose validity has passed becomes EXPIRED when listed.
    await prisma.quotation.update({ where: { id: row.id }, data: { status: "SENT" } });
    const refreshed = (await call("GET", `quotations/${row.id}`, { token: estimator.token })).json.data;
    assert.equal(refreshed.status, "EXPIRED");
  });

  it("keeps a revision history and converts the quotation when invoiced", async () => {
    const quotation = await newQuotation(estimator.token);
    await call("PUT", `quotations/${quotation.id}`, { token: estimator.token, body: quotationBody({ clientName: quotation.clientName, quotation: [line({ price: 120 })] }) });
    await call("PUT", `quotations/${quotation.id}`, { token: estimator.token, body: quotationBody({ clientName: quotation.clientName, quotation: [line({ price: 150 })] }) });

    const history = (await call("GET", `quotations/${quotation.id}/history`, { token: viewer.token })).json.data;
    assert.deepEqual(history.revisions.map((r: { revisionNumber: number }) => r.revisionNumber), [3, 2, 1]);
    assert.deepEqual(history.revisions.map((r: { grandTotal: number }) => r.grandTotal), [1500, 1200, 1000]);
    const revision = (await call("GET", `quotations/${quotation.id}/revisions/2`, { token: viewer.token })).json.data;
    assert.equal(revision.snapshot.grandTotal, 1200);
    assert.equal((await call("GET", `quotations/${quotation.id}/revisions/99`, { token: viewer.token })).status, 404);
    assert.equal((await call("GET", `quotations/${quotation.id}/history`, { token: other.accessToken })).status, 404);

    const invoice = await call("POST", "invoices", {
      token: accountant.token,
      body: { quotationId: quotation.id, items: [line({ price: 150 })] },
    });
    assert.equal(invoice.status, 201, JSON.stringify(invoice.json));
    const converted = (await call("GET", `quotations/${quotation.id}`, { token: owner.accessToken })).json.data;
    assert.equal(converted.status, "CONVERTED");
    assert.ok(converted.convertedAt);
    assert.equal((await call("PUT", `quotations/${quotation.id}`, { token: owner.accessToken, body: quotationBody({ clientName: quotation.clientName }) })).status, 409);
    const after = (await call("GET", `quotations/${quotation.id}/history`, { token: owner.accessToken })).json.data;
    assert.ok(after.events.some((e: { eventType: string }) => e.eventType === "CONVERTED_TO_INVOICE"));
  });
});

describe("platform administration", () => {
  let admin: { accessToken: string };
  let adminOrgId: number;
  let tenant: { accessToken: string };
  let tenantOrgId: number;
  let tenantViewer: { token: string; userId: number };
  let tenantOwnerId: number;
  let tenantEmail: string;
  let quotationId: number;

  before(async () => {
    admin = await registerAndLogin("plat-admin");
    adminOrgId = decode(admin.accessToken).organizationId;
    // Granted directly in the database, exactly as the command-line tool does.
    await prisma.user.update({ where: { id: decode(admin.accessToken).id }, data: { platformRole: "SUPPORT_ADMIN" } });

    tenant = await registerAndLogin("plat-tenant");
    tenantEmail = `qqtest-plat-tenant-${stamp}@example.invalid`;
    tenantOrgId = decode(tenant.accessToken).organizationId;
    tenantOwnerId = decode(tenant.accessToken).id;
    tenantViewer = await joinAs(tenant.accessToken, "plat-viewer", "VIEWER");
    const created = await call("POST", "quotations", {
      token: tenant.accessToken,
      body: quotationBody({ clientName: "Confidential Client Pvt Ltd", quotation: [line({ description: "Secret scope of work" })] }),
    });
    assert.equal(created.status, 201, JSON.stringify(created.json));
    quotationId = (await call("GET", "quotations", { token: tenant.accessToken })).json.data[0].id;
  });

  it("is closed to everyone who is not a platform admin", async () => {
    const paths: Array<[string, string]> = [
      ["GET", "platform/stats"],
      ["GET", "platform/organizations"],
      ["GET", `platform/organizations/${tenantOrgId}`],
      ["GET", "platform/audit"],
    ];
    for (const token of [tenant.accessToken, tenantViewer.token])
      for (const [method, path] of paths) assert.equal((await call(method, path, { token })).status, 403, `${method} ${path}`);
    assert.equal((await call("POST", `platform/organizations/${tenantOrgId}/suspend`, { token: tenant.accessToken, body: { reason: "trying it out" } })).status, 403);
    assert.equal((await call("PATCH", `platform/users/${tenantViewer.userId}`, { token: tenant.accessToken, body: { status: "DISABLED", reason: "trying it out" } })).status, 403);
    assert.equal((await call("GET", "platform/stats")).status, 401);
  });

  it("lists workspaces and shows usage numbers, never business content", async () => {
    const stats = await call("GET", "platform/stats", { token: admin.accessToken });
    assert.equal(stats.status, 200, JSON.stringify(stats.json));
    assert.ok(stats.json.data.workspaces >= 2 && stats.json.data.quotations >= 1);

    const list = await call("GET", "platform/organizations?q=plat-tenant", { token: admin.accessToken });
    assert.equal(list.status, 200, JSON.stringify(list.json));
    const row = list.json.data.items.find((o: { id: number }) => o.id === tenantOrgId);
    assert.ok(row, "tenant workspace not listed");
    assert.equal(row.counts.quotations, 1);
    assert.equal(row.counts.members, 2);
    assert.equal(row.owner.email, tenantEmail);
    assert.equal(row.status, "ACTIVE");

    // Privacy: operational numbers only. No customer names or line items anywhere in the responses.
    const detail = await call("GET", `platform/organizations/${tenantOrgId}`, { token: admin.accessToken });
    assert.equal(detail.status, 200);
    const raw = JSON.stringify([list.json, detail.json]);
    assert.ok(!raw.includes("Confidential Client") && !raw.includes("Secret scope"), "business content leaked to the platform view");
    assert.ok(!raw.includes("passwordHash") && !raw.includes("refreshTokenHash"));

    assert.equal(detail.json.data.counts.customers, 0);
    assert.equal(detail.json.data.members.length, 2);
    assert.ok(detail.json.data.lastActivityAt);
    assert.deepEqual(detail.json.data.members.map((m: { role: string }) => m.role).sort(), ["OWNER", "VIEWER"]);

    // Demo workspaces are hidden unless asked for.
    const guest = await call("POST", "auth/guest-login");
    track(guest.json.data.accessToken);
    const guestOrg = decode(guest.json.data.accessToken).organizationId;
    const hidden = await call("GET", "platform/organizations?limit=100", { token: admin.accessToken });
    assert.ok(!hidden.json.data.items.some((o: { id: number }) => o.id === guestOrg));
    const shown = await call("GET", "platform/organizations?includeGuests=true&limit=100", { token: admin.accessToken });
    assert.equal(shown.json.data.items.find((o: { id: number }) => o.id === guestOrg)?.isGuest, true);
    assert.equal((await call("GET", "platform/organizations?limit=1", { token: admin.accessToken })).json.data.items.length, 1);
    assert.equal((await call("GET", "platform/organizations/99999999", { token: admin.accessToken })).status, 404);
    assert.equal((await call("GET", "platform/organizations/abc", { token: admin.accessToken })).status, 422);
  });

  it("gives a platform admin no way into another workspace's records", async () => {
    assert.equal((await call("GET", "quotations", { token: admin.accessToken })).json.data.length, 0);
    assert.equal((await call("GET", `quotations/${quotationId}`, { token: admin.accessToken })).status, 404);
    assert.equal((await call("GET", "members", { token: admin.accessToken })).json.data.every((m: { email: string }) => !m.email.includes("plat-tenant")), true);
  });

  it("suspends a workspace for a stated reason and locks everyone out at once", async () => {
    const link = await call("POST", `quotations/${quotationId}/shares`, { token: tenant.accessToken });
    assert.equal(link.status, 201);
    assert.equal((await call("GET", `public/quotations/${link.json.data.token}`)).status, 200);
    const session = await authService.login(tenantEmail, PASSWORD);

    assert.equal((await call("POST", `platform/organizations/${tenantOrgId}/suspend`, { token: admin.accessToken, body: {} })).status, 422);
    assert.equal((await call("POST", `platform/organizations/${tenantOrgId}/suspend`, { token: admin.accessToken, body: { reason: "abc" } })).status, 422);
    const suspended = await call("POST", `platform/organizations/${tenantOrgId}/suspend`, {
      token: admin.accessToken,
      body: { reason: "Unpaid invoice, final notice sent" },
    });
    assert.equal(suspended.status, 200, JSON.stringify(suspended.json));
    assert.equal(suspended.json.data.status, "SUSPENDED");

    // Existing sessions stop working immediately, and nobody can start a new one.
    assert.equal((await call("GET", "quotations", { token: tenant.accessToken })).status, 401);
    assert.equal((await call("GET", "quotations", { token: tenantViewer.token })).status, 401);
    assert.equal((await call("POST", "auth/refresh-token", { cookie: `refreshToken=${session.refreshToken}` })).status, 401);
    await assert.rejects(() => authService.login(tenantEmail, PASSWORD), /organization/i);
    // Customer links for the workspace go dark too.
    assert.equal((await call("GET", `public/quotations/${link.json.data.token}`)).status, 410);

    assert.equal((await call("POST", `platform/organizations/${tenantOrgId}/suspend`, { token: admin.accessToken, body: { reason: "again please" } })).status, 409);

    const audit = await prisma.auditLog.findFirst({ where: { organizationId: tenantOrgId, action: "platform.organization_suspended" } });
    assert.ok(audit, "suspension was not audited");
    assert.equal(audit.actorUserId, decode(admin.accessToken).id);
    assert.equal((audit.metadata as { reason: string }).reason, "Unpaid invoice, final notice sent");

    const reactivated = await call("POST", `platform/organizations/${tenantOrgId}/reactivate`, {
      token: admin.accessToken,
      body: { reason: "Payment received" },
    });
    assert.equal(reactivated.status, 200, JSON.stringify(reactivated.json));
    assert.equal(reactivated.json.data.status, "ACTIVE");
    assert.equal((await call("POST", `platform/organizations/${tenantOrgId}/reactivate`, { token: admin.accessToken, body: { reason: "twice" } })).status, 409);
    const back = await authService.login(tenantEmail, PASSWORD);
    assert.equal((await call("GET", "quotations", { token: back.accessToken })).status, 200);
    assert.equal((await call("GET", `public/quotations/${link.json.data.token}`)).status, 200);
  });

  it("protects platform admins from locking themselves out", async () => {
    const own = await call("POST", `platform/organizations/${adminOrgId}/suspend`, { token: admin.accessToken, body: { reason: "should never work" } });
    assert.equal(own.status, 409);
    assert.equal((await call("GET", "quotations", { token: admin.accessToken })).status, 200);
    assert.equal((await call("PATCH", `platform/users/${decode(admin.accessToken).id}`, { token: admin.accessToken, body: { status: "DISABLED", reason: "myself" } })).status, 400);
  });

  it("disables and re-enables one person's account, with an audit trail", async () => {
    const patch = (status: string, reason = "Reported for misuse") =>
      call("PATCH", `platform/users/${tenantViewer.userId}`, { token: admin.accessToken, body: { status, reason } });
    assert.equal((await patch("BANNED")).status, 422);
    assert.equal((await patch("DISABLED", "no")).status, 422);
    assert.equal((await patch("DISABLED")).status, 200);
    assert.equal((await call("GET", "quotations", { token: tenantViewer.token })).status, 401);
    // The rest of the workspace is untouched.
    assert.equal((await call("GET", "quotations", { token: tenant.accessToken })).status, 200);
    assert.equal((await patch("DISABLED")).status, 409);
    assert.equal((await patch("ACTIVE", "Resolved with the customer")).status, 200);
    assert.equal((await call("GET", "quotations", { token: tenantViewer.token })).status, 200);
    assert.equal((await call("PATCH", "platform/users/99999999", { token: admin.accessToken, body: { status: "DISABLED", reason: "does not exist" } })).status, 404);

    const actions = (await prisma.auditLog.findMany({ where: { organizationId: tenantOrgId } })).map((e) => e.action);
    assert.ok(actions.includes("platform.user_disabled") && actions.includes("platform.user_enabled"));
  });

  it("cannot change another platform admin, and the activity feed shows every action", async () => {
    const second = await registerAndLogin("plat-admin2");
    await prisma.user.update({ where: { id: decode(second.accessToken).id }, data: { platformRole: "SUPPORT_ADMIN" } });
    const blocked = await call("PATCH", `platform/users/${decode(second.accessToken).id}`, { token: admin.accessToken, body: { status: "DISABLED", reason: "should be refused" } });
    assert.equal(blocked.status, 403);
    // Neither can a workspace that holds a platform admin be suspended.
    const secondOrg = decode(second.accessToken).organizationId;
    assert.equal((await call("POST", `platform/organizations/${secondOrg}/suspend`, { token: admin.accessToken, body: { reason: "should be refused" } })).status, 409);

    const feed = await call("GET", "platform/audit?limit=50", { token: admin.accessToken });
    assert.equal(feed.status, 200);
    const actions = feed.json.data.rows.map((r: { action: string }) => r.action);
    for (const expected of ["platform.organization_suspended", "platform.organization_reactivated", "platform.user_disabled", "platform.user_enabled"])
      assert.ok(actions.includes(expected), expected);
    assert.ok(feed.json.data.rows.every((r: { actor: { email: string } | null }) => r.actor?.email));
    assert.ok(tenantOwnerId > 0);
  });

  it("stops treating a revoked platform admin as one immediately", async () => {
    await prisma.user.update({ where: { id: decode(admin.accessToken).id }, data: { platformRole: "NONE" } });
    assert.equal((await call("GET", "platform/stats", { token: admin.accessToken })).status, 403);
  });
});
