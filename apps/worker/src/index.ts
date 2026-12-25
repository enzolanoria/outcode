import process from "node:process";
import { loadWorkerEnv, resolveWorkerConfig } from "./config.ts";
import { createExecutionWorker } from "./worker.ts";

loadWorkerEnv();

const config = resolveWorkerConfig(process.env);
const worker = createExecutionWorker({ config });

let shuttingDown = false;

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[worker] Received ${signal}; draining in-flight jobs and shutting down...`);
  try {
    await worker.stop();
    process.exit(0);
  } catch (error) {
    console.error("[worker] Error during shutdown:", error);
    process.exit(1);
  }
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

await worker.start();
if (worker.engine.kind === "disabled") {
  console.log(
    `[worker] Started (${config.workerId}) with execution DISABLED (engine=${config.engineMode}). No execution jobs will be claimed until an isolated sandbox or dev/test mock mode is enabled.`,
  );
} else {
  console.log(
    `[worker] Started (${config.workerId}, engine=${worker.engine.kind}, simulated=${worker.engine.isSimulated}, maxConcurrency=${config.maxConcurrency})`,
  );
}
