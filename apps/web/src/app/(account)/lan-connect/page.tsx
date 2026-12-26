import type { Metadata } from "next";
import { AccountCard } from "@/components/account/account-card";
import { LanHandoffCreatePanel } from "@/components/account/lan-handoff-create-panel";
import { ButtonLink } from "@/components/ui/primitives";
import { getDeploymentMode } from "@/config/deployment";
import { requireProfile } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Connect to LAN Match | outcode" };

export default async function LanConnectPage() {
  const profile = await requireProfile();
  const mode = getDeploymentMode();

  if (mode !== "online_practice") {
    return (
      <AccountCard
        label="LAN handoff"
        title="Online Practice only."
        description="One-time LAN sign-in codes are generated on Outcode Online Practice over HTTPS."
      >
        <p className="form-hint">
          This instance is running in <strong>{mode}</strong> mode. Open your Rooms hub directly to
          play local matches.
        </p>
        <div className="room-action-row">
          <ButtonLink href="/rooms">Open Rooms</ButtonLink>
          <ButtonLink href="/dashboard" variant="secondary">
            Dashboard
          </ButtonLink>
        </div>
      </AccountCard>
    );
  }

  return (
    <AccountCard
      label="LAN multiplayer handoff"
      title="Connect to a LAN match."
      description={`Signed in as ${profile.displayName} (@${profile.username}). Generate a single-use code to sign into a local Code Rush host over HTTPS.`}
    >
      <LanHandoffCreatePanel />
      <p className="account-switch">
        <a href="/dashboard">Back to dashboard</a>
      </p>
    </AccountCard>
  );
}
