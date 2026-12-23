import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountCard } from "@/components/account/account-card";
import { AuthForm } from "@/components/account/auth-form";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Sign in | outcode" };

export default async function LoginPage() {
  if (await getSession()) redirect("/dashboard");

  return (
    <AccountCard
      label="Welcome back"
      title="Sign in."
      description="Return to your outcode player profile."
    >
      <AuthForm />
      <p className="account-switch">
        New to outcode? <a href="/register">Create an account</a>
      </p>
      <p className="form-hint">Accounts are for local development. Password recovery is planned.</p>
    </AccountCard>
  );
}
