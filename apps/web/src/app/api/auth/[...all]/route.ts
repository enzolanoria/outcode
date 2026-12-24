import {
  pgSessionNotificationSchema,
  REALTIME_SESSION_PG_CHANNEL,
} from "@outcode/realtime-contracts";
import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";
import { getPrisma } from "@/lib/db";

const authPaths = new Set(["sign-up/email", "sign-in/email", "sign-out", "get-session"]);

async function handle(request: Request) {
  const path = new URL(request.url).pathname.replace(/^\/api\/auth\//, "");
  if (!authPaths.has(path)) return new Response(null, { status: 404 });

  try {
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

    if (revokedSession && response.ok) {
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
      { message: "Authentication is unavailable. Check local setup." },
      { status: 503 },
    );
  }
}

export { handle as GET, handle as POST };
