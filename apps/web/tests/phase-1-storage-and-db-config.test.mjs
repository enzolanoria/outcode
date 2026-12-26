import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { X509Certificate } from "node:crypto";
import pg from "pg";
import http from "node:http";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { URL } from "node:url";
import sharp from "sharp";

const { File } = globalThis;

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

const { resolvePgPoolMax, resolvePgConnection } = await import("../src/lib/db.ts");
const { AvatarUploadError, readAvatar, removeAvatar, resolveAvatarStorageConfig, storeAvatar } =
  await import("../src/lib/avatar-storage.ts");

async function createSamplePngFile() {
  const buf = await sharp({
    create: { width: 64, height: 64, channels: 4, background: { r: 220, g: 38, b: 80, alpha: 1 } },
  })
    .png()
    .toBuffer();
  return new File([buf], "avatar.png", { type: "image/png" });
}

test("pg keeps verified Supabase TLS after parsing the production and LAN pooler URLs", () => {
  const host = "aws-1-ap-southeast-1.pooler.supabase.com";
  for (const endpoint of [
    "6543/postgres?sslmode=verify-full",
    "6543/postgres?pgbouncer=true&sslmode=require",
    "5432/postgres",
  ]) {
    const config = resolvePgConnection(`postgresql://${host}:${endpoint}`);
    const client = new pg.Client(config);
    assert.equal(client.host, host);
    assert.equal(client.ssl.rejectUnauthorized, true);
    assert.equal(client.ssl.checkServerIdentity, undefined);
    const cert = new X509Certificate(client.ssl.ca);
    assert.ok(cert.ca);
    assert.equal(
      cert.fingerprint256,
      "80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA",
    );
  }
  for (const option of ["ssl=false", "host=localhost", "sslrootcert=untrusted"]) {
    assert.throws(
      () => resolvePgConnection(`postgresql://${host}/postgres?${option}`),
      /Unsupported/,
    );
  }
  const local = "postgresql://127.0.0.1:5432/outcode_test?sslmode=disable";
  assert.deepEqual(resolvePgConnection(local), { connectionString: local });
});

test("resolvePgPoolMax defaults to 2 on Vercel serverless, 10 locally, and clamps 1..20", () => {
  assert.equal(resolvePgPoolMax({}), 10);
  assert.equal(resolvePgPoolMax({ VERCEL: "1" }), 2);
  assert.equal(resolvePgPoolMax({ VERCEL: "1", PG_POOL_MAX: "6" }), 6);
  assert.equal(resolvePgPoolMax({ PG_POOL_MAX: "0" }), 1);
  assert.equal(resolvePgPoolMax({ PG_POOL_MAX: "-5" }), 1);
  assert.equal(resolvePgPoolMax({ PG_POOL_MAX: "99" }), 20);
  assert.equal(resolvePgPoolMax({ PG_POOL_MAX: "invalid" }), 10);
  assert.equal(resolvePgPoolMax({ VERCEL: "1", PG_POOL_MAX: "invalid" }), 2);
});

test("resolveAvatarStorageConfig fails closed in Vercel production and validates Supabase config strictly", () => {
  assert.deepEqual(resolveAvatarStorageConfig({}), { driver: "local" });
  assert.deepEqual(resolveAvatarStorageConfig({ AVATAR_STORAGE_DRIVER: "local" }), {
    driver: "local",
  });

  // Vercel production must refuse ephemeral local disk storage.
  assert.throws(
    () => resolveAvatarStorageConfig({ VERCEL: "1", NODE_ENV: "production" }),
    /AVATAR_STORAGE_DRIVER=supabase is required/,
  );

  assert.throws(
    () => resolveAvatarStorageConfig({ AVATAR_STORAGE_DRIVER: "s3" }),
    /Unsupported AVATAR_STORAGE_DRIVER/,
  );

  // Supabase validation: HTTPS required in production, no path/query, >=32 char service role key, safe bucket.
  const validKey = "sb_service_role_secret_key_0123456789abcdef";
  assert.deepEqual(
    resolveAvatarStorageConfig({
      NODE_ENV: "production",
      VERCEL: "1",
      AVATAR_STORAGE_DRIVER: "supabase",
      SUPABASE_URL: "https://abcdefghij1234567890.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: validKey,
      SUPABASE_AVATAR_BUCKET: "avatars",
    }),
    {
      driver: "supabase",
      baseUrl: "https://abcdefghij1234567890.supabase.co",
      serviceRoleKey: validKey,
      bucket: "avatars",
    },
  );

  assert.throws(
    () =>
      resolveAvatarStorageConfig({
        NODE_ENV: "production",
        AVATAR_STORAGE_DRIVER: "supabase",
        SUPABASE_URL: "http://127.0.0.1:54321",
        SUPABASE_SERVICE_ROLE_KEY: validKey,
      }),
    /must use https:\/\//,
  );

  assert.throws(
    () =>
      resolveAvatarStorageConfig({
        AVATAR_STORAGE_DRIVER: "supabase",
        SUPABASE_URL: "https://example.supabase.co/extra/path",
        SUPABASE_SERVICE_ROLE_KEY: validKey,
      }),
    /origin without path/,
  );

  assert.throws(
    () =>
      resolveAvatarStorageConfig({
        AVATAR_STORAGE_DRIVER: "supabase",
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "too-short",
      }),
    /at least 32 characters/,
  );

  assert.throws(
    () =>
      resolveAvatarStorageConfig({
        AVATAR_STORAGE_DRIVER: "supabase",
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: validKey,
        SUPABASE_AVATAR_BUCKET: "../escape",
      }),
    /invalid characters/,
  );
});

for (const modern of [false, true]) {
  test(`Supabase private avatar storage (${modern ? "secret" : "legacy"})`, (t) =>
    checkAvatarStorage(t, modern));
}

async function checkAvatarStorage(t, modern) {
  const serviceKey = (modern ? "sb_secret_" : "legacy_") + "test-only".repeat(4);
  const expectedAuth = modern ? undefined : `Bearer ${serviceKey}`;
  const objects = new Map();
  let lastRequest = null;

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const urlPath = (req.url ?? "/").split("?")[0];
    lastRequest = {
      method: req.method,
      url: urlPath,
      auth: req.headers.authorization,
      apikey: req.headers.apikey,
      contentType: req.headers["content-type"],
      upsert: req.headers["x-upsert"],
      bodyLength: body.length,
    };

    if (req.headers.authorization !== expectedAuth || req.headers.apikey !== serviceKey) {
      res.writeHead(401);
      res.end("unauthorized");
      return;
    }

    const prefix = "/storage/v1/object/avatars/";
    if (!urlPath.startsWith(prefix)) {
      res.writeHead(404);
      res.end();
      return;
    }
    const key = decodeURIComponent(urlPath.slice(prefix.length));

    if (req.method === "POST") {
      objects.set(key, body);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ Key: `avatars/${key}` }));
      return;
    }

    if (req.method === "GET") {
      if (key === "00000000-0000-0000-0000-000000000001.webp") {
        // Redirect probe (must be blocked via redirect: "error").
        res.writeHead(302, { Location: "http://127.0.0.1:9999/evil" });
        res.end();
        return;
      }
      if (key === "00000000-0000-0000-0000-000000000002.webp") {
        // Oversized response (> 512 KiB) must be rejected.
        res.writeHead(200, { "Content-Type": "image/webp" });
        res.end(Buffer.alloc(600_000, 0x41));
        return;
      }
      if (key === "00000000-0000-0000-0000-000000000003.webp") {
        // Non-WebP bytes spoofed as .webp must be rejected.
        res.writeHead(200, { "Content-Type": "image/webp" });
        res.end(Buffer.from("<svg>xss</svg>", "utf8"));
        return;
      }
      const stored = objects.get(key);
      if (!stored) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { "Content-Type": "image/webp", "Content-Length": stored.length });
      res.end(stored);
      return;
    }

    if (req.method === "DELETE") {
      objects.delete(key);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: "deleted" }));
      return;
    }

    res.writeHead(405);
    res.end();
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  const port = server.address().port;
  const env = {
    NODE_ENV: "test",
    AVATAR_STORAGE_DRIVER: "supabase",
    SUPABASE_URL: `http://127.0.0.1:${port}`,
    SUPABASE_SERVICE_ROLE_KEY: serviceKey,
    SUPABASE_AVATAR_BUCKET: "avatars",
  };

  // 1. Valid upload -> re-encoded 256x256 WebP stored privately with service-role headers.
  const pngFile = await createSamplePngFile();
  const filename = await storeAvatar(pngFile, { env });
  assert.match(filename, /^[0-9a-f-]{36}\.webp$/);
  assert.equal(lastRequest.method, "POST");
  assert.equal(lastRequest.auth, expectedAuth);
  assert.equal(lastRequest.apikey, serviceKey);
  assert.equal(lastRequest.contentType, "image/webp");
  assert.equal(lastRequest.upsert, "false");

  // 2. Authorized server-side read returns valid 256x256 WebP.
  const loaded = await readAvatar(filename, { env });
  assert.ok(loaded);
  const meta = await sharp(loaded).metadata();
  assert.equal(meta.format, "webp");
  assert.equal(meta.width, 256);
  assert.equal(meta.height, 256);

  // 3. Invalid filename traversal is rejected before hitting network.
  lastRequest = null;
  assert.equal(await readAvatar("../secret.webp", { env }), null);
  assert.equal(lastRequest, null);

  // 4. Redirects, oversized payloads, and spoofed non-WebP responses all fail closed (null).
  assert.equal(await readAvatar("00000000-0000-0000-0000-000000000001.webp", { env }), null);
  assert.equal(await readAvatar("00000000-0000-0000-0000-000000000002.webp", { env }), null);
  assert.equal(await readAvatar("00000000-0000-0000-0000-000000000003.webp", { env }), null);

  // 5. Delete removes object cleanly.
  await removeAvatar(filename, { env });
  assert.equal(objects.has(filename), false);
  assert.equal(await readAvatar(filename, { env }), null);

  // 6. Upload failure never leaks service role key or internal Supabase URL.
  const badKeyEnv = { ...env, SUPABASE_SERVICE_ROLE_KEY: "wrong_key_01234567890123456789012345" };
  await assert.rejects(
    () => storeAvatar(pngFile, { env: badKeyEnv }),
    (err) => {
      assert.ok(err instanceof AvatarUploadError);
      assert.ok(!err.message.includes("wrong_key"));
      assert.ok(!err.message.includes("127.0.0.1"));
      return true;
    },
  );
}
