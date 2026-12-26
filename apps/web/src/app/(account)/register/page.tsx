import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountCard } from "@/components/account/account-card";
import { AuthForm } from "@/components/account/auth-form";
import { ButtonLink } from "@/components/ui/primitives";
import { getDeploymentMode } from "@/config/deployment";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Create an account | outcode" };

export default async function RegisterPage() {
  if (await getSession()) redirect("/dashboard");

  const mode = getDeploymentMode();
  if (mode === "lan_multiplayer") {
    return (
      <AccountCard
        label="LAN multiplayer host"
        title="Create accounts online."
        description="New accounts and passwords are registered exclusively on Outcode Online Practice over HTTPS."
      >
        <p className="form-hint">
          Create your account on Outcode Online Practice, then open <strong>/lan-connect</strong> to
          generate a 60-second one-time LAN sign-in code.
        </p>
        <div className="room-action-row">
          <ButtonLink href="/lan-login">Enter LAN code</ButtonLink>
        </div>
      </AccountCard>
    );
  }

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
        {mode === "online_practice"
          ? "Your account carries your profile, drafts, and practice progress into LAN Code Rush matches."
          : "For local development only. Email verification and password recovery are planned."}
      </p>
    </AccountCard>
  );
}
