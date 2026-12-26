import {
  pgSessionNotificationSchema,
  REALTIME_SESSION_PG_CHANNEL,
} from "@outcode/realtime-contracts";
import { toNextJsHandler } from "better-auth/next-js";
import { resolveDeploymentConfig } from "@/config/deployment";
import { getAuth } from "@/lib/auth";
import { getPrisma } from "@/lib/db";

const authPaths = new Set(["sign-up/email", "sign-in/email", "sign-out", "get-session"]);
const passwordAuthPaths = new Set(["sign-up/email", "sign-in/email"]);

async function handle(request: Request) {
  const path = new URL(request.url).pathname.replace(/^\/api\/auth\//, "");
  if (!authPaths.has(path)) return new Response(null, { status: 404 });

  try {
    const deployment = resolveDeploymentConfig();
    if (!deployment.passwordAuthEnabled && passwordAuthPaths.has(path)) {
      return Response.json(
        {
          code: "LAN_HANDOFF_REQUIRED",
          message:
            "Password sign-in and registration are disabled on the LAN host. Generate a one-time LAN code on Outcode Online Practice.",
        },
        {
          status: 403,
          headers: {
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
          },
        },
      );
    }

    const auth = getAuth();
    let revokedSession: { id: string; userId: string } | null = null;
    if (request.method === "POST" && path === "sign-out") {
      try {
        const current = await auth.api.getSession({ headers: request.headers });
        if (current?.session?.id && current?.user?.id) {
          revokedSession = { id: current.session.id, userId: current.user.id };
        }
      } catch {
        // Proceed with sign-out even if pre-lookup fails.
      }
    }

    const handler = toNextJsHandler(auth);
    const response = await (request.method === "GET"
      ? handler.GET(request)
      : handler.POST(request));

    if (revokedSession && response.ok && deployment.multiplayerEnabled) {
      try {
        const payload = pgSessionNotificationSchema.parse({
          type: "session_revoked",
          sessionId: revokedSession.id,
          userId: revokedSession.userId,
          emittedAtMs: Date.now(),
        });
        await getPrisma()
          .$executeRaw`SELECT pg_notify(${REALTIME_SESSION_PG_CHANNEL}, ${JSON.stringify(payload)})`;
      } catch {
        // Non-fatal: periodic revalidation in @outcode/realtime still evicts revoked sessions.
      }
    }

    return response;
  } catch {
    return Response.json(
      { message: "Authentication is unavailable. Check deployment configuration." },
      { status: 503 },
    );
  }
}

export { handle as GET, handle as POST };
