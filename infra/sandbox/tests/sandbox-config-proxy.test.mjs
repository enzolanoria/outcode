import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { test } from "node:test";
import { URL } from "node:url";
import {
  createSandboxProxyServer,
  DEFAULT_HEADERS_TIMEOUT_MS,
  DEFAULT_KEEP_ALIVE_TIMEOUT_MS,
  DEFAULT_REQUEST_TIMEOUT_MS,
} from "../auth-proxy/server.mjs";
import { patchJobSource } from "../patch-job-oom.mjs";

function readSandboxFile(relativePath) {
  return readFileSync(new URL(`../${relativePath}`, import.meta.url), "utf8");
}

function listenEphemeral(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve(addr.port);
    });
  });
}

function closeServer(server) {
  return new Promise((resolve) => server.close(() => resolve()));
}

test("infra/sandbox blueprints enforce Option B runtime pins, isolate v2.7 build/config, internal network isolation, and concurrency 1", () => {
  const runtimes = JSON.parse(readSandboxFile("runtimes.json"));
  const dockerfilePiston = readSandboxFile("Dockerfile.piston");
  const dockerfileProxy = readSandboxFile("Dockerfile.proxy");
  const compose = readSandboxFile("compose.sandbox.yaml");
  const cloudInit = readSandboxFile("cloud-init.yaml");
  const entrypoint = readSandboxFile("piston-entrypoint.sh");

  // Finding #1: isolate v2.7 links libcap + libseccomp; build only isolate + default.cf; runtime has libseccomp2.
  assert.match(dockerfilePiston, /libseccomp-dev/);
  assert.match(dockerfilePiston, /make -C \/tmp\/isolate .*isolate default\.cf/);
  const runtimeSection = dockerfilePiston.split("AS runtime")[1] ?? "";
  assert.match(runtimeSection, /libseccomp2/);

  // Finding #2: mandatory .env, pkg-info.json, and .ppman-installed files written for all 3 runtimes (gcc, python, node).
  assert.equal((runtimeSection.match(/>\s*"\$\{(?:GCC|PY|NODE)_DIR\}\/\.env"/g) ?? []).length, 3);
  assert.equal(
    (runtimeSection.match(/touch "\$\{(?:GCC|PY|NODE)_DIR\}\/\.ppman-installed"/g) ?? []).length,
    3,
  );
  assert.equal(
    (runtimeSection.match(/>\s*"\$\{(?:GCC|PY|NODE)_DIR\}\/pkg-info\.json"/g) ?? []).length,
    3,
  );

  // Finding #3: /var/local/lib/isolate & /run/isolate/locks created and explicit UID range replaces subid_user.
  assert.match(runtimeSection, /mkdir -p \/var\/local\/lib\/isolate \/run\/isolate\/locks/);
  assert.match(runtimeSection, /subid_user/);
  assert.match(runtimeSection, /first_uid = 60000/);
  assert.match(runtimeSection, /first_gid = 60000/);
  assert.match(runtimeSection, /num_boxes = 1000/);

  // Finding #4: no EOL apt nodejs in cloud-init; auth-proxy runs hardened on Node 24 LTS; piston isolated on internal: true network.
  assert.equal(/^\s*-\s*nodejs\s*$/m.test(cloudInit), false);
  assert.match(dockerfileProxy, new RegExp(`NODE_VERSION=${runtimes.runtimes.javascript.version}`));
  assert.match(dockerfileProxy, new RegExp(`NODE_SHA256=${runtimes.runtimes.javascript.sha256}`));
  assert.match(dockerfileProxy, /USER 10050:10050/);

  const pistonServiceBlock = compose.split("  auth-proxy:")[0] ?? "";
  const proxyServiceBlock = compose.split("  auth-proxy:")[1] ?? "";
  assert.equal(/\bports:/m.test(pistonServiceBlock), false, "piston must publish zero host ports");
  assert.match(pistonServiceBlock, /sandbox_internal/);
  assert.match(proxyServiceBlock, /read_only:\s*true/);
  assert.match(proxyServiceBlock, /no-new-privileges:true/);
  assert.match(proxyServiceBlock, /"127\.0\.0\.1:2001:2001"/);
  assert.match(compose, /sandbox_internal:\s*\r?\n\s*driver:\s*bridge\s*\r?\n\s*internal:\s*true/);

  // Finding #5: pinned Ubuntu digest, locked npm ci, immutable nocamel commit pin, no git or libcap-dev in final runtime stage.
  assert.match(runtimes.sandbox.baseImage, /^ubuntu:24\.04@sha256:[a-f0-9]{64}$/);
  assert.match(dockerfilePiston, new RegExp(`UBUNTU_BASE=${runtimes.sandbox.baseImage}`));
  assert.match(dockerfileProxy, new RegExp(`UBUNTU_BASE=${runtimes.sandbox.baseImage}`));
  assert.match(dockerfilePiston, new RegExp(`PISTON_COMMIT=${runtimes.sandbox.pistonCommit}`));
  assert.match(dockerfilePiston, new RegExp(`NOCAMEL_COMMIT=${runtimes.sandbox.nocamelCommit}`));
  assert.match(dockerfilePiston, /npm ci --omit=dev/);
  assert.equal(/\bgit\b/.test(runtimeSection), false, "runtime stage must not install git");
  assert.equal(
    /\blibcap-dev\b/.test(runtimeSection),
    false,
    "runtime stage must not install libcap-dev",
  );

  // Finding #7 & #9: single-job concurrency, 10 MB fsize for g++ STL compile, 1024m piston cap, 128m proxy cap.
  assert.equal(runtimes.resourceBudget.maxConcurrentJobs, 1);
  assert.equal(runtimes.resourceBudget.workerMaxConcurrency, 1);
  assert.match(pistonServiceBlock, /PISTON_MAX_CONCURRENT_JOBS:\s*"1"/);
  assert.match(pistonServiceBlock, /PISTON_DISABLE_NETWORKING:\s*"true"/);
  assert.match(pistonServiceBlock, /PISTON_COMPILE_MEMORY_LIMIT:\s*"536870912"/);
  assert.match(pistonServiceBlock, /PISTON_RUN_MEMORY_LIMIT:\s*"536870912"/);
  assert.match(pistonServiceBlock, /PISTON_MAX_FILE_SIZE:\s*"10485760"/);
  assert.match(pistonServiceBlock, /mem_limit:\s*1024m/);
  assert.match(proxyServiceBlock, /mem_limit:\s*128m/);
  assert.match(proxyServiceBlock, /memswap_limit:\s*128m/);
  assert.equal(runtimes.resourceBudget.proxyContainerMemMb, 128);

  // Finding #8: restart-safe cgroup v2 entrypoint using mkdir -p and dynamic controller discovery.
  assert.match(entrypoint, /mkdir -p "\$\{CGROUP_FS\}\/isolate"/);
  assert.match(entrypoint, /cgroup\.controllers/);
  assert.match(entrypoint, /for required in memory pids/);
});

test("patch-job-oom.mjs patches exactly once, is idempotent, and fails loudly on missing or duplicate anchors", () => {
  const sampleJob = [
    "    async safe_call() {",
    "        let cpu_time_stat = null;",
    "        let wall_time_stat = null;",
    "        for (const line of lines) {",
    "            if (!line) continue;",
    "                switch (key) {",
    "                    case 'cg-mem':",
    "                        break;",
    "                }",
    "        }",
    "        return {",
    "            cpu_time: cpu_time_stat,",
    "            wall_time: wall_time_stat,",
    "        };",
    "    }",
  ].join("\n");

  const first = patchJobSource(sampleJob);
  assert.equal(first.changed, true);
  assert.match(first.source, /let oom_killed = false;/);
  assert.match(first.source, /case 'cg-oom-killed':\n\s+oom_killed = value === '1';/);
  assert.match(first.source, /oom_killed,/);

  // Idempotent on second call.
  const second = patchJobSource(first.source);
  assert.equal(second.changed, false);
  assert.equal(second.source, first.source);

  // Fails loudly on missing anchor.
  assert.throws(() => patchJobSource("function nope() {}"), /Expected exactly 1 match/);

  // Fails loudly on duplicate anchor.
  assert.throws(
    () => patchJobSource(`${sampleJob}\n${sampleJob}`),
    /Expected exactly 1 match .* found 2/,
  );
});

test("auth-proxy enforces timing-safe auth, allowlist, WebSocket rejection, body/response caps, stack stripping, and timeouts", async () => {
  assert.throws(() => createSandboxProxyServer({ authToken: "too-short" }), /at least 32/);

  const token = randomBytes(32).toString("hex");
  let upstreamMode = "ok";

  const mockUpstream = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      if (upstreamMode === "stack_error") {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ stack: "SyntaxError: SECRET_INTERNAL_STACK at /piston_api" }));
        return;
      }
      if (upstreamMode === "huge_response") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ run: { stdout: "A".repeat(4_096) } }));
        return;
      }
      if (upstreamMode === "stall") {
        // Deliberately hang to verify upstream timeout -> 504.
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          method: req.method,
          path: req.url,
          receivedBytes: Buffer.concat(chunks).length,
        }),
      );
    });
  });

  const upstreamPort = await listenEphemeral(mockUpstream);
  const proxy = createSandboxProxyServer({
    authToken: token,
    upstreamHost: "127.0.0.1",
    upstreamPort,
    maxBodyBytes: 512,
    maxResponseBytes: 1_024,
    upstreamTimeoutMs: 250,
  });

  assert.equal(proxy.headersTimeout, DEFAULT_HEADERS_TIMEOUT_MS);
  assert.equal(proxy.requestTimeout, DEFAULT_REQUEST_TIMEOUT_MS);
  assert.equal(proxy.keepAliveTimeout, DEFAULT_KEEP_ALIVE_TIMEOUT_MS);

  const proxyPort = await listenEphemeral(proxy);
  const base = `http://127.0.0.1:${proxyPort}`;

  try {
    // 1. Missing and wrong Bearer tokens rejected with 401.
    assert.equal((await fetch(`${base}/api/v2/runtimes`)).status, 401);
    assert.equal(
      (
        await fetch(`${base}/api/v2/runtimes`, {
          headers: { Authorization: `Bearer ${"0".repeat(64)}` },
        })
      ).status,
      401,
    );

    // 2. Non-allowlisted routes/methods rejected with 404 even when authenticated.
    for (const [method, reqPath] of [
      ["GET", "/api/v2/packages"],
      ["POST", "/api/v2/packages"],
      ["GET", "/api/v2/connect"],
      ["DELETE", "/api/v2/execute"],
      ["POST", "/api/v2/runtimes"],
      ["GET", "/"],
    ]) {
      const res = await fetch(`${base}${reqPath}`, {
        method,
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(res.status, 404, `Expected 404 for ${method} ${reqPath}`);
    }

    // 3. WebSocket upgrade destroyed immediately.
    const wsRejected = await new Promise((resolve) => {
      const sock = net.connect(proxyPort, "127.0.0.1", () => {
        sock.write(
          `GET /api/v2/connect HTTP/1.1\r\nHost: 127.0.0.1:${proxyPort}\r\nAuthorization: Bearer ${token}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n`,
        );
      });
      let received = "";
      sock.on("data", (d) => {
        received += d.toString("utf8");
      });
      sock.on("close", () => resolve(!received.includes("101 Switching Protocols")));
      sock.on("error", () => resolve(true));
    });
    assert.equal(wsRejected, true);

    // 4. Authorized GET /api/v2/runtimes and POST /api/v2/execute succeed with hardened headers.
    const rtRes = await fetch(`${base}/api/v2/runtimes`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(rtRes.status, 200);
    assert.equal(rtRes.headers.get("cache-control"), "no-store");
    assert.equal(rtRes.headers.get("x-content-type-options"), "nosniff");
    assert.equal((await rtRes.json()).path, "/api/v2/runtimes");

    const execRes = await fetch(`${base}/api/v2/execute?ignored=1`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ language: "python", version: "3.12.3", files: [] }),
    });
    assert.equal(execRes.status, 200);
    const execJson = await execRes.json();
    assert.equal(execJson.path, "/api/v2/execute");

    // 5. Upstream Express stack trace is stripped cleanly.
    upstreamMode = "stack_error";
    const errRes = await fetch(`${base}/api/v2/execute`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(errRes.status, 400);
    const errText = await errRes.text();
    assert.equal(errText.includes("SECRET_INTERNAL_STACK"), false);

    // 6. Oversized upstream response fails cleanly with 502 instead of returning truncated JSON.
    upstreamMode = "huge_response";
    const hugeRes = await fetch(`${base}/api/v2/execute`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(hugeRes.status, 502);
    assert.equal((await hugeRes.json()).error, "sandbox_response_too_large");

    // 7. Oversized request body rejected with 413 (both Content-Length and chunked transfer).
    upstreamMode = "ok";
    const bigClRes = await fetch(`${base}/api/v2/execute`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "x".repeat(1_024),
    });
    assert.equal(bigClRes.status, 413);

    const chunkedStatus = await new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: "127.0.0.1",
          port: proxyPort,
          path: "/api/v2/execute",
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            "Transfer-Encoding": "chunked",
          },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      );
      req.on("error", () => {
        // Expected if socket closes right after 413 response.
      });
      req.write("y".repeat(300));
      req.write("y".repeat(400));
      req.end();
      setTimeout(() => reject(new Error("Chunked 413 timed out")), 3_000).unref();
    });
    assert.equal(chunkedStatus, 413);

    // 8. Upstream stall returns 504 sandbox_timeout cleanly.
    upstreamMode = "stall";
    const timeoutRes = await fetch(`${base}/api/v2/execute`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(timeoutRes.status, 504);
    assert.equal((await timeoutRes.json()).error, "sandbox_timeout");
  } finally {
    await closeServer(proxy);
    await closeServer(mockUpstream);
  }
});
