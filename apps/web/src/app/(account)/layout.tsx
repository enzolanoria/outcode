import { Navbar } from "@/components/layout/navigation";
import { FocusTransition } from "@/components/ui/focus-transition";
import { isAnalyticsOwnerSession } from "@/lib/analytics/owner";
import { getSession } from "@/lib/session";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  const isOwner = isAnalyticsOwnerSession(session);

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Navbar signedIn={Boolean(session)} accountArea isOwner={isOwner} />
      <FocusTransition>{children}</FocusTransition>
    </>
  );
}
