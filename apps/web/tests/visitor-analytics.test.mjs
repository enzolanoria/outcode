import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";

const { Headers, Request } = globalThis;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) {
      return nextResolve(specifier, context);
    }
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export {};", shortCircuit: true };
    }
    if (
      specifier.startsWith(".") &&
      specifier.endsWith(".js") &&
      context.parentURL?.includes("/packages/realtime-contracts/src/")
    ) {
      return nextResolve(specifier.slice(0, -3) + ".ts", context);
    }
    if (specifier.startsWith("@/")) {
      const target = new URL("../src/" + specifier.slice(2) + ".ts", import.meta.url);
      return nextResolve(target.href, context);
    }
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    return nextResolve(specifier, context);
  },
});

const {
  classifyAutomatedRequest,
  enumerateIsoDates,
  extractTransientClientKey,
  formatDateInTimeZone,
  isAllowedAnalyticsOrigin,
  isAnalyticsRecordingEnabled,
  isValidIsoDate,
  resolveAnalyticsEnvironment,
  resolveAnalyticsTimeZone,
  resolveDateRangeQuery,
  shiftIsoDate,
} = await import("../src/lib/analytics/config.ts");

const { isAnalyticsOwnerSession, isValidConfiguredOwnerUserId } =
  await import("../src/lib/analytics/owner.ts");

test("Analytics environment resolution keeps production, preview, development, and test separate", () => {
  assert.equal(resolveAnalyticsEnvironment({ ANALYTICS_ENVIRONMENT: "preview" }), "preview");
  assert.equal(
    resolveAnalyticsEnvironment({ VERCEL_ENV: "production", NODE_ENV: "production" }),
    "production",
  );
  assert.equal(
    resolveAnalyticsEnvironment({ VERCEL_ENV: "preview", NODE_ENV: "production" }),
    "preview",
  );
  assert.equal(resolveAnalyticsEnvironment({ NODE_ENV: "test" }), "test");
  assert.equal(resolveAnalyticsEnvironment({ NODE_ENV: "development" }), "development");
  assert.equal(resolveAnalyticsEnvironment({ ANALYTICS_ENVIRONMENT: "invalid" }), "development");
  assert.equal(isAnalyticsRecordingEnabled({}), true);
  assert.equal(
    isAnalyticsRecordingEnabled({ VISITOR_ANALYTICS_RECORDING_ENABLED: "false" }),
    false,
  );
});

test("Timezone formatting and date-range validation handle cross-midnight zones and invalid custom ranges", () => {
  assert.equal(resolveAnalyticsTimeZone({}), "UTC");
  assert.equal(resolveAnalyticsTimeZone({ ANALYTICS_TIMEZONE: "Asia/Manila" }), "Asia/Manila");
  assert.equal(resolveAnalyticsTimeZone({ ANALYTICS_TIMEZONE: "Invalid/Zone" }), "UTC");

  // 2026-12-25 20:00 UTC is 2026-12-26 04:00 in Asia/Manila and 2026-12-25 12:00 in America/Los_Angeles.
  const instant = new Date("2026-12-25T20:00:00.000Z");
  assert.equal(formatDateInTimeZone(instant, "UTC"), "2026-12-25");
  assert.equal(formatDateInTimeZone(instant, "Asia/Manila"), "2026-12-26");
  assert.equal(formatDateInTimeZone(instant, "America/Los_Angeles"), "2026-12-25");

  assert.equal(isValidIsoDate("2026-02-28"), true);
  assert.equal(isValidIsoDate("2026-02-29"), false);
  assert.equal(isValidIsoDate("2024-02-29"), true);
  assert.equal(shiftIsoDate("2026-03-01", -1), "2026-02-28");
  assert.deepEqual(enumerateIsoDates("2026-12-24", "2026-12-26"), [
    "2026-12-24",
    "2026-12-25",
    "2026-12-26",
  ]);

  const preset7 = resolveDateRangeQuery({ range: "7d", today: "2026-12-26" });
  assert.equal(preset7.ok, true);
  if (preset7.ok) {
    assert.equal(preset7.from, "2026-12-20");
    assert.equal(preset7.to, "2026-12-26");
    assert.equal(preset7.dayCount, 7);
  }

  const validCustom = resolveDateRangeQuery({
    range: "custom",
    from: "2026-12-01",
    to: "2026-12-10",
    today: "2026-12-26",
  });
  assert.equal(validCustom.ok, true);

  const invertedCustom = resolveDateRangeQuery({
    range: "custom",
    from: "2026-12-20",
    to: "2026-12-10",
    today: "2026-12-26",
  });
  assert.equal(invertedCustom.ok, false);

  const oversizedCustom = resolveDateRangeQuery({
    range: "custom",
    from: "2025-01-01",
    to: "2026-12-26",
    today: "2026-12-26",
  });
  assert.equal(oversizedCustom.ok, false);

  const badRange = resolveDateRangeQuery({ range: "alltime", today: "2026-12-26" });
  assert.equal(badRange.ok, false);
});

test("Automated request classification filters prefetch, healthchecks, and bots while allowing standard browsers", () => {
  const browserUa =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

  assert.equal(classifyAutomatedRequest(new Headers({ "user-agent": browserUa })), null);
  assert.equal(
    classifyAutomatedRequest(new Headers({ "user-agent": browserUa, "sec-purpose": "prefetch" })),
    "prefetch",
  );
  assert.equal(
    classifyAutomatedRequest(new Headers({ "user-agent": browserUa, "next-router-prefetch": "1" })),
    "prefetch",
  );
  assert.equal(
    classifyAutomatedRequest(new Headers({ "user-agent": "Googlebot/2.1" })),
    "automated_agent",
  );
  assert.equal(
    classifyAutomatedRequest(new Headers({ "user-agent": "curl/8.7.1" })),
    "automated_agent",
  );
  assert.equal(
    classifyAutomatedRequest(new Headers({ "user-agent": "HeadlessChrome/131.0" })),
    "automated_agent",
  );
  assert.equal(classifyAutomatedRequest(new Headers({})), "automated_agent");

  assert.equal(
    extractTransientClientKey(new Headers({ "x-forwarded-for": "203.0.113.10, 10.0.0.1" })),
    "203.0.113.10",
  );
  assert.equal(extractTransientClientKey(new Headers({})), "loopback");
});

test("Origin checks allow same-origin and Vercel deployment hosts and reject cross-site POSTs", () => {
  const vercelReq = new Request("https://outcode.vercel.app/api/analytics/visits", {
    method: "POST",
    headers: { origin: "https://outcode.vercel.app" },
  });
  assert.equal(isAllowedAnalyticsOrigin(vercelReq, { VERCEL_URL: "outcode.vercel.app" }), true);

  const evilReq = new Request("https://outcode.vercel.app/api/analytics/visits", {
    method: "POST",
    headers: { origin: "https://evil.example" },
  });
  assert.equal(isAllowedAnalyticsOrigin(evilReq, { VERCEL_URL: "outcode.vercel.app" }), false);

  const missingOriginReq = new Request("http://127.0.0.1:3000/api/analytics/visits", {
    method: "POST",
  });
  assert.equal(
    isAllowedAnalyticsOrigin(missingOriginReq, { BETTER_AUTH_URL: "http://127.0.0.1:3000" }),
    false,
  );
});

test("Owner authorization is strictly fail-closed and uses immutable OUTCODE_OWNER_USER_ID only", () => {
  const ownerId = "usr_9f8e7d6c5b4a3210";
  const otherId = "usr_1111222233334444";
  const ownerSession = { user: { id: ownerId, email: "owner@outcode.dev" } };
  const otherSession = { user: { id: otherId, email: "player@outcode.dev" } };

  // Fail closed when OUTCODE_OWNER_USER_ID is unset, empty, invalid, email, or placeholder.
  assert.equal(isValidConfiguredOwnerUserId(undefined), false);
  assert.equal(isValidConfiguredOwnerUserId(""), false);
  assert.equal(isValidConfiguredOwnerUserId("short"), false);
  assert.equal(isValidConfiguredOwnerUserId("owner@outcode.dev"), false);
  assert.equal(isValidConfiguredOwnerUserId("replace-with-your-user-id"), false);
  assert.equal(isValidConfiguredOwnerUserId("has spaces inside id"), false);
  assert.equal(isValidConfiguredOwnerUserId(ownerId), true);

  assert.equal(isAnalyticsOwnerSession(ownerSession, {}), false);
  assert.equal(
    isAnalyticsOwnerSession(ownerSession, { OUTCODE_OWNER_USER_ID: "replace-with-your-user-id" }),
    false,
  );
  assert.equal(
    isAnalyticsOwnerSession(ownerSession, { ANALYTICS_OWNER_EMAIL: "owner@outcode.dev" }),
    false,
  );
  assert.equal(isAnalyticsOwnerSession(null, { OUTCODE_OWNER_USER_ID: ownerId }), false);

  // Exact immutable database User.id match grants owner access; other users are denied.
  assert.equal(isAnalyticsOwnerSession(ownerSession, { OUTCODE_OWNER_USER_ID: ownerId }), true);
  assert.equal(isAnalyticsOwnerSession(otherSession, { OUTCODE_OWNER_USER_ID: ownerId }), false);
});
