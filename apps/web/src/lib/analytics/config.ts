import { resolveAllowedRealtimeOrigins } from "@outcode/realtime-contracts/tickets";

export const ANALYTICS_ENVIRONMENTS = ["production", "preview", "development", "test"] as const;
export type AnalyticsEnvironment = (typeof ANALYTICS_ENVIRONMENTS)[number];

export const ANALYTICS_PRESET_RANGES = ["7d", "14d", "30d", "90d"] as const;
export type AnalyticsPresetRange = (typeof ANALYTICS_PRESET_RANGES)[number];
export type AnalyticsRangeOption = AnalyticsPresetRange | "custom";

export const MAX_ANALYTICS_RANGE_DAYS = 365;
export const VISITOR_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours bounded dedupe retention

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const AUTOMATED_UA_PATTERN =
  /bot\b|crawler|spider|slurp|lighthouse|headlesschrome|playwright|puppeteer|curl\/|wget\/|python-requests|go-http-client|axios|undici|\bnode\b|uptime|healthcheck|pingdom|statuscake|vercel-screenshot|facebookexternalhit|twitterbot|slackbot|discordbot|whatsapp|linkedinbot|embedly|quora link preview|applebot|bingpreview/i;

export function resolveAnalyticsEnvironment(
  env: Record<string, string | undefined> = process.env,
): AnalyticsEnvironment {
  const explicit = env.ANALYTICS_ENVIRONMENT?.trim().toLowerCase();
  if (
    explicit === "production" ||
    explicit === "preview" ||
    explicit === "development" ||
    explicit === "test"
  ) {
    return explicit;
  }

  const vercelEnv = env.VERCEL_ENV?.trim().toLowerCase();
  if (vercelEnv === "production") return "production";
  if (vercelEnv === "preview") return "preview";
  if (vercelEnv === "development") return "development";

  const nodeEnv = env.NODE_ENV?.trim().toLowerCase();
  if (nodeEnv === "test") return "test";
  if (nodeEnv === "production") return "production";
  return "development";
}

export function resolveAnalyticsTimeZone(
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = env.ANALYTICS_TIMEZONE?.trim();
  if (!configured) return "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: configured }).format(new Date());
    return configured;
  } catch {
    return "UTC";
  }
}

export function isAnalyticsRecordingEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = env.VISITOR_ANALYTICS_RECORDING_ENABLED?.trim().toLowerCase();
  if (raw === "false" || raw === "0" || raw === "off") return false;
  return true;
}

export function formatDateInTimeZone(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y && parsed.getUTCMonth() === m - 1 && parsed.getUTCDate() === d
  );
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = String(dt.getUTCFullYear()).padStart(4, "0");
  const month = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const day = String(dt.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function diffIsoDaysInclusive(fromDate: string, toDate: string): number {
  const [fy, fm, fd] = fromDate.split("-").map(Number);
  const [ty, tm, td] = toDate.split("-").map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.floor((toUtc - fromUtc) / (24 * 60 * 60 * 1000)) + 1;
}

export function enumerateIsoDates(fromDate: string, toDate: string): string[] {
  const count = diffIsoDaysInclusive(fromDate, toDate);
  if (count <= 0 || count > MAX_ANALYTICS_RANGE_DAYS) return [];
  const dates: string[] = [];
  for (let i = 0; i < count; i++) {
    dates.push(shiftIsoDate(fromDate, i));
  }
  return dates;
}

export type ResolvedDateRangeResult =
  | {
      ok: true;
      range: AnalyticsRangeOption;
      from: string;
      to: string;
      dayCount: number;
    }
  | { ok: false; error: string };

export function resolveDateRangeQuery(params: {
  range?: string | null;
  from?: string | null;
  to?: string | null;
  today: string;
}): ResolvedDateRangeResult {
  const rawRange = (params.range ?? "30d").trim().toLowerCase();

  if (rawRange === "7d" || rawRange === "14d" || rawRange === "30d" || rawRange === "90d") {
    const days = Number(rawRange.slice(0, -1));
    const to = params.today;
    const from = shiftIsoDate(to, -(days - 1));
    return { ok: true, range: rawRange, from, to, dayCount: days };
  }

  if (rawRange === "custom") {
    const from = params.from?.trim() ?? "";
    const to = params.to?.trim() ?? "";
    if (!isValidIsoDate(from) || !isValidIsoDate(to)) {
      return { ok: false, error: "Custom date range requires valid YYYY-MM-DD from and to dates." };
    }
    if (from > to) {
      return { ok: false, error: "Start date must be on or before end date." };
    }
    const dayCount = diffIsoDaysInclusive(from, to);
    if (dayCount > MAX_ANALYTICS_RANGE_DAYS) {
      return {
        ok: false,
        error: `Date range cannot exceed ${MAX_ANALYTICS_RANGE_DAYS} days.`,
      };
    }
    return { ok: true, range: "custom", from, to, dayCount };
  }

  return { ok: false, error: "Unsupported range parameter. Use 7d, 14d, 30d, 90d, or custom." };
}

export type AutomatedTrafficReason = "prefetch" | "automated_agent" | null;

export function classifyAutomatedRequest(headers: Headers): AutomatedTrafficReason {
  const secPurpose = (headers.get("sec-purpose") ?? "").toLowerCase();
  const purpose = (headers.get("purpose") ?? "").toLowerCase();
  if (
    secPurpose.includes("prefetch") ||
    secPurpose.includes("prerender") ||
    purpose.includes("prefetch") ||
    headers.has("next-router-prefetch") ||
    headers.has("x-next-router-prefetch") ||
    headers.has("x-middleware-prefetch")
  ) {
    return "prefetch";
  }

  const ua = (headers.get("user-agent") ?? "").trim();
  if (!ua || AUTOMATED_UA_PATTERN.test(ua)) {
    return "automated_agent";
  }

  return null;
}

export function isAllowedAnalyticsOrigin(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  const allowed = new Set<string>(
    resolveAllowedRealtimeOrigins({
      baseUrl: env.BETTER_AUTH_URL,
      configuredOrigins: env.REALTIME_ALLOWED_ORIGINS,
    }),
  );

  try {
    allowed.add(new URL(request.url).origin);
  } catch {
    // Ignore malformed request URLs.
  }

  const siteUrl = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) {
    try {
      allowed.add(new URL(siteUrl).origin);
    } catch {
      // Ignore malformed NEXT_PUBLIC_SITE_URL.
    }
  }

  const vercelUrl = env.VERCEL_URL?.trim();
  if (vercelUrl) {
    const normalized = vercelUrl.startsWith("http") ? vercelUrl : `https://${vercelUrl}`;
    try {
      allowed.add(new URL(normalized).origin);
    } catch {
      // Ignore malformed VERCEL_URL.
    }
  }

  return allowed.has(origin);
}

/**
 * Extracts a transient network key strictly in memory to build window-scoped
 * non-reversible rate-limit hashes. Never persisted to the database.
 */
export function extractTransientClientKey(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first && first.length <= 64) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp && realIp.length <= 64) return realIp;
  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp && cfIp.length <= 64) return cfIp;
  return "loopback";
}
