import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountCard } from "@/components/account/account-card";
import { AuthForm } from "@/components/account/auth-form";
import { LanHandoffRedeemForm } from "@/components/account/lan-handoff-redeem-form";
import { getDeploymentMode } from "@/config/deployment";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sign in | outcode" };

export default async function LoginPage() {
  if (await getSession()) redirect("/dashboard");

  const mode = getDeploymentMode();
  if (mode === "lan_multiplayer") {
    return (
      <AccountCard
        label="LAN multiplayer host"
        title="Sign in with a LAN code."
        description="Enter your one-time code from Outcode Online Practice to sign into this LAN host."
      >
        <LanHandoffRedeemForm />
      </AccountCard>
    );
  }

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
      <p className="form-hint">
        {mode === "online_practice"
          ? "Your account works across Outcode Online Practice and local LAN Code Rush matches."
          : "Accounts are for local development. Password recovery is planned."}
      </p>
    </AccountCard>
  );
}
