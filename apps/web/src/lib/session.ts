import "server-only";
import { getSessionCookie } from "better-auth/cookies";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { authCookiePrefix, getAuth } from "@/lib/auth";
import { getPrisma } from "@/lib/db";

export const getSession = cache(async () => {
  const requestHeaders = await headers();
  if (!getSessionCookie(requestHeaders, { cookiePrefix: authCookiePrefix })) return null;
  return getAuth().api.getSession({ headers: requestHeaders });
});

export async function requireSession() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export async function getPlayerProfile(userId: string) {
  return getPrisma().playerProfile.findUnique({ where: { userId } });
}

export async function requireProfile() {
  const session = await requireSession();
  const profile = await getPlayerProfile(session.user.id);
  if (!profile) redirect("/onboarding");
  return profile;
}
