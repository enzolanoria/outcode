import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { AnalyticsDashboard } from "@/components/admin/analytics-dashboard";
import { getPrisma } from "@/lib/db";
import { getSession } from "@/lib/session";
import { isAnalyticsOwnerSession } from "@/lib/analytics/owner";
import { getOwnerAnalyticsReport, type OwnerAnalyticsReport } from "@/lib/analytics/visitors";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Visitor Analytics | outcode",
  robots: { index: false, follow: false },
};

export default async function AdminAnalyticsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!isAnalyticsOwnerSession(session)) notFound();

  let initialReport: OwnerAnalyticsReport | null = null;
  let initialUnavailable = false;

  try {
    const result = await getOwnerAnalyticsReport(getPrisma(), { range: "30d" });
    if (result.status === "ok") {
      initialReport = result.report;
    } else {
      initialUnavailable = true;
    }
  } catch {
    initialUnavailable = true;
  }

  return (
    <AnalyticsDashboard initialReport={initialReport} initialUnavailable={initialUnavailable} />
  );
}
