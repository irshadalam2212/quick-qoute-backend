// Post-deploy smoke test for a running QuickQuote API.
//
//   npm run smoke -- https://api.example.com/api/v1 [--origin https://app.example.com]
//
// It checks health, session cookies, token rotation, a quotation with server-side totals,
// the customer share link and approval, and access guards. Everything it writes lives in a
// throwaway guest workspace (the "Continue as guest" demo), which the server deletes after
// 7 days; it never registers real accounts. It refuses to run against a server that is not
// this version, and aborts before writing anything.
const args = process.argv.slice(2);
const originFlag = args.indexOf("--origin");
const frontendOrigin = originFlag >= 0 ? args[originFlag + 1] : undefined;
const base = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--origin")?.replace(/\/+$/, "");

if (!base) {
  console.error("Usage: npm run smoke -- <api base url, e.g. https://api.example.com/api/v1> [--origin <frontend origin>]");
  process.exit(2);
}

const isHttps = base.startsWith("https://");
const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : "  -> " + detail}`);
  return ok;
};
const abort = (message) => {
  console.error(`\nABORTED: ${message}`);
  process.exit(1);
};

const call = async (method, path, { token, body, cookie, origin } = {}) => {
  const res = await fetch(`${base}/${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(origin ? { Origin: origin } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(90_000), // free hosting tiers can take a while to wake up
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    // no JSON body
  }
  return { status: res.status, json, headers: res.headers, setCookies: res.headers.getSetCookie() };
};
const refreshCookieOf = (res) => res.setCookies.find((c) => c.startsWith("refreshToken=") && !c.startsWith("refreshToken=;"));

console.log(`Smoke test against ${base}\n`);

// ---------------------------------------------------------------- health (read-only)
const live = await call("GET", "healthcheck").catch((e) => abort(`cannot reach the API: ${e.message}`));
check("liveness endpoint answers", live.status === 200, String(live.status));

const ready = await call("GET", "healthcheck/ready");
if (ready.status === 404) abort("this server has no /healthcheck/ready, so it is an older version. Deploy the current code, then run this again. Nothing was written.");
check("readiness: database is up", ready.status === 200 && ready.json?.data?.database === "ok", JSON.stringify(ready.json));
console.log(`      redis: ${ready.json?.data?.redis ?? "unknown"}${ready.json?.data?.degraded ? " (degraded: rate limits are per-process)" : ""}`);

// ---------------------------------------------------------------- guest session + cookie flags
const guest = await call("POST", "auth/guest-login");
if (guest.status !== 200) abort(`guest login failed (${guest.status}): ${JSON.stringify(guest.json)}`);
const accessToken = guest.json.data.accessToken;
check("response carries only the access token (refresh token is not in the body)",
  Object.keys(guest.json.data).join() === "accessToken");
const cookie = refreshCookieOf(guest);
check("a refresh cookie is set", Boolean(cookie));
if (cookie) {
  check("cookie is HttpOnly and scoped to the auth routes", /HttpOnly/i.test(cookie) && /Path=\/api\/v1\/auth/.test(cookie), cookie.split(";").slice(1).join(";"));
  if (isHttps) check("cookie is Secure with SameSite=None (cross-site capable)", /;\s*Secure/i.test(cookie) && /SameSite=None/i.test(cookie), cookie.split(";").slice(1).join(";"));
}
check("no access-token cookie is set", !guest.setCookies.some((c) => c.startsWith("accessToken=") && !c.startsWith("accessToken=;")));
check("responses are marked no-store", /no-store/i.test(guest.headers.get("cache-control") ?? ""));

// ---------------------------------------------------------------- tokens
const profile = await call("GET", "profile", { token: accessToken });
check("the access token works as a Bearer token", profile.status === 200, String(profile.status));
check("the access token is not accepted from a cookie", (await call("GET", "profile", { cookie: `accessToken=${accessToken}` })).status === 401);
check("no token means no access", (await call("GET", "quotations")).status === 401);

const refreshValue = cookie?.split(";")[0].slice("refreshToken=".length);
const refreshed = await call("POST", "auth/refresh-token", { cookie: `refreshToken=${refreshValue}`, origin: frontendOrigin });
check("the refresh cookie issues a new access token", refreshed.status === 200 && Boolean(refreshed.json?.data?.accessToken), `${refreshed.status} ${JSON.stringify(refreshed.json)}`);
check("the refresh cookie is rotated", Boolean(refreshCookieOf(refreshed)) && refreshCookieOf(refreshed).split(";")[0] !== cookie?.split(";")[0]);
check("replaying the old refresh cookie is rejected", (await call("POST", "auth/refresh-token", { cookie: `refreshToken=${refreshValue}`, origin: frontendOrigin })).status === 401);
const token = refreshed.json?.data?.accessToken ?? accessToken;

// ---------------------------------------------------------------- a quotation, with server-side totals
const units = await call("GET", "uom");
const unitId = units.json?.data?.[0]?.id;
check("units of measure are seeded", Boolean(unitId), "run `npm run seed` on this database");
if (unitId) {
  const created = await call("POST", "quotations", {
    token,
    body: {
      clientName: "Smoke Test Client",
      address: "1 Test Road",
      // The totals below are deliberately wrong; the server must ignore them.
      subtotal: 1, grandTotal: 1,
      quotation: [
        { description: "Smoke test line (measured)", unitId, quantity: 12.5, price: 80, taxRate: 0, total: 1 },
        { description: "Smoke test line (lump sum)", pricingMode: "LUMP_SUM", price: 500, taxRate: 0, total: 1 },
      ],
    },
  });
  check("a quotation is created", created.status === 201, `${created.status} ${JSON.stringify(created.json)}`);
  const list = await call("GET", "quotations", { token });
  const quotation = list.json?.data?.[0];
  check("totals are calculated by the server (12.5 x 80 + 500 = 1500)", quotation?.grandTotal === 1500, String(quotation?.grandTotal));
  check("the workspace default terms and validity are applied", Boolean(quotation?.validUntil));

  // ---------------------------------------------------------------- share link and customer approval
  if (quotation) {
    const share = await call("POST", `quotations/${quotation.id}/shares`, { token });
    check("a customer share link is created", share.status === 201 && Boolean(share.json?.data?.token), String(share.status));
    const linkToken = share.json?.data?.token;
    if (linkToken) {
      const view = await call("GET", `public/quotations/${linkToken}`);
      check("a customer can open it without signing in", view.status === 200 && view.json?.data?.grandTotal === 1500, String(view.status));
      const raw = JSON.stringify(view.json);
      check("the public view exposes no internal identifiers", !raw.includes("organizationId") && !raw.includes("createdBy"));
      check("a customer must give their name to answer", (await call("POST", `public/quotations/${linkToken}/respond`, { body: { response: "ACCEPTED" } })).status === 422);
      const answered = await call("POST", `public/quotations/${linkToken}/respond`, { body: { response: "ACCEPTED", name: "Smoke Tester", note: "automated smoke test" } });
      check("the customer can accept", answered.status === 200, `${answered.status} ${JSON.stringify(answered.json)}`);
      check("a second answer is refused", (await call("POST", `public/quotations/${linkToken}/respond`, { body: { response: "REJECTED", name: "Smoke Tester" } })).status === 409);
      const after = await call("GET", `quotations/${quotation.id}`, { token });
      check("the quotation is now accepted and locked from edits", after.json?.data?.status === "ACCEPTED"
        && (await call("PUT", `quotations/${quotation.id}`, { token, body: { clientName: "x", address: "y", quotation: [{ description: "z", unitId, quantity: 1, price: 1 }] } })).status === 409);
    }
  }
}

// ---------------------------------------------------------------- guards and CORS
check("workspace admins cannot reach the platform area", (await call("GET", "platform/stats", { token })).status === 403);
check("platform routes need a login", (await call("GET", "platform/stats")).status === 401);
check("a request from an unknown origin cannot use the refresh cookie",
  (await call("POST", "auth/refresh-token", { cookie: `refreshToken=${refreshValue}`, origin: "https://evil.example" })).status === 403);
if (frontendOrigin) {
  const preflight = await fetch(`${base}/quotations`, {
    method: "OPTIONS",
    headers: { Origin: frontendOrigin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,content-type" },
  });
  check(`CORS allows the frontend origin (${frontendOrigin}) with credentials`,
    preflight.headers.get("access-control-allow-origin") === frontendOrigin && preflight.headers.get("access-control-allow-credentials") === "true");
}
const logout = await call("POST", "auth/logout", { token, cookie: `refreshToken=${refreshCookieOf(refreshed)?.split(";")[0].slice("refreshToken=".length)}`, origin: frontendOrigin });
check("logout works and clears the cookie", logout.status === 200 && logout.setCookies.some((c) => c.startsWith("refreshToken=;")), String(logout.status));

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} checks passed.`);
console.log("Test data lives in a throwaway guest workspace that the server deletes after 7 days.");
process.exit(failed ? 1 : 0);
