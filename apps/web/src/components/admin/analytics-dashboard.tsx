"use client";

import { useCallback, useId, useMemo, useState } from "react";
import { Activity, AlertCircle, BarChart3, Calendar, RefreshCw, TrendingUp } from "lucide-react";
import { Button, Container, Eyebrow } from "@/components/ui/primitives";
import type { AnalyticsPresetRange, AnalyticsRangeOption } from "@/lib/analytics/config";
import type { DailyVisitPoint, OwnerAnalyticsReport } from "@/lib/analytics/visitors";

const PRESETS: readonly { value: AnalyticsPresetRange; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "14d", label: "14 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
];

const numFmt = new Intl.NumberFormat("en-US");
const avgFmt = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function formatShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

function formatFullDate(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(dt);
}

function formatWeekday(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    timeZone: "UTC",
  }).format(dt);
}

function DailyTrendChart({ series }: { series: DailyVisitPoint[] }) {
  const titleId = useId();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const maxVisits = useMemo(
    () => series.reduce((max, point) => Math.max(max, point.visits), 0),
    [series],
  );

  // Choose crisp integer Y-axis ceiling.
  const yCeiling = useMemo(() => {
    if (maxVisits <= 0) return 4;
    if (maxVisits <= 4) return 4;
    const rawStep = Math.ceil(maxVisits / 4);
    return rawStep * 4;
  }, [maxVisits]);

  const yTicks = [0, yCeiling * 0.25, yCeiling * 0.5, yCeiling * 0.75, yCeiling];

  const width = 820;
  const height = 270;
  const padLeft = 44;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const slotW = series.length > 0 ? plotW / series.length : plotW;
  const barW = Math.max(3, Math.min(28, slotW * 0.62));
  const xLabelStep =
    series.length <= 10 ? 1 : series.length <= 21 ? 3 : series.length <= 45 ? 5 : 14;

  const selectedPoint =
    activeIndex !== null && series[activeIndex]
      ? series[activeIndex]
      : series.length > 0
        ? series[series.length - 1]
        : null;

  const areaPoints = useMemo(() => {
    if (series.length === 0) return "";
    return series
      .map((point, index) => {
        const x = padLeft + index * slotW + slotW / 2;
        const y = padTop + plotH - (point.visits / yCeiling) * plotH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [series, slotW, plotH, yCeiling]);

  return (
    <figure className="analytics-chart-figure" aria-labelledby={titleId}>
      <div className="analytics-chart-header">
        <div>
          <h2 id={titleId}>Daily visitor trend</h2>
          <p className="analytics-chart-sub">Recorded landing-page sessions per calendar day.</p>
        </div>
        {selectedPoint && (
          <div className="analytics-chart-readout" aria-live="polite">
            <span className="analytics-readout-date">{formatFullDate(selectedPoint.date)}</span>
            <strong className="analytics-readout-value">
              {numFmt.format(selectedPoint.visits)}{" "}
              {selectedPoint.visits === 1 ? "visit" : "visits"}
            </strong>
          </div>
        )}
      </div>

      {maxVisits === 0 ? (
        <div className="analytics-chart-empty" role="status">
          No recorded visits in this date range yet.
        </div>
      ) : null}

      <div className="analytics-chart-scroll">
        <svg
          className="analytics-chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Daily visitor trend chart across ${series.length} days, peaking at ${numFmt.format(maxVisits)} visits.`}
        >
          {/* Horizontal gridlines and integer Y-axis labels */}
          {yTicks.map((tick) => {
            const y = padTop + plotH - (tick / yCeiling) * plotH;
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  className="analytics-grid-line"
                />
                <text x={padLeft - 10} y={y + 4} textAnchor="end" className="analytics-axis-label">
                  {numFmt.format(Math.round(tick))}
                </text>
              </g>
            );
          })}

          {/* Subtle connecting trendline for continuity on dense ranges */}
          {series.length > 1 && maxVisits > 0 && (
            <polyline points={areaPoints} fill="none" className="analytics-trend-line" />
          )}

          {/* Individual day bars */}
          {series.map((point, index) => {
            const centerX = padLeft + index * slotW + slotW / 2;
            const barH = point.visits > 0 ? Math.max(3, (point.visits / yCeiling) * plotH) : 2;
            const y = padTop + plotH - barH;
            const isSelected = activeIndex === index;
            const showLabel =
              index === 0 || index === series.length - 1 || index % xLabelStep === 0;

            return (
              <g
                key={point.date}
                className="analytics-bar-group"
                tabIndex={0}
                role="button"
                aria-label={`${formatFullDate(point.date)}: ${numFmt.format(point.visits)} ${point.visits === 1 ? "visit" : "visits"}`}
                onMouseEnter={() => setActiveIndex(index)}
                onMouseLeave={() => setActiveIndex(null)}
                onFocus={() => setActiveIndex(index)}
                onBlur={() => setActiveIndex(null)}
              >
                {/* Invisible wider hit target for smooth hover/tap on narrow bars */}
                <rect
                  x={padLeft + index * slotW}
                  y={padTop}
                  width={Math.max(slotW, 6)}
                  height={plotH}
                  fill="transparent"
                />
                <rect
                  x={centerX - barW / 2}
                  y={y}
                  width={barW}
                  height={barH}
                  rx={Math.min(4, barW / 2)}
                  className={
                    point.visits === 0
                      ? "analytics-bar analytics-bar-zero"
                      : isSelected
                        ? "analytics-bar analytics-bar-active"
                        : "analytics-bar"
                  }
                />
                {showLabel && (
                  <text
                    x={centerX}
                    y={height - 12}
                    textAnchor="middle"
                    className="analytics-axis-label"
                  >
                    {formatShortDate(point.date)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </figure>
  );
}

export function AnalyticsDashboard({
  initialReport,
  initialUnavailable = false,
}: {
  initialReport: OwnerAnalyticsReport | null;
  initialUnavailable?: boolean;
}) {
  const [report, setReport] = useState<OwnerAnalyticsReport | null>(initialReport);
  const [activeRange, setActiveRange] = useState<AnalyticsRangeOption>(
    initialReport?.range ?? "30d",
  );
  const [customFrom, setCustomFrom] = useState<string>(initialReport?.from ?? "");
  const [customTo, setCustomTo] = useState<string>(initialReport?.to ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(
    initialUnavailable ? "Visitor analytics are temporarily unavailable." : null,
  );

  const loadRange = useCallback(async (range: AnalyticsRangeOption, from?: string, to?: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ range });
      if (range === "custom" && from && to) {
        params.set("from", from);
        params.set("to", to);
      }
      const response = await fetch(`/api/admin/analytics?${params.toString()}`, {
        method: "GET",
        cache: "no-store",
      });
      const payload = (await response.json()) as {
        status?: string;
        report?: OwnerAnalyticsReport;
        error?: string;
      };
      if (!response.ok || payload.status !== "ok" || !payload.report) {
        setError(payload.error ?? "Unable to load visitor analytics right now.");
        return;
      }
      setReport(payload.report);
      setActiveRange(payload.report.range);
      setCustomFrom(payload.report.from);
      setCustomTo(payload.report.to);
    } catch {
      setError("Network error while loading visitor analytics.");
    } finally {
      setLoading(false);
    }
  }, []);

  function handleCustomSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!customFrom || !customTo) {
      setError("Select both a start date and end date.");
      return;
    }
    if (customFrom > customTo) {
      setError("Start date must be on or before end date.");
      return;
    }
    void loadRange("custom", customFrom, customTo);
  }

  const maxBreakdownVisits = useMemo(() => {
    if (!report) return 0;
    return report.recentBreakdown.reduce((max, row) => Math.max(max, row.visits), 0);
  }, [report]);

  return (
    <main id="main" className="analytics-page">
      <Container>
        <div className="analytics-header">
          <div>
            <Eyebrow>Private owner analytics</Eyebrow>
            <h1>Visitor analytics.</h1>
            <p>
              Real landing-page session telemetry recorded in PostgreSQL. Statistics reflect
              browser-tab visits, not unique individuals.
            </p>
          </div>
          {report && (
            <div className="analytics-meta-badges">
              <span className="analytics-badge">Env: {report.environment}</span>
              <span className="analytics-badge">TZ: {report.timeZone}</span>
              <Button
                variant="secondary"
                className="analytics-refresh-btn"
                loading={loading}
                onClick={() =>
                  void loadRange(
                    activeRange,
                    activeRange === "custom" ? customFrom : undefined,
                    activeRange === "custom" ? customTo : undefined,
                  )
                }
              >
                <RefreshCw size={16} aria-hidden="true" /> Refresh
              </Button>
            </div>
          )}
        </div>

        {error && (
          <div className="analytics-alert" role="alert">
            <AlertCircle size={18} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {report ? (
          <>
            {/* Primary KPI Grid */}
            <section className="analytics-kpi-grid" aria-label="Headline visitor metrics">
              <article className="analytics-kpi-card analytics-kpi-primary">
                <div className="analytics-kpi-top">
                  <span>Total recorded visits</span>
                  <Activity size={18} aria-hidden="true" />
                </div>
                <p className="analytics-kpi-value">{numFmt.format(report.totalVisits)}</p>
                <p className="analytics-kpi-note">Cumulative all-time ({report.environment})</p>
              </article>

              <article className="analytics-kpi-card">
                <div className="analytics-kpi-top">
                  <span>Visits today</span>
                  <Calendar size={18} aria-hidden="true" />
                </div>
                <p className="analytics-kpi-value">{numFmt.format(report.visitsToday)}</p>
                <p className="analytics-kpi-note">
                  {formatFullDate(report.today)} ({report.timeZone})
                </p>
              </article>

              <article className="analytics-kpi-card">
                <div className="analytics-kpi-top">
                  <span>Last 7 days</span>
                  <TrendingUp size={18} aria-hidden="true" />
                </div>
                <p className="analytics-kpi-value">{numFmt.format(report.visitsLast7Days)}</p>
                <p className="analytics-kpi-note">Rolling 7 calendar days</p>
              </article>

              <article className="analytics-kpi-card">
                <div className="analytics-kpi-top">
                  <span>Last 30 days</span>
                  <BarChart3 size={18} aria-hidden="true" />
                </div>
                <p className="analytics-kpi-value">{numFmt.format(report.visitsLast30Days)}</p>
                <p className="analytics-kpi-note">Rolling 30 calendar days</p>
              </article>
            </section>

            {/* Date-Range Controls */}
            <section className="analytics-controls-panel" aria-label="Date range filter">
              <div className="analytics-presets" role="group" aria-label="Preset date ranges">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    className={
                      activeRange === preset.value
                        ? "analytics-preset-btn analytics-preset-active"
                        : "analytics-preset-btn"
                    }
                    aria-pressed={activeRange === preset.value}
                    disabled={loading}
                    onClick={() => void loadRange(preset.value)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <form className="analytics-custom-form" onSubmit={handleCustomSubmit} noValidate>
                <label className="analytics-date-field">
                  <span>From</span>
                  <input
                    type="date"
                    value={customFrom}
                    max={report.today}
                    onChange={(e) => setCustomFrom(e.target.value)}
                  />
                </label>
                <label className="analytics-date-field">
                  <span>To</span>
                  <input
                    type="date"
                    value={customTo}
                    max={report.today}
                    onChange={(e) => setCustomTo(e.target.value)}
                  />
                </label>
                <Button type="submit" variant="secondary" loading={loading}>
                  Apply range
                </Button>
              </form>
            </section>

            {/* Selected Range Highlights */}
            <section className="analytics-range-summary" aria-label="Selected range summary">
              <div className="analytics-summary-item">
                <span>Selected window</span>
                <strong>
                  {formatFullDate(report.from)} — {formatFullDate(report.to)} ({report.dayCount}{" "}
                  {report.dayCount === 1 ? "day" : "days"})
                </strong>
              </div>
              <div className="analytics-summary-item">
                <span>Visits in range</span>
                <strong className="analytics-tabular">
                  {numFmt.format(report.rangeTotalVisits)}
                </strong>
              </div>
              <div className="analytics-summary-item">
                <span>Average daily visits</span>
                <strong className="analytics-tabular">
                  {avgFmt.format(report.averageDailyVisits)} / day
                </strong>
              </div>
              <div className="analytics-summary-item">
                <span>Highest-traffic day</span>
                <strong className="analytics-tabular">
                  {report.highestTrafficDay
                    ? `${formatFullDate(report.highestTrafficDay.date)} (${numFmt.format(report.highestTrafficDay.visits)})`
                    : "No visits recorded yet"}
                </strong>
              </div>
            </section>

            {/* Daily Trend Chart */}
            <section className="analytics-panel">
              <DailyTrendChart series={report.dailySeries} />
            </section>

            {/* Recent Daily Breakdown Table */}
            <section className="analytics-panel" aria-labelledby="breakdown-heading">
              <div className="analytics-table-head">
                <h2 id="breakdown-heading">Daily visit breakdown</h2>
                <span className="analytics-table-count">
                  {report.recentBreakdown.length}{" "}
                  {report.recentBreakdown.length === 1 ? "day" : "days"}
                </span>
              </div>

              <div className="analytics-table-wrap">
                <table className="analytics-table">
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Day</th>
                      <th scope="col" className="analytics-col-num">
                        Visits
                      </th>
                      <th scope="col" className="analytics-col-bar">
                        Share of peak
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.recentBreakdown.map((row) => {
                      const pct =
                        maxBreakdownVisits > 0
                          ? Math.round((row.visits / maxBreakdownVisits) * 100)
                          : 0;
                      return (
                        <tr key={row.date}>
                          <td className="analytics-tabular">{formatFullDate(row.date)}</td>
                          <td className="analytics-muted-cell">{formatWeekday(row.date)}</td>
                          <td className="analytics-col-num analytics-tabular">
                            {numFmt.format(row.visits)}
                          </td>
                          <td className="analytics-col-bar">
                            <div className="analytics-inline-track" aria-hidden="true">
                              <span
                                className="analytics-inline-fill"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        ) : (
          <section className="analytics-panel">
            <p>Unable to retrieve analytics data from PostgreSQL right now.</p>
          </section>
        )}
      </Container>
    </main>
  );
}
