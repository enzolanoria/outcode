import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLANG_PKG_DIR = path.join(__dirname, "node_modules", "@live-codes", "clang-wasm");

function findChromiumBinary() {
  for (const p of [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  ]) {
    if (existsSync(p)) return p;
  }
  throw new Error("No Chromium binary found.");
}

function measureChromeProcessTreeMB(rootPid) {
  try {
    const psCmd = `
      $root = ${rootPid};
      $procs = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, WorkingSetSize, PrivatePageCount;
      $pids = [System.Collections.Generic.HashSet[int]]::new();
      [void]$pids.Add($root);
      $changed = $true;
      while ($changed) {
        $changed = $false;
        foreach ($p in $procs) {
          if ($pids.Contains([int]$p.ParentProcessId) -and -not $pids.Contains([int]$p.ProcessId)) {
            [void]$pids.Add([int]$p.ProcessId);
            $changed = $true;
          }
        }
      }
      $matched = $procs | Where-Object { $pids.Contains([int]$_.ProcessId) };
      $ws = ($matched | Measure-Object -Property WorkingSetSize -Sum).Sum;
      $priv = ($matched | Measure-Object -Property PrivatePageCount -Sum).Sum;
      $maxWs = ($matched | Measure-Object -Property WorkingSetSize -Maximum).Maximum;
      [PSCustomObject]@{
        count = $matched.Count;
        totalWorkingSetMB = [math]::Round($ws / 1MB, 1);
        totalPrivateMB = [math]::Round($priv / 1MB, 1);
        maxSingleProcessMB = [math]::Round($maxWs / 1MB, 1);
      } | ConvertTo-Json -Compress
    `;
    const out = execFileSync("powershell.exe", ["-NoProfile", "-Command", psCmd], {
      encoding: "utf8",
      timeout: 5000,
    }).trim();
    return JSON.parse(out);
  } catch (err) {
    return { error: String(err) };
  }
}

function buildWorkerSource() {
  return `
"use strict";
const VIRTUAL_ORIGIN = "https://outcode-clang.invalid/";
const assetMap = new Map();
const MAX_OUTPUT_BYTES = 65536;
let toolchain = null;
let initPromise = null;

// Serve compiler assets strictly from host-transferred ArrayBuffers; zero real network calls!
const origFetch = self.fetch;
self.fetch = async (input, init) => {
  const urlStr = typeof input === "string" ? input : (input && input.url) ? input.url : String(input);
  if (urlStr.startsWith(VIRTUAL_ORIGIN)) {
    const rel = urlStr.slice(VIRTUAL_ORIGIN.length);
    const entry = assetMap.get(rel);
    if (!entry) return new Response("Not found", { status: 404 });
    return new Response(entry.bytes.slice(0), {
      status: 200,
      headers: { "Content-Type": entry.mime },
    });
  }
  return origFetch(input, init);
};

function makeStdin(text) {
  const bytes = new TextEncoder().encode(String(text ?? ""));
  let sent = false;
  return () => {
    if (sent) return null;
    sent = true;
    return bytes;
  };
}

async function ensureToolchain() {
  if (toolchain) return toolchain;
  if (!initPromise) {
    const bundleEntry = assetMap.get("clang-wasm-toolchain.global.js");
    const bundleUrl = URL.createObjectURL(new Blob([bundleEntry.bytes], { type: "application/javascript" }));
    importScripts(bundleUrl);
    URL.revokeObjectURL(bundleUrl);
    initPromise = self.clangWasmToolchain.createToolchain({ baseUrl: VIRTUAL_ORIGIN }).then((tc) => {
      toolchain = tc;
      return tc;
    });
  }
  return initPromise;
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "load_assets") {
    try {
      const t0 = performance.now();
      for (const item of msg.assets) {
        assetMap.set(item.rel, { bytes: new Uint8Array(item.buffer), mime: item.mime });
      }
      await ensureToolchain();
      self.postMessage({ type: "init_ok", requestId: msg.requestId, initMs: Math.round(performance.now() - t0) });
    } catch (err) {
      self.postMessage({ type: "error", requestId: msg.requestId, error: err instanceof Error ? err.message : String(err) });
    }
    return;
  }

  if (msg.type === "compile_and_run") {
    try {
      const tc = await ensureToolchain();
      const { CLANG_DRIVER_DEFAULT_ARGS, compilerDiagnostics } = self.clangWasmToolchain;
      const t0 = performance.now();
      const compiled = await tc.lock(() =>
        tc.captureCompilerOutput(() =>
          tc.runtime.compileArtifact(String(msg.code ?? ""), {
            language: "C++",
            fileName: "main.cpp",
            compileArgs: [...CLANG_DRIVER_DEFAULT_ARGS, "-std=c++17"],
          })
        )
      );
      const compileMs = Math.round(performance.now() - t0);
      if (compiled.error) {
        self.postMessage({
          type: "result",
          requestId: msg.requestId,
          compiled: false,
          compileMs,
          errors: compilerDiagnostics(compiled.raw),
        });
        return;
      }

      const out = [];
      const err = [];
      let bytesOut = 0;
      const r0 = performance.now();
      try {
        const res = await tc.execute(compiled.result, {
          args: [],
          stdin: makeStdin(msg.stdin ?? ""),
          stdout: (c) => {
            const s = String(c ?? "");
            bytesOut += s.length;
            if (bytesOut > MAX_OUTPUT_BYTES) throw new Error("__OUTPUT_LIMIT__");
            out.push(s);
          },
          stderr: (c) => {
            const s = String(c ?? "");
            bytesOut += s.length;
            if (bytesOut > MAX_OUTPUT_BYTES) throw new Error("__OUTPUT_LIMIT__");
            err.push(s);
          },
        });
        self.postMessage({
          type: "result",
          requestId: msg.requestId,
          compiled: true,
          compileMs,
          runMs: Math.round(performance.now() - r0),
          exitCode: res?.exitCode ?? 0,
          stdout: out.join(""),
          stderr: err.join(""),
          trap: null,
        });
      } catch (runErr) {
        self.postMessage({
          type: "result",
          requestId: msg.requestId,
          compiled: true,
          compileMs,
          runMs: Math.round(performance.now() - r0),
          exitCode: null,
          stdout: out.join(""),
          stderr: err.join(""),
          trap: runErr instanceof Error ? runErr.message : String(runErr),
        });
      }
    } catch (e) {
      self.postMessage({ type: "error", requestId: msg.requestId, error: e instanceof Error ? e.message : String(e) });
    }
  }
};
`;
}

function buildZeroNetFrameHtml(origin) {
  const workerSrcJson = JSON.stringify(buildWorkerSource()).replace(/<\//g, "<\\/");
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src blob:; connect-src 'none';">
</head>
<body>
<script>
"use strict";
const WORKER_SRC = ${workerSrcJson};
let worker = null;
let workerUrl = null;
let cachedAssets = null;
let activeTimer = null;
let activeReqId = null;

function killWorker() {
  if (worker) { try { worker.terminate(); } catch {} worker = null; }
}

function ensureWorker() {
  if (worker) return worker;
  if (!workerUrl) {
    workerUrl = URL.createObjectURL(new Blob([WORKER_SRC], { type: "application/javascript" }));
  }
  worker = new Worker(workerUrl);
  worker.onmessage = (ev) => {
    const d = ev.data;
    if (!d || typeof d !== "object" || d.requestId !== activeReqId) return;
    clearTimeout(activeTimer);
    activeTimer = null;
    activeReqId = null;
    window.parent.postMessage({ ...d, __sandbox: true }, "*");
  };
  worker.onerror = (ev) => {
    const id = activeReqId;
    clearTimeout(activeTimer);
    activeTimer = null;
    activeReqId = null;
    killWorker();
    if (id) window.parent.postMessage({ __sandbox: true, type: "worker_crash", requestId: id, error: ev.message || "Worker error" }, "*");
  };
  return worker;
}

window.addEventListener("message", async (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object" || typeof msg.requestId !== "string") return;

  if (msg.type === "net_probe") {
    let blockedSameOrigin = false;
    let blockedExternal = false;
    try { await fetch(${JSON.stringify(origin + "/clang/runtime-manifest.v1.json")}); } catch { blockedSameOrigin = true; }
    try { await fetch("https://1.1.1.1/", { mode: "no-cors" }); } catch { blockedExternal = true; }
    window.parent.postMessage({ __sandbox: true, type: "net_probe_result", requestId: msg.requestId, blockedSameOrigin, blockedExternal }, "*");
    return;
  }

  if (msg.type === "load_assets") {
    cachedAssets = msg.assets.map((a) => ({ rel: a.rel, mime: a.mime, bytes: new Uint8Array(a.buffer) }));
    const w = ensureWorker();
    activeReqId = msg.requestId;
    activeTimer = setTimeout(() => { killWorker(); window.parent.postMessage({ __sandbox: true, type: "timeout", requestId: msg.requestId }, "*"); }, 60000);
    const cloned = cachedAssets.map((a) => ({ rel: a.rel, mime: a.mime, buffer: a.bytes.slice(0).buffer }));
    w.postMessage({ type: "load_assets", requestId: msg.requestId, assets: cloned }, cloned.map((a) => a.buffer));
    return;
  }

  if (msg.type === "compile_and_run") {
    const needReinit = !worker;
    const w = ensureWorker();
    activeReqId = msg.requestId;
    const timeoutMs = msg.timeoutMs || 15000;
    activeTimer = setTimeout(() => {
      const id = activeReqId; activeReqId = null; activeTimer = null;
      killWorker();
      window.parent.postMessage({ __sandbox: true, type: "timeout", requestId: id }, "*");
    }, timeoutMs);
    if (needReinit && cachedAssets) {
      const cloned = cachedAssets.map((a) => ({ rel: a.rel, mime: a.mime, buffer: a.bytes.slice(0).buffer }));
      w.postMessage({ type: "load_assets", requestId: "__reinit__", assets: cloned }, cloned.map((a) => a.buffer));
    }
    w.postMessage({ type: "compile_and_run", requestId: msg.requestId, code: msg.code, stdin: msg.stdin });
  }
});

window.parent.postMessage({ __sandbox: true, type: "sandbox_ready" }, "*");
</script>
</body>
</html>`;
}

function buildHostHtml(origin) {
  const frameSrcDoc = buildZeroNetFrameHtml(origin);
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Host Cache + Zero-Net Sandbox</title></head>
<body>
<iframe id="sandbox" sandbox="allow-scripts"></iframe>
<script>
"use strict";
const ASSETS = [
  { rel: "clang-wasm-toolchain.global.js", mime: "application/javascript" },
  { rel: "runtime-manifest.v1.json", mime: "application/json" },
  { rel: "bin/memfs.wasm.gz", mime: "application/gzip" },
  { rel: "bin/clang.wasm.gz", mime: "application/gzip" },
  { rel: "bin/lld.wasm.gz", mime: "application/gzip" },
  { rel: "bin/sysroot.tar.gz", mime: "application/gzip" },
];
const iframe = document.getElementById("sandbox");
let readyRes;
window.__sandboxReady = new Promise((r) => { readyRes = r; });
let seq = 0;
const pending = new Map();
window.addEventListener("message", (ev) => {
  if (ev.source !== iframe.contentWindow) return;
  const d = ev.data;
  if (!d || d.__sandbox !== true) return;
  if (d.type === "sandbox_ready") { readyRes(true); return; }
  const entry = pending.get(d.requestId);
  if (entry) { pending.delete(d.requestId); entry(d); }
});
window.__callSandbox = (msg, transfer = []) => {
  const requestId = "r-" + (++seq);
  return new Promise((resolve) => {
    pending.set(requestId, resolve);
    iframe.contentWindow.postMessage({ ...msg, requestId }, "*", transfer);
  });
};
window.__hostFetchAndInit = async () => {
  const t0 = performance.now();
  const fetched = await Promise.all(ASSETS.map(async (a) => {
    const res = await fetch("/clang/" + a.rel, { cache: "force-cache" });
    if (!res.ok) throw new Error("Failed " + a.rel);
    const buffer = await res.arrayBuffer();
    return { rel: a.rel, mime: a.mime, buffer };
  }));
  const fetchMs = Math.round(performance.now() - t0);
  const initRes = await window.__callSandbox({ type: "load_assets", assets: fetched }, fetched.map((f) => f.buffer));
  return { fetchMs, initMs: initRes.initMs, totalMs: Math.round(performance.now() - t0), ok: initRes.type === "init_ok" };
};
iframe.srcdoc = ${JSON.stringify(frameSrcDoc).replace(/<\//g, "<\\/")};
</script>
</body></html>`;
}

function createServer() {
  const files = new Map([
    [
      "/clang/runtime-manifest.v1.json",
      {
        p: path.join(CLANG_PKG_DIR, "assets/runtime-manifest.v1.json"),
        mime: "application/json",
        gz: false,
      },
    ],
    [
      "/clang/bin/memfs.wasm.gz",
      {
        p: path.join(CLANG_PKG_DIR, "assets/bin/memfs.wasm.gz"),
        mime: "application/gzip",
        gz: true,
      },
    ],
    [
      "/clang/bin/clang.wasm.gz",
      {
        p: path.join(CLANG_PKG_DIR, "assets/bin/clang.wasm.gz"),
        mime: "application/gzip",
        gz: true,
      },
    ],
    [
      "/clang/bin/lld.wasm.gz",
      { p: path.join(CLANG_PKG_DIR, "assets/bin/lld.wasm.gz"), mime: "application/gzip", gz: true },
    ],
    [
      "/clang/bin/sysroot.tar.gz",
      {
        p: path.join(CLANG_PKG_DIR, "assets/bin/sysroot.tar.gz"),
        mime: "application/gzip",
        gz: true,
      },
    ],
    [
      "/clang/clang-wasm-toolchain.global.js",
      {
        p: path.join(CLANG_PKG_DIR, "dist/clang-wasm-toolchain.global.js"),
        mime: "application/javascript",
        gz: false,
      },
    ],
  ]);
  let origin = "";
  let wireBytes = 0;
  let reqCount = 0;
  const server = http.createServer((req, res) => {
    const u = (req.url ?? "/").split("?")[0];
    if (u === "/harness") {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(buildHostHtml(origin));
      return;
    }
    const f = files.get(u);
    if (f) {
      const raw = readFileSync(f.p);
      const useGz = !f.gz && String(req.headers["accept-encoding"] ?? "").includes("gzip");
      const body = useGz ? gzipSync(raw) : raw;
      wireBytes += body.length;
      reqCount += 1;
      const h = {
        "Content-Type": f.mime,
        "Content-Length": body.length,
        "Cache-Control": "public, max-age=31536000, immutable",
      };
      if (useGz) h["Content-Encoding"] = "gzip";
      res.writeHead(200, h);
      res.end(body);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  return {
    resetMetrics() {
      wireBytes = 0;
      reqCount = 0;
    },
    getMetrics() {
      return { wireBytes, wireMiB: Number((wireBytes / 1048576).toFixed(2)), reqCount };
    },
    async start() {
      await new Promise((r) => server.listen(0, "127.0.0.1", r));
      origin = `http://127.0.0.1:${server.address().port}`;
      return origin;
    },
    async stop() {
      await new Promise((r) => server.close(r));
    },
  };
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.id = 1;
    this.p = new Map();
  }
  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((res, rej) => {
      this.ws.addEventListener("open", res, { once: true });
      this.ws.addEventListener("error", rej, { once: true });
    });
    this.ws.addEventListener("message", (e) => {
      const m = JSON.parse(String(e.data));
      if (m.id && this.p.has(m.id)) {
        const { res, rej } = this.p.get(m.id);
        this.p.delete(m.id);
        if (m.error) rej(new Error(m.error.message));
        else res(m.result);
      }
    });
  }
  send(method, params = {}) {
    const id = this.id++;
    return new Promise((res, rej) => {
      this.p.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send("Runtime.evaluate", {
      expression: expr,
      awaitPromise: true,
      returnByValue: true,
    });
    if (r.exceptionDetails)
      throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  }
  close() {
    try {
      this.ws?.close();
    } catch {}
  }
}

async function main() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "outcode-poc2-"));
  const server = createServer();
  let proc = null;
  let cdp = null;
  try {
    const origin = await server.start();
    proc = spawn(
      findChromiumBinary(),
      [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--remote-debugging-port=0",
        `--user-data-dir=${dir}`,
        "about:blank",
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );

    const wsUrl = await new Promise((res, rej) => {
      let buf = "";
      proc.stderr.on("data", (c) => {
        buf += c.toString("utf8");
        const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) res(m[1]);
      });
      proc.once("exit", (code) => rej(new Error("Chrome exit " + code + " " + buf)));
    });
    const port = new URL(wsUrl).port;
    const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json());
    cdp = new CdpClient(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    const nav = async () => {
      await cdp.send("Page.navigate", { url: `${origin}/harness` });
      for (let i = 0; i < 60; i++) {
        if (await cdp.eval("Boolean(window.__sandboxReady)").catch(() => false)) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      await cdp.eval("window.__sandboxReady");
    };

    const memBefore = measureChromeProcessTreeMB(proc.pid);
    server.resetMetrics();
    await nav();
    const cold = await cdp.eval("window.__hostFetchAndInit()");
    const coldNet = server.getMetrics();
    const memAfterInit = measureChromeProcessTreeMB(proc.pid);

    // Warm reload (must hit persistent host HTTP disk cache -> 0 wire bytes!)
    server.resetMetrics();
    await nav();
    const warm = await cdp.eval("window.__hostFetchAndInit()");
    const warmNet = server.getMetrics();

    // Verify connect-src 'none' blocks BOTH same-origin AND external fetch inside sandbox iframe
    const netProbe = await cdp.eval("window.__callSandbox({ type: 'net_probe' })");

    // Compile a real CC101 program & measure peak Chrome process tree memory
    const sampleRun = await cdp.eval(
      `window.__callSandbox(${JSON.stringify({
        type: "compile_and_run",
        code: `#include <iostream>\n#include <iomanip>\n#include <cmath>\nint main(){ double x; std::cin>>x; std::cout<<std::fixed<<std::setprecision(2)<<std::sqrt(x)<<"\\n"; }`,
        stdin: "2\n",
        timeoutMs: 25000,
      })})`,
    );
    const memAfterCompile = measureChromeProcessTreeMB(proc.pid);

    // Real memory bomb (no try/catch): attempt 512 MiB malloc + touch, and 2 GiB allocation
    const memBomb512 = await cdp.eval(
      `window.__callSandbox(${JSON.stringify({
        type: "compile_and_run",
        code: `#include <iostream>\n#include <cstdlib>\nint main(){ char* p = (char*)std::malloc(512ULL*1024*1024); if(!p){ std::cout<<"MALLOC_NULL\\n"; return 1; } for(size_t i=0;i<512ULL*1024*1024;i+=4096) p[i]=1; std::cout<<"ALLOC_OK\\n"; }`,
        stdin: "",
        timeoutMs: 10000,
      })})`,
    );
    const memBomb2G = await cdp.eval(
      `window.__callSandbox(${JSON.stringify({
        type: "compile_and_run",
        code: `#include <iostream>\n#include <cstdlib>\nint main(){ char* p = (char*)std::malloc(2048ULL*1024*1024); if(!p){ std::cout<<"MALLOC_NULL\\n"; return 1; } p[0]=1; std::cout<<"ALLOC_OK\\n"; }`,
        stdin: "",
        timeoutMs: 10000,
      })})`,
    );
    const stackOverflowProbe = await cdp.eval(
      `window.__callSandbox(${JSON.stringify({
        type: "compile_and_run",
        code: `#include <iostream>\nint f(volatile int x){ char buf[1024]; buf[0]=x; return f(x+1)+buf[0]; }\nint main(){ std::cout<<f(1)<<"\\n"; }`,
        stdin: "",
        timeoutMs: 10000,
      })})`,
    );
    const memAfterBombs = measureChromeProcessTreeMB(proc.pid);

    // Recovery after bombs
    const recovery = await cdp.eval(
      `window.__callSandbox(${JSON.stringify({
        type: "compile_and_run",
        code: `#include <iostream>\nint main(){ std::cout<<"RECOVERED\\n"; }`,
        stdin: "",
        timeoutMs: 25000,
      })})`,
    );

    const out = {
      hostCachedColdLoad: { ...cold, ...coldNet },
      hostCachedWarmReload: {
        ...warm,
        ...warmNet,
        zeroNetworkBytesOnReload: warmNet.wireBytes === 0,
      },
      zeroNetworkSandboxCsp: {
        connectSrcNoneBlocksSameOrigin: netProbe.blockedSameOrigin === true,
        connectSrcNoneBlocksExternal: netProbe.blockedExternal === true,
      },
      chromeProcessMemoryMB: {
        beforeInit: memBefore,
        afterInit: memAfterInit,
        afterFirstCompile: memAfterCompile,
        afterBombs: memAfterBombs,
      },
      sampleRun,
      resourceLimitProbes: {
        memBomb512,
        memBomb2G,
        stackOverflowProbe,
        recoveredCleanly: recovery.compiled && recovery.stdout.trim() === "RECOVERED",
      },
    };
    writeFileSync(
      path.join(__dirname, "poc-cache-memory-results.json"),
      JSON.stringify(out, null, 2) + "\n",
    );
    console.log(JSON.stringify(out, null, 2));
  } finally {
    cdp?.close();
    try {
      proc?.kill("SIGKILL");
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
    await server.stop();
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {}
  }
}

await main();
