import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountCard } from "@/components/account/account-card";
import { LanHandoffRedeemForm } from "@/components/account/lan-handoff-redeem-form";
import { ButtonLink } from "@/components/ui/primitives";
import { getDeploymentMode } from "@/config/deployment";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "LAN Sign In | outcode" };

export default async function LanLoginPage() {
  if (await getSession()) redirect("/rooms");

  const mode = getDeploymentMode();
  if (mode !== "lan_multiplayer") {
    return (
      <AccountCard
        label="LAN host sign-in"
        title="Not a LAN multiplayer host."
        description="One-time LAN codes are redeemed only on an HTTPS Outcode LAN multiplayer host."
      >
        <div className="room-action-row">
          <ButtonLink href="/login">Standard sign in</ButtonLink>
          {mode === "online_practice" && (
            <ButtonLink href="/lan-connect" variant="secondary">
              Generate LAN code
            </ButtonLink>
          )}
        </div>
      </AccountCard>
    );
  }

  return (
    <AccountCard
      label="LAN multiplayer host"
      title="Sign in with a LAN code."
      description="Enter the 60-second one-time code from Outcode Online Practice to join local Code Rush matches."
    >
      <LanHandoffRedeemForm />
    </AccountCard>
  );
}
