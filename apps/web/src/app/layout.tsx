import type { Metadata } from "next";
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

// Apply the saved palette before the browser paints the server-rendered page.
const restoreTheme = `try {
  if (localStorage.getItem("outcode-theme") === "light") {
    document.documentElement.dataset.theme = "light";
  }
} catch {}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: restoreTheme }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
