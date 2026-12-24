import { Navbar } from "@/components/layout/navigation";
import { getSession } from "@/lib/session";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Navbar signedIn={Boolean(session)} accountArea />
      {children}
    </>
  );
}
