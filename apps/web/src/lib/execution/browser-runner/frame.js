export default function sandbox(workerSource) {
  "use strict";
  const { URL, Blob, TextEncoder, Worker, MessageChannel, setTimeout, clearTimeout } = globalThis;
  const url = URL.createObjectURL(new Blob([workerSource], { type: "text/javascript" }));
  const bytes = (s) => new TextEncoder().encode(s).length;
  function exact(value, keys) {
    return (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((k) => Object.hasOwn(value, k))
    );
  }
  // Only the embedding page can transfer the single control port.
  globalThis.onmessage = (event) => {
    if (
      event.source !== globalThis.parent ||
      event.data !== "outcode-practice-v1" ||
      event.ports.length !== 1
    )
      return;
    globalThis.onmessage = null;
    const host = event.ports[0];
    let worker,
      channel,
      timer,
      language,
      timeout,
      busy = false,
      started = false;
    function stop() {
      clearTimeout(timer);
      channel?.close();
      worker?.terminate();
      worker = channel = null;
    }
    function finish(status, stdout = "", stderr = "") {
      clearTimeout(timer);
      if (language !== "cpp" || status !== "ok") stop();
      else timer = setTimeout(stop, 300000);
      busy = started = false;
      host.postMessage({ status, stdout, stderr });
    }
    function fail() {
      finish("failed");
    }
    host.onmessage = ({ data }) => {
      if (data === "dispose") {
        stop();
        host.close();
        return;
      }
      if (
        busy ||
        !exact(data, ["language", "code", "input", "assets", "timeout"]) ||
        !["cpp", "python", "javascript"].includes(data.language) ||
        typeof data.code !== "string" ||
        bytes(data.code) > 65536 ||
        typeof data.input !== "string" ||
        bytes(data.input) > 16384 ||
        !Number.isInteger(data.timeout) ||
        data.timeout < 1 ||
        data.timeout > 10000 ||
        !Array.isArray(data.assets) ||
        data.assets.length > 6 ||
        !data.assets.every(
          (a) =>
            exact(a, ["name", "buffer"]) &&
            typeof a.name === "string" &&
            a.name.length <= 80 &&
            a.buffer instanceof ArrayBuffer &&
            a.buffer.byteLength <= 20000000,
        )
      )
        return fail();
      busy = true;
      timeout = data.timeout;
      clearTimeout(timer);
      if (language !== data.language) stop();
      language = data.language;
      if (!worker) {
        worker = new Worker(url);
        const current = worker;
        worker.onerror = () => {
          if (worker === current) fail();
        };
        const { port1, port2 } = new MessageChannel();
        channel = port1;
        // Never consume messages from worker.postMessage. Only the bootstrap owns port2.
        port1.onmessage = ({ data: reply }) => {
          if (!busy || current !== worker) return;
          if (reply === "start" && !started) {
            started = true;
            clearTimeout(timer);
            timer = setTimeout(() => finish("timeout"), timeout);
            port1.postMessage("go");
            return;
          }
          if (
            !exact(reply, ["status", "stdout", "stderr"]) ||
            !["ok", "output", "syntax", "runtime", "failed"].includes(reply.status) ||
            (!started && !["syntax", "failed", "output"].includes(reply.status)) ||
            typeof reply.stdout !== "string" ||
            typeof reply.stderr !== "string" ||
            reply.stdout.length + reply.stderr.length > 16384 ||
            bytes(reply.stdout) + bytes(reply.stderr) > 16384
          )
            return fail();
          finish(reply.status, reply.stdout, reply.stderr);
        };
        worker.postMessage("bind", [port2]);
      }
      timer = setTimeout(() => finish("setup_timeout"), 60000);
      channel.postMessage(
        data,
        data.assets.map((a) => a.buffer),
      );
    };
    host.postMessage("ready");
  };
}
