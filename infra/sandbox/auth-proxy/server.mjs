#!/usr/bin/env node
/**
 * Minimal, zero-dependency, non-root authentication proxy for Piston.
 *
 * Enforces:
 *   1. Constant-time SHA-256 Bearer token verification via crypto.timingSafeEqual.
 *   2. Strict route & method allowlist: GET /api/v2/runtimes and POST /api/v2/execute ONLY
 *      (blocks /api/v2/packages, WebSocket /api/v2/connect, and all other endpoints).
 *   3. Streaming 128 KiB request body limit (HTTP 413 + Connection: close, no infinite drain).
 *   4. Strict 512 KiB upstream response cap (HTTP 502 on overflow — never truncated JSON).
 *   5. Bounded HTTP server & upstream timeouts and sanitized JSON errors (strips Express stacks).
 *   6. Zero logging of submitted sourceCode, stdin, or auth tokens.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import http from "node:http";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

export const DEFAULT_MAX_BODY_BYTES = 131_072; // 128 KiB
export const DEFAULT_MAX_RESPONSE_BYTES = 524_288; // 512 KiB
export const DEFAULT_UPSTREAM_TIMEOUT_MS = 30_000;
export const DEFAULT_HEADERS_TIMEOUT_MS = 10_000;
export const DEFAULT_REQUEST_TIMEOUT_MS = 35_000;
export const DEFAULT_KEEP_ALIVE_TIMEOUT_MS = 5_000;

export function createSandboxProxyServer(options) {
  const authToken = (options.authToken ?? "").trim();
  if (authToken.length < 32) {
    throw new Error("[sandbox-proxy] PISTON_AUTH_TOKEN must be at least 32 characters.");
  }

  const upstreamHost = options.upstreamHost ?? "piston";
  const upstreamPort = options.upstreamPort ?? 2000;
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_MAX_RESPONSE_BYTES;
  const upstreamTimeoutMs = options.upstreamTimeoutMs ?? DEFAULT_UPSTREAM_TIMEOUT_MS;

  const expectedDigest = createHash("sha256").update(authToken, "utf8").digest();

  function isAuthorized(req) {
    const header = req.headers.authorization;
    if (typeof header !== "string" || !header.startsWith("Bearer ")) {
      return false;
    }
    const provided = header.slice("Bearer ".length).trim();
    if (provided.length < 32 || provided.length > 256) {
      return false;
    }
    const providedDigest = createHash("sha256").update(provided, "utf8").digest();
    return timingSafeEqual(providedDigest, expectedDigest);
  }

  function sendJson(res, status, payload, extraHeaders = {}) {
    if (res.headersSent || res.writableEnded) return;
    const body = JSON.stringify(payload);
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Length": Buffer.byteLength(body, "utf8"),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    });
    res.end(body);
  }

  function readBoundedBody(req, limitBytes) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let total = 0;
      let settled = false;

      req.on("data", (chunk) => {
        if (settled) return;
        total += chunk.length;
        if (total > limitBytes) {
          settled = true;
          req.pause();
          reject({ code: "PAYLOAD_TOO_LARGE" });
          return;
        }
        chunks.push(chunk);
      });
      req.on("end", () => {
        if (settled) return;
        settled = true;
        resolve(Buffer.concat(chunks));
      });
      req.on("error", () => {
        if (settled) return;
        settled = true;
        reject({ code: "READ_ERROR" });
      });
      req.on("aborted", () => {
        if (settled) return;
        settled = true;
        reject({ code: "READ_ERROR" });
      });
    });
  }

  function forwardToPiston(method, reqPath, bodyBuf) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const upstreamReq = http.request(
        {
          hostname: upstreamHost,
          port: upstreamPort,
          path: reqPath,
          method,
          timeout: upstreamTimeoutMs,
          headers:
            method === "POST"
              ? {
                  "Content-Type": "application/json",
                  "Content-Length": bodyBuf.length,
                }
              : {},
        },
        (upstreamRes) => {
          const chunks = [];
          let total = 0;

          upstreamRes.on("data", (chunk) => {
            if (settled) return;
            total += chunk.length;
            if (total > maxResponseBytes) {
              settled = true;
              upstreamRes.destroy();
              upstreamReq.destroy();
              reject({ code: "UPSTREAM_RESPONSE_TOO_LARGE" });
              return;
            }
            chunks.push(chunk);
          });
          upstreamRes.on("end", () => {
            if (settled) return;
            settled = true;
            resolve({
              status: upstreamRes.statusCode ?? 502,
              body: Buffer.concat(chunks),
            });
          });
          upstreamRes.on("error", () => {
            if (settled) return;
            settled = true;
            reject({ code: "UPSTREAM_ERROR" });
          });
        },
      );

      upstreamReq.on("timeout", () => {
        if (settled) return;
        settled = true;
        upstreamReq.destroy();
        reject({ code: "UPSTREAM_TIMEOUT" });
      });
      upstreamReq.on("error", () => {
        if (settled) return;
        settled = true;
        reject({ code: "UPSTREAM_ERROR" });
      });

      if (method === "POST" && bodyBuf.length > 0) {
        upstreamReq.write(bodyBuf);
      }
      upstreamReq.end();
    });
  }

  const server = http.createServer(async (req, res) => {
    const method = req.method ?? "";
    const pathname = (req.url ?? "").split("?")[0];

    if (!isAuthorized(req)) {
      return sendJson(res, 401, { error: "unauthorized" });
    }

    const allowed =
      (method === "GET" && pathname === "/api/v2/runtimes") ||
      (method === "POST" && pathname === "/api/v2/execute");
    if (!allowed) {
      return sendJson(res, 404, { error: "not_found" });
    }

    let bodyBuf = Buffer.alloc(0);
    if (method === "POST") {
      const contentLength = Number(req.headers["content-length"]);
      if (Number.isFinite(contentLength) && contentLength > maxBodyBytes) {
        sendJson(res, 413, { error: "payload_too_large" }, { Connection: "close" });
        req.socket?.end();
        return;
      }
      try {
        bodyBuf = await readBoundedBody(req, maxBodyBytes);
      } catch (err) {
        if (err && err.code === "PAYLOAD_TOO_LARGE") {
          sendJson(res, 413, { error: "payload_too_large" }, { Connection: "close" });
          res.once("finish", () => req.destroy());
          return;
        }
        return sendJson(res, 400, { error: "invalid_request" });
      }
    }

    try {
      const upstream = await forwardToPiston(method, pathname, bodyBuf);
      if (upstream.status >= 400) {
        // Never forward raw Express stack traces from Piston.
        return sendJson(res, upstream.status === 400 ? 400 : 502, {
          error: upstream.status === 400 ? "bad_sandbox_request" : "sandbox_upstream_error",
        });
      }
      res.writeHead(upstream.status, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": upstream.body.length,
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(upstream.body);
    } catch (err) {
      if (err && err.code === "UPSTREAM_TIMEOUT") {
        return sendJson(res, 504, { error: "sandbox_timeout" });
      }
      if (err && err.code === "UPSTREAM_RESPONSE_TOO_LARGE") {
        return sendJson(res, 502, { error: "sandbox_response_too_large" });
      }
      return sendJson(res, 502, { error: "sandbox_unavailable" });
    }
  });

  server.headersTimeout = options.headersTimeoutMs ?? DEFAULT_HEADERS_TIMEOUT_MS;
  server.requestTimeout = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS;
  server.keepAliveTimeout = options.keepAliveTimeoutMs ?? DEFAULT_KEEP_ALIVE_TIMEOUT_MS;

  // Reject all WebSocket upgrades (e.g., Piston /api/v2/connect) unconditionally.
  server.on("upgrade", (_req, socket) => {
    socket.destroy();
  });

  return server;
}

const isCli =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isCli) {
  const bindHost = process.env.PROXY_BIND_HOST ?? "127.0.0.1";
  const bindPort = Number.parseInt(process.env.PROXY_PORT ?? "2001", 10);
  const upstreamHost = process.env.PISTON_UPSTREAM_HOST ?? "piston";
  const upstreamPort = Number.parseInt(process.env.PISTON_UPSTREAM_PORT ?? "2000", 10);

  let server;
  try {
    server = createSandboxProxyServer({
      authToken: process.env.PISTON_AUTH_TOKEN,
      upstreamHost,
      upstreamPort,
    });
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }

  server.listen(bindPort, bindHost, () => {
    console.log(`[sandbox-proxy] Listening on http://${bindHost}:${bindPort}`);
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      server.close(() => process.exit(0));
    });
  }
}
