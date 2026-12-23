import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountCard } from "@/components/account/account-card";
import { AuthForm } from "@/components/account/auth-form";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Create an account | outcode" };

export default async function RegisterPage() {
  if (await getSession()) redirect("/dashboard");

  return (
    <AccountCard
      label="Join outcode"
      title="Create your account."
      description="Start with your email and password, then set up your player profile."
    >
      <AuthForm register />
      <p className="account-switch">
        Already have an account? <a href="/login">Sign in</a>
      </p>
      <p className="form-hint">
        For local development only. Email verification and password recovery are planned.
      </p>
    </AccountCard>
  );
}
