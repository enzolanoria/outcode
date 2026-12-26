import type { NextConfig } from "next";

const deploymentMode = (process.env.OUTCODE_DEPLOYMENT_MODE ?? "local_dev").trim().toLowerCase();
const isHttpsDeployment =
  deploymentMode === "online_practice" || deploymentMode === "lan_multiplayer";

const staticRuntimes = ["./public/clang/**/*", "./public/pyodide/**/*"];
const nextConfig: NextConfig = {
  outputFileTracingExcludes: { "/*": staticRuntimes, "next-server": staticRuntimes },
  devIndicators: false,
  transpilePackages: ["@outcode/realtime-contracts"],
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  async headers() {
    const baseSecurityHeaders = [
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      ...(isHttpsDeployment
        ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
        : []),
    ];

    return [
      ...["/clang/:path*", "/pyodide/:path*"].map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      })),
      {
        source: "/:path*",
        headers: baseSecurityHeaders,
      },
      {
        source: "/rooms/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        source: "/rooms",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        source: "/lan-connect",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        source: "/lan-login",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        source: "/practice/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        source: "/practice",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      },
      {
        source: "/admin/:path*",
        headers: [
          { key: "Cache-Control", value: "private, no-store" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Vary", value: "Cookie" },
        ],
      },
    ];
  },
};
export default nextConfig;
