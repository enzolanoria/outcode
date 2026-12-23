import type { Metadata } from "next";
import { ThemeInitializer } from "@/components/layout/theme-initializer";
import "@fontsource-variable/syne";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/jetbrains-mono";
import { brandName } from "@/config/content";
import "@/styles/globals.css";

const title = `${brandName} — Code together. Compete better.`;
const description =
  "A multiplayer programming arena where friends compete, collaborate, and sharpen their coding skills through interactive challenges.";
export const metadata: Metadata = {
  title,
  description,
  applicationName: brandName,
  icons: { icon: { url: "/branding/favicon.svg", type: "image/svg+xml" } },
  openGraph: { title, description, type: "website", siteName: brandName },
  twitter: { card: "summary", title, description },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeInitializer />
        {children}
      </body>
    </html>
  );
}
