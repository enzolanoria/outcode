// Classic, opaque-origin worker. Only the bootstrap has access to the result port.
(() => {
  "use strict";
  const { URL, Blob, TextEncoder, TextDecoder, Response } = globalThis;
  const base = "https://runtime.invalid/";
  let compiler, artifact, previousSource;
  const encode = new TextEncoder();

  function load(name) {
    const url = URL.createObjectURL(new Blob([files.get(name)], { type: "text/javascript" }));
    try {
      globalThis.importScripts(url);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const files = new Map();
  function mount(assets) {
    for (const { name, buffer } of assets) files.set(name, buffer);
    // There is no network fallback. CSP independently blocks native requests.
    globalThis.fetch = async (input) => {
      const url = String(input?.url ?? input);
      if (!url.startsWith(base) || !files.has(url.slice(base.length)))
        throw new TypeError("Network disabled");
      return new Response(files.get(url.slice(base.length)), {
        headers: {
          "Content-Type": url.endsWith(".wasm")
            ? "application/wasm"
            : url.endsWith(".json")
              ? "application/json"
              : "application/gzip",
        },
      });
    };
  }
  async function compile(code) {
    if (!compiler) {
      load("clang-wasm-toolchain.global.js");
      compiler = await globalThis.clangWasmToolchain.createToolchain({ baseUrl: base });
    }
    if (artifact && previousSource === code) return;
    const api = globalThis.clangWasmToolchain;
    const compiled = await compiler.lock(() =>
      compiler.captureCompilerOutput(() =>
        compiler.runtime.compileArtifact(code, {
          language: "C++",
          fileName: "main.cpp",
          compileArgs: [
            ...api.CLANG_DRIVER_DEFAULT_ARGS,
            "-std=c++17",
            // cc1 has exceptions disabled by default. Driver-only flags fail here.
            "-ferror-limit",
            "5",
          ],
        }),
      ),
    );
    if (compiled.error)
      throw new SyntaxError(
        api.compilerDiagnostics(compiled.raw).join("\n") || String(compiled.error),
      );
    previousSource = code;
    artifact = compiled.result;
  }
  function javascript(code, input, write) {
    const require = (name) => {
      if (name !== "fs" && name !== "node:fs")
        throw new Error("Only fs.readFileSync is available.");
      return {
        readFileSync(fd, encoding) {
          if (fd !== 0 || !/^utf-?8$/i.test(encoding))
            throw new Error("Use readFileSync(0, 'utf8').");
          return input;
        },
      };
    };
    const log = (...args) => write(args.join(" ") + "\n");
    const error = (...args) => write(args.join(" ") + "\n", true);
    globalThis.console = { log, info: log, warn: error, error };
    const process = {
      stdout: { write: (s) => write(s) },
      stderr: { write: (s) => write(s, true) },
    };
    // Function has global scope only. No host code or bootstrap bindings are visible.
    return new Function("require", "process", '"use strict";\n' + code)(require, process);
  }
  async function python(input, write) {
    load("pyodide.js");
    load("pyodide.asm.js");
    const py = await globalThis.loadPyodide({
      indexURL: base,
      packageBaseUrl: base,
      jsglobals: Object.create(null),
    });
    const stream = (err) => ({
      write: (chunk) => {
        // The parent terminates on overflow even if Python catches an I/O error.
        try {
          write(chunk, err);
        } catch (error) {
          if (error.message !== "Output limit") throw error;
        }
        return chunk.length;
      },
    });
    py.setStdout(stream(false));
    py.setStderr(stream(true));
    py.globals.set("_input_text", input);
    py.runPython("import sys, io\nsys.stdin = io.StringIO(_input_text)\ndel _input_text");
    return py;
  }
  globalThis.onmessage = (event) => {
    if (event.data !== "bind" || event.ports.length !== 1) return;
    globalThis.onmessage = null;
    const port = event.ports[0],
      send = port.postMessage.bind(port);
    for (const name of ["Worker", "SharedWorker", "postMessage", "BroadcastChannel"]) {
      Object.defineProperty(globalThis, name, {
        value: undefined,
        configurable: false,
        writable: false,
      });
    }
    port.onmessage = async ({ data }) => {
      const { code, input, language, assets } = data;
      let stdout = "",
        stderr = "",
        size = 0,
        ended = false,
        running = false;
      const finish = (status, message = "") => {
        if (ended) return;
        ended = true;
        const diagnostic = String(message).slice(0, 4096);
        if (size + encode.encode(diagnostic).length <= 16384) stderr += diagnostic;
        send({ status, stdout, stderr });
      };
      const out = new TextDecoder(),
        err = new TextDecoder();
      function write(chunk, isError = false) {
        if (ended) throw new Error("Output limit");
        const binary = chunk instanceof Uint8Array;
        if (!binary) chunk = String(chunk);
        size += binary ? chunk.length : chunk.length > 16384 ? 16385 : encode.encode(chunk).length;
        if (size > 16384) {
          finish("output");
          throw new Error("Output limit");
        }
        const text = binary ? (isError ? err : out).decode(chunk, { stream: true }) : chunk;
        if (isError) stderr += text;
        else stdout += text;
      }
      try {
        mount(assets);
        if (language === "cpp") await compile(code);
        const py = language === "python" ? await python(input, write) : null;
        const listener = port.onmessage;
        await new Promise((resolve) => {
          port.onmessage = ({ data }) => {
            if (data === "go") {
              port.onmessage = listener;
              resolve();
            }
          };
          send("start");
        });
        running = true;
        if (language === "cpp") {
          let sent = false;
          const result = await compiler.execute(artifact, {
            args: [],
            stdin: () => {
              if (sent) return null;
              sent = true;
              return encode.encode(input);
            },
            stdout: (c) => write(c),
            stderr: (c) => write(c, true),
          });
          if (result.exitCode) throw new Error("Exit code " + result.exitCode);
        } else if (py) {
          py.globals.set("_source", code);
          py.runPython('exec(compile(_source,"main.py","exec"), {"__name__":"__main__"})');
          py.runPython("sys.stdout.flush(); sys.stderr.flush()");
          stdout += out.decode();
          stderr += err.decode();
        } else {
          await javascript(code, input, write);
        }
        finish("ok");
      } catch (e) {
        const reason = String(e);
        const syntax =
          e instanceof SyntaxError ||
          (language === "python" && /(?:Syntax|Indentation|Tab)Error:/.test(reason));
        finish(syntax ? "syntax" : running ? "runtime" : "failed", reason);
      }
    };
  };
})();
