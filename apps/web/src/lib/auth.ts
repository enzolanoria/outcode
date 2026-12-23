import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { isPasswordCompromised } from "better-auth/plugins/haveibeenpwned";
import { z } from "zod";
import {
  credentialsSchema,
  PASSWORD_MAX,
  PASSWORD_MIN,
  registrationPasswordError,
} from "@/config/password";
import { getPrisma } from "@/lib/db";

export const authCookiePrefix = "outcode";

function createAuth() {
  const secret = process.env.BETTER_AUTH_SECRET;
  const url = process.env.BETTER_AUTH_URL;
  if (!secret || secret.length < 32 || !url) {
    throw new Error("Configure BETTER_AUTH_SECRET and BETTER_AUTH_URL in apps/web/.env.");
  }
  const baseURL = new URL(url);
  if (
    !["localhost", "127.0.0.1", "[::1]"].includes(baseURL.hostname) ||
    !["http:", "https:"].includes(baseURL.protocol) ||
    baseURL.origin !== url.replace(/\/$/, "")
  ) {
    throw new Error("Phase 02 authentication requires a loopback BETTER_AUTH_URL.");
  }

  return betterAuth({
    secret,
    baseURL: baseURL.origin,
    // Allow the equivalent loopback addresses on the configured protocol and port.
    trustedOrigins: ["localhost", "127.0.0.1", "[::1]"].map((hostname) => {
      const origin = new URL(baseURL.origin);
      origin.hostname = hostname;
      return origin.origin;
    }),
    database: prismaAdapter(getPrisma(), { provider: "postgresql" }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN,
      // Better Auth counts UTF-16 units; the shared policy counts Unicode code points.
      maxPasswordLength: PASSWORD_MAX * 2,
      autoSignIn: false,
      revokeSessionsOnPasswordReset: true,
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-in/email" && !credentialsSchema.safeParse(ctx.body).success) {
          throw new APIError("UNAUTHORIZED", {
            code: "INVALID_EMAIL_OR_PASSWORD",
            message: "Invalid email or password",
          });
        }
        if (ctx.path !== "/sign-up/email") return;
        const parsed = credentialsSchema.safeParse(ctx.body);
        if (!parsed.success)
          throw new APIError("BAD_REQUEST", {
            code: "PASSWORD_POLICY",
            message: parsed.error.issues[0].message,
          });
        const { email, password } = parsed.data;
        const problem = registrationPasswordError(
          password,
          email,
          ctx.body.confirmPassword,
          ctx.body.name,
        );
        if (problem)
          throw new APIError("BAD_REQUEST", { code: "PASSWORD_POLICY", message: problem });
        let compromised: boolean;
        try {
          compromised = await isPasswordCompromised(password);
        } catch {
          throw new APIError("SERVICE_UNAVAILABLE", {
            code: "PASSWORD_CHECK_UNAVAILABLE",
            message: "The breached-password check is unavailable. Try again later.",
          });
        }
        if (compromised)
          throw new APIError("BAD_REQUEST", {
            code: "PASSWORD_COMPROMISED",
            message: "This password has appeared in a data breach. Choose another password.",
          });
      }),
      after: createAuthMiddleware(async (ctx) => {
        // Public builds retain Better Auth's enumeration-resistant signup response.
        if (process.env.NODE_ENV !== "development" || ctx.path !== "/sign-up/email") return;

        // Better Auth returns a synthetic user for duplicate signups with autoSignIn disabled.
        // Confirm that the returned identity matches the persisted account after signup completes.
        const result = z
          .object({ user: z.object({ id: z.string(), email: z.string() }) })
          .safeParse(ctx.context.returned);
        if (!result.success) return;
        const user = await getPrisma().user.findUnique({
          where: { email: result.data.user.email.toLowerCase() },
          select: { id: true },
        });
        if (user && user.id !== result.data.user.id) {
          throw new APIError("CONFLICT", {
            code: "EMAIL_ALREADY_REGISTERED",
            message:
              "Email already registered. Use a different email address or sign in to your existing account.",
          });
        }
      }),
    },
    session: { expiresIn: 60 * 60 * 24 * 7 },
    rateLimit: {
      enabled: true,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
      },
    },
    advanced: {
      cookiePrefix: authCookiePrefix,
      useSecureCookies: baseURL.protocol === "https:",
      // Requests are direct to the loopback server. Do not trust spoofable IP headers.
      ipAddress: { ipAddressHeaders: [] },
    },
    telemetry: { enabled: false },
  });
}

let auth: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  return (auth ??= createAuth());
}
