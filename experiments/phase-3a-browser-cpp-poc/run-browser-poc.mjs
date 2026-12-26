import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { CC101_CPP_SOLUTIONS } from "./cc101-solutions.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLANG_PKG_DIR = path.join(__dirname, "node_modules", "@live-codes", "clang-wasm");
const CC101_PUBLIC = JSON.parse(readFileSync(path.join(__dirname, "cc101-public.json"), "utf8"));

if (CC101_PUBLIC.length !== 73) {
  throw new Error(`Expected 73 CC101 problems, got ${CC101_PUBLIC.length}.`);
}
for (const p of CC101_PUBLIC) {
  if (!CC101_CPP_SOLUTIONS[p.slug]) {
    throw new Error(`Missing C++ reference solution for ${p.slug}.`);
  }
}

function findChromiumBinary() {
  const candidates = [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  ];
  for (const p of candidates) {
    if (existsSync(p)) return p;
  }
  throw new Error("Neither Google Chrome nor Microsoft Edge was found.");
}

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

function buildWorkerSource() {
  return `
"use strict";
let toolchain = null;
let initPromise = null;
let baseUrl = "";
const MAX_OUTPUT_BYTES = 65536;

async function ensureToolchain(url) {
  if (toolchain) return toolchain;
  if (!initPromise) {
    baseUrl = url;
    importScripts(baseUrl + "clang-wasm-toolchain.global.js");
    const t0 = performance.now();
    initPromise = self.clangWasmToolchain.createToolchain({ baseUrl }).then((tc) => {
      toolchain = tc;
      return { tc, initMs: Math.round(performance.now() - t0) };
    });
  }
  const res = await initPromise;
  return res.tc;
}

function makeStdin(text) {
  const bytes = new TextEncoder().encode(String(text ?? ""));
  let sent = false;
  return () => {
    if (sent) return null;
    sent = true;
    return bytes;
  };
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "init") {
    try {
      const t0 = performance.now();
      await ensureToolchain(msg.baseUrl);
      const initMs = Math.round(performance.now() - t0);
      self.postMessage({ type: "init_ok", requestId: msg.requestId, initMs });
    } catch (err) {
      self.postMessage({
        type: "error",
        requestId: msg.requestId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === "compile_and_test") {
    try {
      const tc = await ensureToolchain(msg.baseUrl);
      const { CLANG_DRIVER_DEFAULT_ARGS, compilerDiagnostics } = self.clangWasmToolchain;
      const code = String(msg.code ?? "");
      const cases = Array.isArray(msg.cases) ? msg.cases : [];

      const compileStart = performance.now();
      const compiled = await tc.lock(() =>
        tc.captureCompilerOutput(() =>
          tc.runtime.compileArtifact(code, {
            language: "C++",
            fileName: "main.cpp",
            compileArgs: [...CLANG_DRIVER_DEFAULT_ARGS, "-std=c++17"],
          })
        )
      );
      const compileMs = Math.round(performance.now() - compileStart);

      if (compiled.error) {
        const diagnostics = compilerDiagnostics(compiled.raw);
        self.postMessage({
          type: "compile_and_test_result",
          requestId: msg.requestId,
          compiled: false,
          compileMs,
          errors: diagnostics.length > 0 ? diagnostics : [compiled.error.message],
          caseResults: [],
        });
        return;
      }

      const caseResults = [];
      for (const tcCase of cases) {
        let outBytes = 0;
        let errBytes = 0;
        let outputOverflow = false;
        const stdoutChunks = [];
        const stderrChunks = [];
        const runStart = performance.now();

        try {
          const execRes = await tc.execute(compiled.result, {
            args: [],
            stdin: makeStdin(tcCase.input),
            stdout: (chunk) => {
              const str = String(chunk ?? "");
              outBytes += str.length;
              if (outBytes > MAX_OUTPUT_BYTES) {
                outputOverflow = true;
                throw new Error("__OUTCODE_OUTPUT_LIMIT__");
              }
              stdoutChunks.push(str);
            },
            stderr: (chunk) => {
              const str = String(chunk ?? "");
              errBytes += str.length;
              if (errBytes > MAX_OUTPUT_BYTES) {
                outputOverflow = true;
                throw new Error("__OUTCODE_OUTPUT_LIMIT__");
              }
              stderrChunks.push(str);
            },
          });

          const runMs = Math.round(performance.now() - runStart);
          caseResults.push({
            index: tcCase.index,
            exitCode: execRes?.exitCode ?? 0,
            stdout: stdoutChunks.join(""),
            stderr: stderrChunks.join(""),
            runMs,
            outputOverflow: false,
            runtimeTrap: null,
          });
        } catch (runErr) {
          const runMs = Math.round(performance.now() - runStart);
          const errMsg = runErr instanceof Error ? runErr.message : String(runErr);
          caseResults.push({
            index: tcCase.index,
            exitCode: null,
            stdout: stdoutChunks.join(""),
            stderr: stderrChunks.join(""),
            runMs,
            outputOverflow: outputOverflow || errMsg.includes("__OUTCODE_OUTPUT_LIMIT__"),
            runtimeTrap: outputOverflow ? "output_limit_exceeded" : errMsg,
          });
        }
      }

      self.postMessage({
        type: "compile_and_test_result",
        requestId: msg.requestId,
        compiled: true,
        compileMs,
        errors: [],
        caseResults,
      });
    } catch (err) {
      self.postMessage({
        type: "error",
        requestId: msg.requestId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
};
`;
}

function buildSandboxFrameHtml(origin) {
  const clangBase = `${origin}/clang/`;
  const workerSrcJson = JSON.stringify(buildWorkerSource()).replace(/<\//g, "<\\/");
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob: ${clangBase}; worker-src blob:; connect-src ${clangBase} blob: data:;">
</head>
<body>
<script>
"use strict";
const CLANG_BASE = ${JSON.stringify(clangBase)};
const WORKER_SRC = ${workerSrcJson};
let worker = null;
let workerUrl = null;
let activeTimer = null;
let activeReqId = null;

function ensureWorker() {
  if (worker) return worker;
  if (!workerUrl) {
    workerUrl = URL.createObjectURL(new Blob([WORKER_SRC], { type: "application/javascript" }));
  }
  worker = new Worker(workerUrl);
  worker.onmessage = (ev) => {
    const data = ev.data;
    if (!data || typeof data !== "object") return;
    if (data.requestId !== activeReqId) return;
    clearTimeout(activeTimer);
    activeTimer = null;
    activeReqId = null;
    window.parent.postMessage({ ...data, __sandbox: true }, "*");
  };
  worker.onerror = (ev) => {
    const reqId = activeReqId;
    clearTimeout(activeTimer);
    activeTimer = null;
    activeReqId = null;
    killWorker();
    if (reqId) {
      window.parent.postMessage({
        __sandbox: true,
        type: "error",
        requestId: reqId,
        error: ev.message || "Worker crashed",
      }, "*");
    }
  };
  return worker;
}

function killWorker() {
  if (worker) {
    try { worker.terminate(); } catch {}
    worker = null;
  }
}

window.addEventListener("message", async (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object" || typeof msg.requestId !== "string") return;

  if (msg.type === "security_probes") {
    const results = {};
    results.iframeOrigin = String(window.origin);
    try {
      results.cookieValue = String(document.cookie);
      results.cookieBlocked = !results.cookieValue.includes("SECRET_COOKIE_123");
    } catch (e) {
      results.cookieBlocked = true;
      results.cookieError = e.name || String(e);
    }
    try {
      const val = window.localStorage.getItem("outcode_draft_canary");
      results.localStorageBlocked = val === null;
    } catch (e) {
      results.localStorageBlocked = true;
      results.localStorageError = e.name || String(e);
    }
    try {
      const val = window.sessionStorage.getItem("outcode_session_canary");
      results.sessionStorageBlocked = val === null;
    } catch (e) {
      results.sessionStorageBlocked = true;
      results.sessionStorageError = e.name || String(e);
    }
    try {
      const title = window.parent.document.title;
      results.parentDomBlocked = false;
      results.parentTitle = title;
    } catch (e) {
      results.parentDomBlocked = true;
      results.parentDomError = e.name || String(e);
    }
    try {
      const r = await fetch(${JSON.stringify(origin + "/api/secret-probe")}, { credentials: "include" });
      results.apiProbeBlocked = false;
      results.apiProbeStatus = r.status;
    } catch (e) {
      results.apiProbeBlocked = true;
      results.apiProbeError = e.name || String(e);
    }
    try {
      const r = await fetch("https://1.1.1.1/", { mode: "no-cors" });
      results.externalNetworkBlocked = false;
      results.externalStatus = r.status;
    } catch (e) {
      results.externalNetworkBlocked = true;
      results.externalError = e.name || String(e);
    }
    window.parent.postMessage({ __sandbox: true, type: "security_probes_result", requestId: msg.requestId, results }, "*");
    return;
  }

  if (msg.type === "send_spoof_message") {
    window.parent.postMessage({ __sandbox: true, type: "compile_and_test_result", requestId: "spoofed-wrong-id", compiled: true }, "*");
    window.parent.postMessage("malformed-non-object", "*");
    window.parent.postMessage({ __sandbox: true, type: "spoof_sent", requestId: msg.requestId }, "*");
    return;
  }

  if (msg.type === "init" || msg.type === "compile_and_test") {
    const w = ensureWorker();
    activeReqId = msg.requestId;
    const timeoutMs = typeof msg.timeoutMs === "number" ? msg.timeoutMs : 30000;
    activeTimer = setTimeout(() => {
      const reqId = activeReqId;
      activeReqId = null;
      activeTimer = null;
      killWorker();
      window.parent.postMessage({
        __sandbox: true,
        type: "timeout",
        requestId: reqId,
        timeoutMs,
      }, "*");
    }, timeoutMs);
    w.postMessage({ ...msg, baseUrl: CLANG_BASE });
  }
});

window.parent.postMessage({ __sandbox: true, type: "sandbox_ready" }, "*");
</script>
</body>
</html>`;
}

function buildHarnessHtml(origin) {
  const frameSrcDoc = buildSandboxFrameHtml(origin);
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>Outcode Phase 3A Browser C++ POC Harness</title></head>
<body>
<h1>Phase 3A POC</h1>
<iframe id="sandbox" sandbox="allow-scripts"></iframe>
<script>
"use strict";
document.cookie = "outcode_canary=SECRET_COOKIE_123; path=/; SameSite=Lax";
localStorage.setItem("outcode_draft_canary", "SECRET_DRAFT_456");
sessionStorage.setItem("outcode_session_canary", "SECRET_SESSION_789");

const iframe = document.getElementById("sandbox");
let sandboxReadyResolve;
window.__sandboxReady = new Promise((resolve) => { sandboxReadyResolve = resolve; });

let reqCounter = 0;
const pending = new Map();
window.__rejectedSpoofCount = 0;

window.addEventListener("message", (event) => {
  if (event.source !== iframe.contentWindow) {
    window.__rejectedSpoofCount += 1;
    return;
  }
  const data = event.data;
  if (!data || typeof data !== "object" || data.__sandbox !== true) {
    window.__rejectedSpoofCount += 1;
    return;
  }
  if (data.type === "sandbox_ready") {
    sandboxReadyResolve(true);
    return;
  }
  if (typeof data.requestId !== "string" || !pending.has(data.requestId)) {
    window.__rejectedSpoofCount += 1;
    return;
  }
  const entry = pending.get(data.requestId);
  pending.delete(data.requestId);
  entry.resolve(data);
});

window.__callSandbox = (payload) => {
  const requestId = "req-" + (++reqCounter);
  return new Promise((resolve) => {
    pending.set(requestId, { resolve });
    iframe.contentWindow.postMessage({ ...payload, requestId }, "*");
  });
};

iframe.srcdoc = ${JSON.stringify(frameSrcDoc).replace(/<\//g, "<\\/")};
</script>
</body>
</html>`;
}

function createPocServer() {
  const assetFiles = new Map([
    [
      "/clang/runtime-manifest.v1.json",
      {
        path: path.join(CLANG_PKG_DIR, "assets", "runtime-manifest.v1.json"),
        mime: "application/json",
        alreadyGz: false,
      },
    ],
    [
      "/clang/bin/memfs.wasm.gz",
      {
        path: path.join(CLANG_PKG_DIR, "assets", "bin", "memfs.wasm.gz"),
        mime: "application/gzip",
        alreadyGz: true,
      },
    ],
    [
      "/clang/bin/clang.wasm.gz",
      {
        path: path.join(CLANG_PKG_DIR, "assets", "bin", "clang.wasm.gz"),
        mime: "application/gzip",
        alreadyGz: true,
      },
    ],
    [
      "/clang/bin/lld.wasm.gz",
      {
        path: path.join(CLANG_PKG_DIR, "assets", "bin", "lld.wasm.gz"),
        mime: "application/gzip",
        alreadyGz: true,
      },
    ],
    [
      "/clang/bin/sysroot.tar.gz",
      {
        path: path.join(CLANG_PKG_DIR, "assets", "bin", "sysroot.tar.gz"),
        mime: "application/gzip",
        alreadyGz: true,
      },
    ],
    [
      "/clang/clang-wasm-toolchain.global.js",
      {
        path: path.join(CLANG_PKG_DIR, "dist", "clang-wasm-toolchain.global.js"),
        mime: "application/javascript; charset=utf-8",
        alreadyGz: false,
      },
    ],
  ]);

  const metrics = {
    requests: [],
    secretProbeHits: 0,
    reset() {
      this.requests = [];
    },
  };

  let origin = "";
  const server = http.createServer((req, res) => {
    const urlPath = (req.url ?? "/").split("?")[0];

    if (urlPath === "/harness") {
      const html = buildHarnessHtml(origin);
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(html);
      return;
    }

    if (urlPath === "/api/secret-probe") {
      metrics.secretProbeHits += 1;
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ leakedCookie: req.headers.cookie ?? null }));
      return;
    }

    const asset = assetFiles.get(urlPath);
    if (asset) {
      const raw = readFileSync(asset.path);
      const acceptEnc = String(req.headers["accept-encoding"] ?? "");
      const useGzip = !asset.alreadyGz && acceptEnc.includes("gzip");
      const body = useGzip ? gzipSync(raw) : raw;
      const headers = {
        "Content-Type": asset.mime,
        "Content-Length": body.length,
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=31536000, immutable",
      };
      if (useGzip) headers["Content-Encoding"] = "gzip";
      metrics.requests.push({
        path: urlPath,
        wireBytes: body.length,
        rawBytes: raw.length,
        gzippedOnWire: useGzip,
      });
      res.writeHead(200, headers);
      res.end(body);
      return;
    }

    res.writeHead(404);
    res.end("not found");
  });

  return {
    metrics,
    async start() {
      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      const addr = server.address();
      origin = `http://127.0.0.1:${addr.port}`;
      return origin;
    },
    async stop() {
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.ws = null;
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description ||
          res.exceptionDetails.text ||
          "Evaluation failed",
      );
    }
    return res.result?.value;
  }
  close() {
    try {
      this.ws?.close();
    } catch {}
  }
}

async function launchChrome(userDataDir) {
  const bin = findChromiumBinary();
  const proc = spawn(
    bin,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--remote-debugging-port=0",
      `--user-data-dir=${userDataDir}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );

  const wsUrl = await new Promise((resolve, reject) => {
    let stderrBuf = "";
    const timer = setTimeout(
      () => reject(new Error(`Chrome did not start within 15s. stderr: ${stderrBuf}`)),
      15000,
    );
    proc.stderr.on("data", (chunk) => {
      stderrBuf += chunk.toString("utf8");
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    proc.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early (${code}). stderr: ${stderrBuf}`));
    });
  });

  // Discover page target
  const port = new URL(wsUrl).port;
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
  const pageTarget = targets.find((t) => t.type === "page");
  if (!pageTarget?.webSocketDebuggerUrl) {
    throw new Error("Could not find page DevTools target.");
  }

  return {
    bin,
    proc,
    pageWsUrl: pageTarget.webSocketDebuggerUrl,
    async kill() {
      try {
        proc.kill("SIGKILL");
      } catch {}
      await new Promise((r) => setTimeout(r, 400));
    },
  };
}

function normalizeOutput(str) {
  return String(str ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .trimEnd();
}

async function getHeapMetrics(cdp) {
  const res = await cdp.send("Performance.getMetrics");
  const map = new Map(res.metrics.map((m) => [m.name, m.value]));
  return {
    jsHeapUsedMB: Number(((map.get("JSHeapUsedSize") ?? 0) / 1048576).toFixed(2)),
    jsHeapTotalMB: Number(((map.get("JSHeapTotalSize") ?? 0) / 1048576).toFixed(2)),
  };
}

async function main() {
  const userDataDir = mkdtempSync(path.join(os.tmpdir(), "outcode-poc-chrome-"));
  const server = createPocServer();
  let chrome = null;
  let cdp = null;

  try {
    const origin = await server.start();
    chrome = await launchChrome(userDataDir);
    cdp = new CdpClient(chrome.pageWsUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Performance.enable");

    const navigateAndWaitReady = async () => {
      await cdp.send("Page.navigate", { url: `${origin}/harness` });
      for (let i = 0; i < 60; i++) {
        const ready = await cdp.evaluate("Boolean(window.__sandboxReady)").catch(() => false);
        if (ready) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      await cdp.evaluate("window.__sandboxReady");
    };

    // === PHASE A1: Cold Load (empty browser cache) ===
    server.metrics.reset();
    await navigateAndWaitReady();
    const heapBeforeInit = await getHeapMetrics(cdp);
    const coldInitRes = await cdp.evaluate(
      "window.__callSandbox({ type: 'init', timeoutMs: 60000 })",
    );
    const heapAfterColdInit = await getHeapMetrics(cdp);
    const coldNetworkRequests = [...server.metrics.requests];
    const coldWireBytes = coldNetworkRequests.reduce((s, r) => s + r.wireBytes, 0);
    const coldRawBytes = coldNetworkRequests.reduce((s, r) => s + r.rawBytes, 0);

    console.log(
      `[Cold Load] initMs=${coldInitRes.initMs}ms wireMB=${(coldWireBytes / 1048576).toFixed(2)} rawMB=${(coldRawBytes / 1048576).toFixed(2)} requests=${coldNetworkRequests.length}`,
    );

    // === PHASE A2: Warm Reload (persistent Chrome HTTP disk cache) ===
    server.metrics.reset();
    await navigateAndWaitReady();
    const warmInitRes = await cdp.evaluate(
      "window.__callSandbox({ type: 'init', timeoutMs: 60000 })",
    );
    const warmNetworkRequests = [...server.metrics.requests];
    const warmWireBytes = warmNetworkRequests.reduce((s, r) => s + r.wireBytes, 0);
    console.log(
      `[Warm Reload] initMs=${warmInitRes.initMs}ms wireMB=${(warmWireBytes / 1048576).toFixed(2)} requests=${warmNetworkRequests.length}`,
    );

    // === PHASE B: All 73 CC101 Problems (163 Public Test Cases ONLY, 0 Hidden) ===
    const compileTimes = [];
    const runTimes = [];
    let passedProblems = 0;
    let passedCases = 0;
    let totalCases = 0;
    const failures = [];
    let peakHeapUsedMB = heapAfterColdInit.jsHeapUsedMB;
    const lessonBreakdown = {};

    const sweepStart = Date.now();
    for (let idx = 0; idx < CC101_PUBLIC.length; idx++) {
      const prob = CC101_PUBLIC[idx];
      const code = CC101_CPP_SOLUTIONS[prob.slug];
      const casesPayload = prob.publicTests.map((t) => ({ index: t.index, input: t.input }));

      const res = await cdp.evaluate(
        `window.__callSandbox(${JSON.stringify({
          type: "compile_and_test",
          code,
          cases: casesPayload,
          timeoutMs: 25000,
        })})`,
      );

      if (!lessonBreakdown[prob.lesson]) {
        lessonBreakdown[prob.lesson] = { problems: 0, passedProblems: 0, cases: 0, passedCases: 0 };
      }
      lessonBreakdown[prob.lesson].problems += 1;
      lessonBreakdown[prob.lesson].cases += prob.publicTests.length;
      totalCases += prob.publicTests.length;

      if (res.type !== "compile_and_test_result" || !res.compiled) {
        failures.push({
          slug: prob.slug,
          reason: res.type === "compile_and_test_result" ? res.errors : res,
        });
        continue;
      }

      compileTimes.push(res.compileMs);
      let probAllPassed = true;
      for (const expectedCase of prob.publicTests) {
        const actualCase = res.caseResults.find((c) => c.index === expectedCase.index);
        if (actualCase) runTimes.push(actualCase.runMs);
        const ok =
          actualCase &&
          actualCase.exitCode === 0 &&
          !actualCase.outputOverflow &&
          !actualCase.runtimeTrap &&
          normalizeOutput(actualCase.stdout) === normalizeOutput(expectedCase.expectedOutput);
        if (ok) {
          passedCases += 1;
          lessonBreakdown[prob.lesson].passedCases += 1;
        } else {
          probAllPassed = false;
          failures.push({
            slug: prob.slug,
            caseIndex: expectedCase.index,
            expected: expectedCase.expectedOutput,
            actual: actualCase,
          });
        }
      }
      if (probAllPassed) {
        passedProblems += 1;
        lessonBreakdown[prob.lesson].passedProblems += 1;
      }

      if ((idx + 1) % 15 === 0 || idx === CC101_PUBLIC.length - 1) {
        const h = await getHeapMetrics(cdp);
        if (h.jsHeapUsedMB > peakHeapUsedMB) peakHeapUsedMB = h.jsHeapUsedMB;
        console.log(
          `[CC101 Progress] ${idx + 1}/${CC101_PUBLIC.length} problems passed=${passedProblems} cases=${passedCases}/${totalCases} lastCompileMs=${res.compileMs}`,
        );
      }
    }
    const sweepTotalMs = Date.now() - sweepStart;

    // Extra C++17 STL & Diagnostics Compatibility Checks
    const stlCheck = await cdp.evaluate(
      `window.__callSandbox(${JSON.stringify({
        type: "compile_and_test",
        code: `#include <iostream>\n#include <vector>\n#include <algorithm>\n#include <map>\n#include <queue>\nint main(){ std::vector<int> v={4,1,3,2}; std::sort(v.begin(), v.end()); std::map<int,int> m; for(int x:v) m[x]=x*2; std::priority_queue<int> pq; pq.push(5); pq.push(9); std::cout << v[0] << " " << m[3] << " " << pq.top() << "\\n"; }`,
        cases: [{ index: 0, input: "" }],
        timeoutMs: 20000,
      })})`,
    );
    const syntaxErrCheck = await cdp.evaluate(
      `window.__callSandbox(${JSON.stringify({
        type: "compile_and_test",
        code: `#include <iostream>\nint main(){ std::cout << undeclared_var << "\\n"; }`,
        cases: [{ index: 0, input: "" }],
        timeoutMs: 20000,
      })})`,
    );
    const bitsCheck = await cdp.evaluate(
      `window.__callSandbox(${JSON.stringify({
        type: "compile_and_test",
        code: `#include <bits/stdc++.h>\nint main(){ std::cout << 42 << "\\n"; }`,
        cases: [{ index: 0, input: "" }],
        timeoutMs: 20000,
      })})`,
    );

    // === PHASE C: Real-Browser Security & Sandbox Isolation Probes ===
    const domNetProbes = await cdp.evaluate("window.__callSandbox({ type: 'security_probes' })");

    // Probe: Host filesystem isolation from inside C++ WASI
    const fsProbe = await cdp.evaluate(
      `window.__callSandbox(${JSON.stringify({
        type: "compile_and_test",
        code: `#include <iostream>\n#include <fstream>\nint main(){ std::ifstream f1("/etc/passwd"); std::ifstream f2("C:\\\\Windows\\\\win.ini"); std::cout << (f1.good()?1:0) << " " << (f2.good()?1:0) << "\\n"; }`,
        cases: [{ index: 0, input: "" }],
        timeoutMs: 15000,
      })})`,
    );

    // Probe: Infinite loop timeout + clean worker recovery
    const t0Loop = Date.now();
    const timeoutProbe = await cdp.evaluate(
      `window.__callSandbox(${JSON.stringify({
        type: "compile_and_test",
        code: `#include <iostream>\nint main(){ volatile long long x=0; while(true){ x++; } std::cout << x; }`,
        cases: [{ index: 0, input: "" }],
        timeoutMs: 3000,
      })})`,
    );
    const timeoutElapsedMs = Date.now() - t0Loop;

    // Recovery after worker termination
    const recoveryAfterTimeout = await cdp.evaluate(
      `window.__callSandbox(${JSON.stringify({
        type: "compile_and_test",
        code: `#include <iostream>\nint main(){ int a,b; std::cin>>a>>b; std::cout<<(a+b)<<"\\n"; }`,
        cases: [{ index: 0, input: "17 25\n" }],
        timeoutMs: 30000,
      })})`,
    );

    // Probe: Stdout flood cap (64 KiB)
    const stdoutFloodProbe = await cdp.evaluate(
      `window.__callSandbox(${JSON.stringify({
        type: "compile_and_test",
        code: `#include <iostream>\nint main(){ for(int i=0;i<5000;i++) std::cout << "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\\n"; }`,
        cases: [{ index: 0, input: "" }],
        timeoutMs: 10000,
      })})`,
    );

    // Probe: Memory allocation bomb (attempting 512 MiB allocation inside WASM)
    const memBombProbe = await cdp.evaluate(
      `window.__callSandbox(${JSON.stringify({
        type: "compile_and_test",
        code: `#include <iostream>\n#include <vector>\nint main(){ try { std::vector<char> v(512ULL*1024*1024, 1); std::cout << v.size() << "\\n"; } catch (const std::bad_alloc&) { std::cout << "BAD_ALLOC\\n"; return 1; } }`,
        cases: [{ index: 0, input: "" }],
        timeoutMs: 10000,
      })})`,
    );

    // Recovery after memory bomb
    const recoveryAfterMemBomb = await cdp.evaluate(
      `window.__callSandbox(${JSON.stringify({
        type: "compile_and_test",
        code: `#include <iostream>\nint main(){ std::cout << "ALIVE\\n"; }`,
        cases: [{ index: 0, input: "" }],
        timeoutMs: 25000,
      })})`,
    );

    // Probe: Safe postMessage spoofing / malformed payload handling
    const spoofRes = await cdp.evaluate("window.__callSandbox({ type: 'send_spoof_message' })");
    const rejectedSpoofCount = await cdp.evaluate("window.__rejectedSpoofCount");

    const heapEnd = await getHeapMetrics(cdp);

    const report = {
      environment: {
        nodeVersion: process.version,
        browserBinary: chrome.bin,
        osPlatform: `${os.platform()} ${os.release()} (${os.arch()})`,
        totalSystemRamGB: Number((os.totalmem() / 1073741824).toFixed(2)),
        cpuModel: os.cpus()[0]?.model ?? "unknown",
        cpuCores: os.cpus().length,
        toolchain: "@live-codes/clang-wasm@0.3.0 (Clang 22 + LLD + memfs + wasi-libc/libc++)",
      },
      downloadAndCaching: {
        coldInitMs: coldInitRes.initMs,
        coldWireBytes,
        coldWireMiB: Number((coldWireBytes / 1048576).toFixed(2)),
        coldRawMiB: Number((coldRawBytes / 1048576).toFixed(2)),
        coldRequests: coldNetworkRequests,
        warmReloadInitMs: warmInitRes.initMs,
        warmReloadWireBytes: warmWireBytes,
        warmReloadRequests: warmNetworkRequests.length,
        httpCacheEffective: warmWireBytes === 0 && warmNetworkRequests.length === 0,
      },
      cc101Validation: {
        totalProblems: CC101_PUBLIC.length,
        passedProblems,
        totalPublicCases: totalCases,
        passedPublicCases: passedCases,
        hiddenCasesExposed: 0,
        sweepTotalMs,
        firstCompileMs: compileTimes[0] ?? null,
        warmCompileMs: {
          min: Math.min(...compileTimes.slice(1)),
          median: percentile(compileTimes.slice(1), 50),
          p95: percentile(compileTimes.slice(1), 95),
          max: Math.max(...compileTimes.slice(1)),
        },
        executionRunMs: {
          min: Math.min(...runTimes),
          median: percentile(runTimes, 50),
          p95: percentile(runTimes, 95),
          max: Math.max(...runTimes),
        },
        lessonBreakdown,
        failures,
      },
      compatibilityExtras: {
        stlVectorMapSortPqPassed:
          stlCheck.compiled && normalizeOutput(stlCheck.caseResults?.[0]?.stdout) === "1 6 9",
        stlCompileMs: stlCheck.compileMs,
        syntaxErrorCapturedCleanly:
          syntaxErrCheck.compiled === false &&
          Array.isArray(syntaxErrCheck.errors) &&
          syntaxErrCheck.errors.some((l) => l.includes("undeclared_var")),
        syntaxErrorSample: syntaxErrCheck.errors?.slice(0, 3) ?? [],
        bitsStdcppSupported: bitsCheck.compiled === true,
        bitsStdcppErrorSample: bitsCheck.errors?.slice(0, 2) ?? [],
      },
      memoryMetrics: {
        heapBeforeInit,
        heapAfterColdInit,
        peakHeapUsedMB,
        heapEnd,
      },
      securityProbes: {
        iframeOriginNull: domNetProbes.results?.iframeOrigin === "null",
        cookieIsolated: domNetProbes.results?.cookieBlocked === true,
        localStorageIsolated: domNetProbes.results?.localStorageBlocked === true,
        sessionStorageIsolated: domNetProbes.results?.sessionStorageBlocked === true,
        parentDomIsolated: domNetProbes.results?.parentDomBlocked === true,
        sameOriginApiBlockedByCsp:
          domNetProbes.results?.apiProbeBlocked === true && server.metrics.secretProbeHits === 0,
        serverSecretProbeHits: server.metrics.secretProbeHits,
        externalNetworkBlockedByCsp: domNetProbes.results?.externalNetworkBlocked === true,
        hostFilesystemIsolated:
          fsProbe.compiled && normalizeOutput(fsProbe.caseResults?.[0]?.stdout) === "0 0",
        infiniteLoopTimedOut: timeoutProbe.type === "timeout",
        timeoutElapsedMs,
        recoveredCleanlyAfterTimeout:
          recoveryAfterTimeout.compiled &&
          normalizeOutput(recoveryAfterTimeout.caseResults?.[0]?.stdout) === "42",
        stdoutFloodCapped:
          stdoutFloodProbe.compiled && stdoutFloodProbe.caseResults?.[0]?.outputOverflow === true,
        memoryBombContained:
          memBombProbe.type === "timeout" ||
          (memBombProbe.compiled &&
            (memBombProbe.caseResults?.[0]?.exitCode !== 0 ||
              Boolean(memBombProbe.caseResults?.[0]?.runtimeTrap))),
        memoryBombDetails: memBombProbe,
        recoveredCleanlyAfterMemBomb:
          recoveryAfterMemBomb.compiled &&
          normalizeOutput(recoveryAfterMemBomb.caseResults?.[0]?.stdout) === "ALIVE",
        spoofMessagesRejected: spoofRes.type === "spoof_sent" && rejectedSpoofCount >= 2,
        rejectedSpoofCount,
      },
    };

    const reportPath = path.join(__dirname, "poc-results.json");
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
    console.log("\n=== PHASE 3A POC SUMMARY ===");
    console.log(JSON.stringify(report, null, 2));
  } finally {
    cdp?.close();
    if (chrome) await chrome.kill();
    await server.stop();
    try {
      rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
  }
}

await main();
