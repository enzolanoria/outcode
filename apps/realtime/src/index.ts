import process from "node:process";
import { loadRealtimeEnv, resolveRealtimeConfig } from "./config.ts";
import { createRealtimeServer } from "./server.ts";

loadRealtimeEnv();

const config = resolveRealtimeConfig(process.env);
const server = createRealtimeServer(config);

let shuttingDown = false;

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[realtime] Received ${signal}; shutting down gracefully...`);
  try {
    await server.stop();
    process.exit(0);
  } catch (error) {
    console.error("[realtime] Error during shutdown:", error);
    process.exit(1);
  }
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

const bound = await server.start();
console.log(
  `[realtime] Listening on http://${bound.host}:${bound.port} (allowed origins: ${config.allowedOrigins.join(", ")})`,
);
