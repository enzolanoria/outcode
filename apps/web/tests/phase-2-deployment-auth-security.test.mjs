import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/node_modules/")) {
      return nextResolve(specifier, context);
    }
    if (specifier === "server-only") {
      return { url: "data:text/javascript,export {};", shortCircuit: true };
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

const VALID_SECRET = "s".repeat(40);
const VALID_PEPPER = "p".repeat(40);
const VALID_PISTON_TOKEN = "t".repeat(40);

test("Deployment modes: fail closed on invalid mode, missing Vercel mode, and plain HTTP non-local origins", async () => {
  const {
    isAllowedDeploymentOrigin,
    parseDeploymentMode,
    resolveDeploymentConfig,
    resolveRealtimePublicUrl,
  } = await import("../src/config/deployment.ts");

  // Default outside Vercel is local_dev.
  assert.equal(parseDeploymentMode({}), "local_dev");
  // Missing mode on Vercel fails closed.
  assert.throws(() => parseDeploymentMode({ VERCEL: "1" }), /OUTCODE_DEPLOYMENT_MODE/);
  // Unknown mode fails closed.
  assert.throws(
    () => parseDeploymentMode({ OUTCODE_DEPLOYMENT_MODE: "staging" }),
    /Invalid OUTCODE_DEPLOYMENT_MODE/,
  );

  // local_dev requires loopback BETTER_AUTH_URL.
  const localCfg = resolveDeploymentConfig({
    OUTCODE_DEPLOYMENT_MODE: "local_dev",
    BETTER_AUTH_URL: "http://127.0.0.1:3000",
  });
  assert.equal(localCfg.mode, "local_dev");
  assert.equal(localCfg.passwordAuthEnabled, true);
  assert.equal(localCfg.multiplayerEnabled, true);
  assert.equal(localCfg.lanHandoffCreateEnabled, false);
  assert.equal(localCfg.lanHandoffRedeemEnabled, false);
  assert.equal(localCfg.rateLimitStorage, "memory");
  assert.equal(localCfg.useSecureCookies, false);
  assert.throws(
    () =>
      resolveDeploymentConfig({
        OUTCODE_DEPLOYMENT_MODE: "local_dev",
        BETTER_AUTH_URL: "https://example.com",
      }),
    /loopback/,
  );

  // online_practice requires HTTPS, supabase avatars, and disabled server execution.
  const onlineCfg = resolveDeploymentConfig({
    OUTCODE_DEPLOYMENT_MODE: "online_practice",
    BETTER_AUTH_URL: "https://outcode.vercel.app",
    AVATAR_STORAGE_DRIVER: "supabase",
    EXECUTION_ENGINE: "disabled",
  });
  assert.equal(onlineCfg.mode, "online_practice");
  assert.equal(onlineCfg.useSecureCookies, true);
  assert.equal(onlineCfg.rateLimitStorage, "database");
  assert.equal(onlineCfg.passwordAuthEnabled, true);
  assert.equal(onlineCfg.lanHandoffCreateEnabled, true);
  assert.equal(onlineCfg.lanHandoffRedeemEnabled, false);
  assert.equal(onlineCfg.multiplayerEnabled, false);
  assert.deepEqual(onlineCfg.ipAddressHeaders, ["x-vercel-forwarded-for"]);

  assert.throws(
    () =>
      resolveDeploymentConfig({
        OUTCODE_DEPLOYMENT_MODE: "online_practice",
        BETTER_AUTH_URL: "http://outcode.vercel.app",
        AVATAR_STORAGE_DRIVER: "supabase",
      }),
    /HTTPS/,
  );
  assert.throws(
    () =>
      resolveDeploymentConfig({
        OUTCODE_DEPLOYMENT_MODE: "online_practice",
        BETTER_AUTH_URL: "https://outcode.vercel.app",
        AVATAR_STORAGE_DRIVER: "local",
      }),
    /AVATAR_STORAGE_DRIVER=local/,
  );
  assert.throws(
    () =>
      resolveDeploymentConfig({
        OUTCODE_DEPLOYMENT_MODE: "online_practice",
        BETTER_AUTH_URL: "https://outcode.vercel.app",
        EXECUTION_ENGINE: "piston",
      }),
    /EXECUTION_ENGINE=disabled/,
  );

  // lan_multiplayer strictly requires HTTPS (rejects plain HTTP LAN!), disables password auth, and bans mock.
  assert.throws(
    () =>
      resolveDeploymentConfig({
        OUTCODE_DEPLOYMENT_MODE: "lan_multiplayer",
        BETTER_AUTH_URL: "http://192.168.1.50:3000",
      }),
    /HTTPS BETTER_AUTH_URL/,
  );
  assert.throws(
    () =>
      resolveDeploymentConfig({
        OUTCODE_DEPLOYMENT_MODE: "lan_multiplayer",
        BETTER_AUTH_URL: "https://outcode-lan.duckdns.org:3443",
        EXECUTION_ENGINE: "mock",
      }),
    /mock is forbidden/,
  );

  const lanCfg = resolveDeploymentConfig({
    OUTCODE_DEPLOYMENT_MODE: "lan_multiplayer",
    BETTER_AUTH_URL: "https://outcode-lan.duckdns.org:3443",
    EXECUTION_ENGINE: "piston",
    AUTH_TRUST_PROXY_IP_HEADER: "x-forwarded-for",
  });
  assert.equal(lanCfg.mode, "lan_multiplayer");
  assert.equal(lanCfg.useSecureCookies, true);
  assert.equal(lanCfg.rateLimitStorage, "database");
  assert.equal(lanCfg.passwordAuthEnabled, false);
  assert.equal(lanCfg.lanHandoffCreateEnabled, false);
  assert.equal(lanCfg.lanHandoffRedeemEnabled, true);
  assert.equal(lanCfg.multiplayerEnabled, true);
  assert.equal(lanCfg.sessionExpiresInSeconds, 14_400);
  assert.deepEqual(lanCfg.ipAddressHeaders, ["x-forwarded-for"]);

  // Origin validation rejects cross-origin, missing, and plain HTTP origins.
  const lanEnv = {
    OUTCODE_DEPLOYMENT_MODE: "lan_multiplayer",
    BETTER_AUTH_URL: "https://outcode-lan.duckdns.org:3443",
    REALTIME_ALLOWED_ORIGINS: "http://evil-http.local:3443,https://backup-lan.dedyn.io:3443",
  };
  assert.equal(isAllowedDeploymentOrigin("https://outcode-lan.duckdns.org:3443", lanEnv), true);
  assert.equal(isAllowedDeploymentOrigin("https://backup-lan.dedyn.io:3443", lanEnv), true);
  assert.equal(isAllowedDeploymentOrigin("http://evil-http.local:3443", lanEnv), false);
  assert.equal(isAllowedDeploymentOrigin("https://evil.example.com", lanEnv), false);
  assert.equal(isAllowedDeploymentOrigin(null, lanEnv), false);

  // Dynamic realtime URL resolution: no Next.js rebuild needed when LAN hostname changes.
  assert.equal(
    resolveRealtimePublicUrl({
      OUTCODE_DEPLOYMENT_MODE: "online_practice",
      BETTER_AUTH_URL: "https://outcode.vercel.app",
    }),
    null,
  );
  assert.equal(
    resolveRealtimePublicUrl({
      OUTCODE_DEPLOYMENT_MODE: "lan_multiplayer",
      BETTER_AUTH_URL: "https://outcode-lan.duckdns.org:3443",
    }),
    "https://outcode-lan.duckdns.org:3443",
  );
  assert.equal(
    resolveRealtimePublicUrl({
      OUTCODE_DEPLOYMENT_MODE: "lan_multiplayer",
      BETTER_AUTH_URL: "https://outcode-lan.duckdns.org:3443",
      REALTIME_PUBLIC_URL: "https://rt-lan.duckdns.org:4443",
    }),
    "https://rt-lan.duckdns.org:4443",
  );
  // Plain HTTP REALTIME_PUBLIC_URL fails closed in lan_multiplayer.
  assert.equal(
    resolveRealtimePublicUrl({
      OUTCODE_DEPLOYMENT_MODE: "lan_multiplayer",
      BETTER_AUTH_URL: "https://outcode-lan.duckdns.org:3443",
      REALTIME_PUBLIC_URL: "http://192.168.1.50:4001",
    }),
    null,
  );
});

test("Execution gating (web + worker) & realtime config: HTTPS LAN Piston allowed, plain HTTP LAN & online_practice rejected", async () => {
  const {
    isLocalPistonExecutionAllowed,
    isMockExecutionAllowed,
    resolveCompetitiveExecutionAvailability,
  } = await import("../src/lib/execution/engine.ts");
  const { isWorkerLocalPistonAllowed, isWorkerMockAllowed } =
    await import("../../worker/src/config.ts");
  const { resolveRealtimeConfig } = await import("../../realtime/src/config.ts");
  const { resolveRealtimeClientIp } = await import("../../realtime/src/server.ts");

  const validLanEnv = {
    OUTCODE_DEPLOYMENT_MODE: "lan_multiplayer",
    BETTER_AUTH_URL: "https://outcode-lan.duckdns.org:3443",
    EXECUTION_ENGINE: "piston",
    EXECUTION_PUBLIC_ENABLED: "false",
    PISTON_URL: "http://127.0.0.1:2359",
    PISTON_AUTH_TOKEN: VALID_PISTON_TOKEN,
  };
  assert.equal(isLocalPistonExecutionAllowed(validLanEnv), true);
  assert.equal(isWorkerLocalPistonAllowed(validLanEnv), true);
  assert.equal(resolveCompetitiveExecutionAvailability(validLanEnv).enabled, true);
  assert.equal(isMockExecutionAllowed(validLanEnv), false);
  assert.equal(isWorkerMockAllowed(validLanEnv), false);

  // Plain HTTP LAN fails closed for both web and worker Piston gating.
  const plainHttpLanEnv = { ...validLanEnv, BETTER_AUTH_URL: "http://192.168.1.50:3000" };
  assert.equal(isLocalPistonExecutionAllowed(plainHttpLanEnv), false);
  assert.equal(isWorkerLocalPistonAllowed(plainHttpLanEnv), false);

  // Non-loopback Piston URL fails closed even in HTTPS LAN mode.
  const nonLoopbackPistonEnv = { ...validLanEnv, PISTON_URL: "http://192.168.1.50:2359" };
  assert.equal(isLocalPistonExecutionAllowed(nonLoopbackPistonEnv), false);
  assert.equal(isWorkerLocalPistonAllowed(nonLoopbackPistonEnv), false);

  // Online practice always blocks both Piston and mock.
  const onlineEnv = {
    ...validLanEnv,
    OUTCODE_DEPLOYMENT_MODE: "online_practice",
    BETTER_AUTH_URL: "https://outcode.vercel.app",
  };
  assert.equal(isLocalPistonExecutionAllowed(onlineEnv), false);
  assert.equal(isWorkerLocalPistonAllowed(onlineEnv), false);
  assert.equal(isMockExecutionAllowed(onlineEnv), false);
  assert.equal(isWorkerMockAllowed(onlineEnv), false);

  // Realtime config rejects online_practice and plain-HTTP LAN, accepts HTTPS LAN + proxy hops.
  assert.throws(
    () =>
      resolveRealtimeConfig({
        OUTCODE_DEPLOYMENT_MODE: "online_practice",
        DATABASE_URL: "postgresql://x:y@127.0.0.1:5432/db",
        REALTIME_TOKEN_SECRET: VALID_SECRET,
        BETTER_AUTH_URL: "https://outcode.vercel.app",
      }),
    /online_practice/,
  );
  assert.throws(
    () =>
      resolveRealtimeConfig({
        OUTCODE_DEPLOYMENT_MODE: "lan_multiplayer",
        DATABASE_URL: "postgresql://x:y@127.0.0.1:5432/db",
        REALTIME_TOKEN_SECRET: VALID_SECRET,
        BETTER_AUTH_URL: "http://192.168.1.50:3000",
      }),
    /HTTPS/,
  );

  const rtCfg = resolveRealtimeConfig({
    OUTCODE_DEPLOYMENT_MODE: "lan_multiplayer",
    DATABASE_URL: "postgresql://x:y@127.0.0.1:5432/db",
    REALTIME_TOKEN_SECRET: VALID_SECRET,
    BETTER_AUTH_URL: "https://outcode-lan.duckdns.org:3443",
    REALTIME_PG_POOL_MAX: "5",
    REALTIME_TRUST_PROXY_HOPS: "1",
  });
  assert.equal(rtCfg.pgPoolMax, 5);
  assert.equal(rtCfg.trustProxyHops, 1);
  assert.deepEqual(rtCfg.allowedOrigins, ["https://outcode-lan.duckdns.org:3443"]);

  // Anti-spoofing client IP extraction in @outcode/realtime:
  const spoofedFromLoopback = {
    socket: { remoteAddress: "127.0.0.1" },
    headers: { "x-forwarded-for": "1.2.3.4, 192.168.1.77" },
  };
  // trustProxyHops = 0 ignores XFF completely.
  assert.equal(resolveRealtimeClientIp(spoofedFromLoopback, 0), "127.0.0.1");
  // trustProxyHops = 1 behind local Caddy selects rightmost peer IP, ignoring spoofed 1.2.3.4.
  assert.equal(resolveRealtimeClientIp(spoofedFromLoopback, 1), "192.168.1.77");
  // Non-loopback peer NEVER trusts XFF even if trustProxyHops = 1.
  const spoofedDirect = {
    socket: { remoteAddress: "192.168.1.99" },
    headers: { "x-forwarded-for": "10.0.0.1" },
  };
  assert.equal(resolveRealtimeClientIp(spoofedDirect, 1), "192.168.1.99");
});

test("LAN handoff code helpers, signed Better Auth cookie format, and clipboard fallback", async () => {
  const {
    generateLanHandoffCode,
    hashLanHandoffCode,
    normalizeLanHandoffCode,
    signBetterAuthSessionCookie,
  } = await import("../src/lib/auth-lan-handoff.ts");
  const { copyTextWithFallback } = await import("../src/lib/clipboard.ts");

  const { normalized, formatted } = generateLanHandoffCode();
  assert.equal(normalized.length, 10);
  assert.match(
    formatted,
    /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{5}$/,
  );
  assert.equal(normalizeLanHandoffCode(`  ${formatted.toLowerCase()}  `), normalized);
  // Ambiguous characters 0, O, 1, I, L rejected.
  assert.equal(normalizeLanHandoffCode("00000-00000"), null);
  assert.equal(normalizeLanHandoffCode("IIIII-LLLLL"), null);
  assert.equal(normalizeLanHandoffCode("SHORT"), null);

  const digest = hashLanHandoffCode(normalized, VALID_PEPPER);
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.throws(() => hashLanHandoffCode(normalized, "too-short"), /LAN_HANDOFF_PEPPER/);

  const signed = signBetterAuthSessionCookie({
    token: "sample-session-token-123",
    secret: VALID_SECRET,
    maxAgeSeconds: 14_400,
    secure: true,
  });
  assert.equal(signed.cookieName, "__Secure-outcode.session_token");
  assert.ok(signed.setCookieHeader.startsWith("__Secure-outcode.session_token="));
  assert.ok(signed.setCookieHeader.includes("HttpOnly"));
  assert.ok(signed.setCookieHeader.includes("Secure"));
  assert.ok(signed.setCookieHeader.includes("SameSite=Lax"));
  assert.ok(signed.setCookieHeader.includes("Max-Age=14400"));

  // Clipboard fallback works cleanly when navigator.clipboard is unavailable.
  const prevDoc = globalThis.document;
  const prevNav = globalThis.navigator;
  let execCopyCalled = false;
  let appended = null;
  let removed = false;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {},
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      activeElement: null,
      body: {
        appendChild(el) {
          appended = el;
        },
        removeChild(el) {
          if (el === appended) removed = true;
        },
      },
      contains() {
        return false;
      },
      createElement() {
        return {
          value: "",
          style: {},
          setAttribute() {},
          focus() {},
          select() {},
          setSelectionRange() {},
        };
      },
      execCommand(cmd) {
        if (cmd === "copy") {
          execCopyCalled = true;
          return true;
        }
        return false;
      },
    },
  });
  try {
    const ok = await copyTextWithFallback("ABC-DEF");
    assert.equal(ok, true);
    assert.equal(execCopyCalled, true);
    assert.equal(appended?.value, "ABC-DEF");
    assert.equal(removed, true);
  } finally {
    Object.defineProperty(globalThis, "document", { configurable: true, value: prevDoc });
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: prevNav });
  }
});
