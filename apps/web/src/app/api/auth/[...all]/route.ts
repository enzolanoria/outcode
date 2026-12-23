import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";

const authPaths = new Set(["sign-up/email", "sign-in/email", "sign-out", "get-session"]);

async function handle(request: Request) {
  const path = new URL(request.url).pathname.replace(/^\/api\/auth\//, "");
  if (!authPaths.has(path)) return new Response(null, { status: 404 });

  try {
    const handler = toNextJsHandler(getAuth());
    return await (request.method === "GET" ? handler.GET(request) : handler.POST(request));
  } catch {
    return Response.json(
      { message: "Authentication is unavailable. Check local setup." },
      { status: 503 },
    );
  }
}

export { handle as GET, handle as POST };
