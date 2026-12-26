import { z } from "zod";
import { assets, frame } from "@/generated/browser-assets";
import {
  computeEffectiveExecutionLimits,
  EXECUTION_LIMITS,
  outputsMatchDeterministically,
  type ExecutionLanguage,
  type ProblemPublicDetail,
} from "@/config/execution";

const bytes = (value: string) => new TextEncoder().encode(value).length;
const reply = z
  .strictObject({
    status: z.enum(["ok", "timeout", "output", "syntax", "runtime", "failed", "setup_timeout"]),
    stdout: z.string().max(16384),
    stderr: z.string().max(16384),
  })
  .refine((r) => bytes(r.stdout) + bytes(r.stderr) <= EXECUTION_LIMITS.MAX_CASE_OUTPUT_BYTES);
type Reply = z.infer<typeof reply>;
type Asset = { name: string; buffer: ArrayBuffer };
type Progress = (message: string) => void;

export type BrowserResult = {
  language: ExecutionLanguage;
  check: boolean;
  total: number;
  passed: number;
  cases: Array<Reply & { input: string; expectedOutput?: string; matches?: boolean }>;
};

async function download(language: ExecutionLanguage, progress: Progress, signal: AbortSignal) {
  const files = assets[language];
  const total = files.reduce((sum, f) => sum + f.size, 0);
  let loaded = 0;
  let lastPercent = -1;
  let lastReport = -Infinity;
  const report = () => {
    const percent = Math.floor((loaded * 100) / total);
    const now = performance.now();
    if (percent === lastPercent || (percent < 100 && now - lastReport < 80)) return;
    lastReport = now;
    lastPercent = percent;
    progress(
      "Loading " +
        (language === "cpp" ? "Clang" : "Python") +
        " · " +
        percent +
        "% of " +
        (total / 1048576).toFixed(1) +
        " MiB",
    );
  };
  if (!total) return [];
  report();
  // Some browser HTTP caches decline individual large WASM responses even
  // with immutable headers. Cache Storage holds only versioned public assets.
  const cache = await globalThis.caches?.open("outcode-runtime-v1").catch(() => undefined);
  return Promise.all(
    files.map(async (file) => {
      const cached = await cache?.match(file.url).catch(() => undefined);
      const res =
        cached ??
        (await fetch(file.url, {
          cache: "force-cache",
          credentials: "omit",
          mode: "same-origin",
          redirect: "error",
          signal,
        }));
      if (!res.ok || !res.body) throw new Error("Runtime unavailable");
      const reader = res.body.getReader();
      const arr = new Uint8Array(file.size);
      let offset = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        arr.set(value, offset);
        offset += value.length;
        loaded += value.length;
        report();
      }
      if (offset !== file.size) {
        await cache?.delete(file.url).catch(() => false);
        throw new Error("Incomplete runtime");
      }
      // Fetch integrity buffers the entire response before exposing its stream.
      // Verify here so progress reflects actual incoming bytes on a cold load.
      const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", arr));
      if ("sha256-" + btoa(String.fromCharCode(...hash)) !== file.integrity) {
        await cache?.delete(file.url).catch(() => false);
        throw new Error("Runtime integrity check failed");
      }
      if (!cached) await cache?.put(file.url, new Response(arr)).catch(() => undefined);
      return { name: file.name, buffer: arr.buffer };
    }),
  );
}

export class BrowserRunner {
  private iframe?: HTMLIFrameElement;
  private port?: MessagePort;
  private idle?: ReturnType<typeof setTimeout>;
  private cancel?: () => void;
  private controller?: AbortController;
  private warm = false;

  dispose() {
    clearTimeout(this.idle);
    this.controller?.abort();
    this.cancel?.();
    this.port?.postMessage("dispose");
    this.port?.close();
    this.iframe?.remove();
    this.iframe = this.port = undefined;
    this.warm = false;
  }

  private receive(ms: number) {
    return new Promise<unknown>((resolve, reject) => {
      const port = this.port!;
      const clear = () => {
        clearTimeout(timer);
        port.onmessage = port.onmessageerror = null;
        this.cancel = undefined;
      };
      const fail = () => {
        clear();
        reject(new Error("Browser sandbox unavailable"));
      };
      const timer = setTimeout(fail, ms);
      this.cancel = fail;
      port.onmessageerror = fail;
      port.onmessage = (event) => {
        clear();
        resolve(event.data);
      };
    });
  }

  private async connect() {
    const element = document.createElement("iframe");
    element.hidden = true;
    element.title = "Isolated practice runner";
    element.setAttribute("sandbox", "allow-scripts");
    element.referrerPolicy = "no-referrer";
    const { port1, port2 } = new MessageChannel();
    this.port = port1;
    this.iframe = element;
    const ready = this.receive(10000);
    element.onload = () => {
      element.onload = null;
      // The initial target has an opaque origin. No source, input or assets on window messages.
      element.contentWindow?.postMessage("outcode-practice-v1", "*", [port2]);
    };
    const policy =
      "default-src 'none'; connect-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; base-uri 'none'; form-action 'none'";
    element.srcdoc =
      '<meta http-equiv="Content-Security-Policy" content="' +
      policy +
      '"><script>' +
      frame.replace(/<\/script/gi, "<\\/script") +
      "</script>";
    document.body.append(element);
    if ((await ready) !== "ready") throw new Error("Browser sandbox unavailable");
  }

  async run(
    problem: ProblemPublicDetail,
    language: ExecutionLanguage,
    code: string,
    selection: number | string | null,
    progress: Progress,
  ): Promise<BrowserResult> {
    if (this.controller) throw new Error("Runner busy");
    if (bytes(code) > EXECUTION_LIMITS.MAX_SOURCE_CODE_BYTES)
      throw new Error("Code exceeds 64 KiB.");
    const samples =
      selection === null
        ? problem.publicTestCases
        : typeof selection === "string"
          ? [{ input: selection, expectedOutput: undefined }]
          : [problem.publicTestCases[selection]];
    if (
      !samples.length ||
      samples.some((s) => !s || bytes(s.input) > EXECUTION_LIMITS.MAX_CUSTOM_INPUT_BYTES)
    )
      throw new Error("Choose an input up to 16 KiB.");
    const result: BrowserResult = {
      language,
      check: selection === null,
      total: samples.length,
      passed: 0,
      cases: [],
    };
    const timeout = computeEffectiveExecutionLimits(
      language,
      problem.baseTimeLimitMs,
      problem.baseMemoryLimitKb,
    ).wallTimeLimitMs;
    clearTimeout(this.idle);
    this.controller = new AbortController();
    const signal = AbortSignal.any([this.controller.signal, AbortSignal.timeout(180000)]);
    try {
      if (!this.port) await this.connect();
      for (const { input, expectedOutput } of samples) {
        signal.throwIfAborted();
        const files: Asset[] =
          this.warm && language === "cpp" ? [] : await download(language, progress, signal);
        signal.throwIfAborted();
        progress(
          (language === "cpp" ? "Compiling and running" : "Running") +
            " · " +
            (result.cases.length + 1) +
            " / " +
            samples.length,
        );
        this.port!.postMessage(
          { language, code, input, timeout, assets: files },
          files.map((f) => f.buffer),
        );
        const response = reply.parse(await this.receive(65000 + timeout));
        this.warm = language === "cpp" && response.status === "ok";
        if (response.status === "failed" || response.status === "setup_timeout")
          throw new Error("Could not initialize the browser runtime.");
        const matches =
          expectedOutput === undefined
            ? undefined
            : response.status === "ok" &&
              outputsMatchDeterministically(response.stdout, expectedOutput);
        if (matches) result.passed++;
        result.cases.push({ ...response, input, expectedOutput, matches });
        if (response.status === "syntax") break;
      }
      this.idle = setTimeout(() => this.dispose(), 300000);
      return result;
    } catch (error) {
      this.dispose();
      throw error;
    } finally {
      this.controller = undefined;
    }
  }
}
