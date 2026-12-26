import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { isPasswordCompromised } from "better-auth/plugins/haveibeenpwned";
import { z } from "zod";
import { resolveDeploymentConfig } from "@/config/deployment";
import {
  credentialsSchema,
  PASSWORD_MAX,
  PASSWORD_MIN,
  registrationPasswordError,
} from "@/config/password";
import type { PrismaClient } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/db";

export const authCookiePrefix = "outcode";

export function createAuthForEnv(
  env: Record<string, string | undefined> = process.env,
  prisma: PrismaClient = getPrisma(),
) {
  const secret = env.BETTER_AUTH_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new Error("Configure BETTER_AUTH_SECRET (at least 32 characters) in apps/web/.env.");
  }

  const deployment = resolveDeploymentConfig(env);

  return betterAuth({
    secret,
    baseURL: deployment.baseOrigin,
    trustedOrigins: deployment.trustedOrigins,
    database: prismaAdapter(prisma, { provider: "postgresql" }),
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
        if (
          !deployment.passwordAuthEnabled &&
          (ctx.path === "/sign-in/email" || ctx.path === "/sign-up/email")
        ) {
          throw new APIError("FORBIDDEN", {
            code: "LAN_HANDOFF_REQUIRED",
            message:
              "Password authentication is disabled on the LAN host. Sign in with a one-time LAN code generated on Outcode Online Practice.",
          });
        }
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
        // Public and online builds retain Better Auth's enumeration-resistant signup response.
        if (
          env.NODE_ENV !== "development" ||
          deployment.mode !== "local_dev" ||
          ctx.path !== "/sign-up/email"
        ) {
          return;
        }

        // Better Auth returns a synthetic user for duplicate signups with autoSignIn disabled.
        // Confirm that the returned identity matches the persisted account after signup completes.
        const result = z
          .object({ user: z.object({ id: z.string(), email: z.string() }) })
          .safeParse(ctx.context.returned);
        if (!result.success) return;
        const user = await prisma.user.findUnique({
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
    session: { expiresIn: deployment.sessionExpiresInSeconds },
    rateLimit: {
      enabled: true,
      storage: deployment.rateLimitStorage,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 5 },
      },
    },
    advanced: {
      cookiePrefix: authCookiePrefix,
      useSecureCookies: deployment.useSecureCookies,
      ipAddress: { ipAddressHeaders: deployment.ipAddressHeaders },
    },
    telemetry: { enabled: false },
  });
}

let auth: ReturnType<typeof createAuthForEnv> | undefined;

export function getAuth() {
  return (auth ??= createAuthForEnv());
}
