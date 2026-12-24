"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  Compass,
  Info,
  Layers,
  LayoutTemplate,
  ListFilter,
  RotateCcw,
  Search,
  Sparkles,
} from "lucide-react";
import { Button, ButtonLink } from "@/components/ui/primitives";
import {
  EXECUTION_LANGUAGES,
  LANGUAGE_EXECUTION_SPECS,
  type ExecutionAvailabilityInfo,
  type ExecutionLanguage,
  type PracticeCompletionStatus,
  type PracticeLibraryPayload,
  type PracticeProblemLibraryItem,
  type ProblemDifficulty,
} from "@/config/execution";
import { filterPracticeProblems, type PracticeFilterState } from "@/lib/execution/workbench-state";
import {
  COMPLETION_LABELS,
  CompletionStatusBadge,
  DIFFICULTY_LABELS,
  DifficultyBadge,
  SimulatedBadge,
} from "./practice-badges";

const INITIAL_FILTERS: PracticeFilterState = {
  query: "",
  difficulty: "all",
  track: "all",
  topic: "all",
  language: "all",
  status: "all",
};

const DIFFICULTY_OPTIONS: Array<"all" | ProblemDifficulty> = ["all", "easy", "medium", "hard"];
const LANG_SHORT_LABELS: Record<ExecutionLanguage, string> = {
  python: "Python",
  cpp: "C++",
  javascript: "JS",
};

type LibraryViewMode = "tracks" | "all";

function ProblemRow({
  problem,
  solvedSlugs,
  showTrackBadges = true,
}: {
  problem: PracticeProblemLibraryItem;
  solvedSlugs: ReadonlySet<string>;
  showTrackBadges?: boolean;
}) {
  return (
    <li className="practice-row">
      <div className="practice-row-main">
        <div className="practice-row-top">
          <CompletionStatusBadge status={problem.completionStatus} />
          <DifficultyBadge difficulty={problem.difficulty} />
          {showTrackBadges &&
            problem.placements.slice(0, 2).map((pl) => (
              <span
                key={`${pl.trackSlug}-${pl.moduleSlug}`}
                className="practice-track-chip"
                data-primary={pl.isPrimary ? "true" : undefined}
              >
                {pl.trackCode}
              </span>
            ))}
        </div>

        <h3 className="practice-row-title">
          <Link href={`/practice/${problem.slug}`}>{problem.title}</Link>
        </h3>

        <div className="practice-row-tags" aria-label="Problem metadata">
          {problem.topics.map((topic) => (
            <span key={topic.slug} className="practice-concept-tag">
              {topic.name}
            </span>
          ))}
          <span className="practice-lang-tags" aria-label="Supported languages">
            {problem.supportedLanguages.map((lang) => (
              <span key={lang} className="practice-lang-pill">
                {LANG_SHORT_LABELS[lang]}
              </span>
            ))}
          </span>
          <span className="practice-case-summary">
            {problem.publicTestCount} samples · {problem.hiddenTestCount} hidden
          </span>
        </div>

        {problem.prerequisites.length > 0 && (
          <div className="practice-prereq-line">
            <span>Suggested prerequisite:</span>
            {problem.prerequisites.map((pr, idx) => (
              <span key={pr.slug}>
                <Link
                  href={`/practice/${pr.slug}`}
                  className="practice-prereq-link"
                  data-met={solvedSlugs.has(pr.slug) ? "true" : undefined}
                >
                  {pr.title}
                </Link>
                {idx < problem.prerequisites.length - 1 ? ", " : ""}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="practice-row-action">
        <ButtonLink href={`/practice/${problem.slug}`} variant="secondary">
          Open workbench <ArrowUpRight size={16} aria-hidden="true" />
        </ButtonLink>
      </div>
    </li>
  );
}

export function PracticeLibrary({
  library,
  executionAvailability,
}: {
  library: PracticeLibraryPayload;
  executionAvailability: ExecutionAvailabilityInfo;
}) {
  const { tracks, topics, problems, recommendedSlugs } = library;
  const defaultTrackSlug = tracks.find((t) => t.status === "active")?.slug ?? tracks[0]?.slug ?? "";

  const [viewMode, setViewMode] = useState<LibraryViewMode>("tracks");
  const [selectedTrackSlug, setSelectedTrackSlug] = useState<string>(defaultTrackSlug);
  const [filters, setFilters] = useState<PracticeFilterState>(INITIAL_FILTERS);

  const problemBySlug = useMemo(() => new Map(problems.map((p) => [p.slug, p])), [problems]);
  const solvedSlugs = useMemo(
    () => new Set(problems.filter((p) => p.completionStatus === "solved").map((p) => p.slug)),
    [problems],
  );
  const hasSimulated = useMemo(
    () => problems.some((p) => p.completionStatus === "simulated_accepted"),
    [problems],
  );
  const recommendedProblems = useMemo(
    () =>
      recommendedSlugs
        .map((slug) => problemBySlug.get(slug))
        .filter((item): item is PracticeProblemLibraryItem => Boolean(item)),
    [problemBySlug, recommendedSlugs],
  );

  const activeTrack = useMemo(
    () => tracks.find((t) => t.slug === selectedTrackSlug) ?? tracks[0] ?? null,
    [selectedTrackSlug, tracks],
  );

  const filteredProblems = useMemo(
    () => filterPracticeProblems(problems, filters),
    [problems, filters],
  );

  const hasActiveFilters =
    filters.query.trim().length > 0 ||
    filters.difficulty !== "all" ||
    filters.track !== "all" ||
    filters.topic !== "all" ||
    filters.language !== "all" ||
    filters.status !== "all";

  const totalSolved = solvedSlugs.size;
  const totalSimulated = problems.filter((p) => p.completionStatus === "simulated_accepted").length;

  function openFilteredByTrack(trackSlug: string) {
    setFilters({ ...INITIAL_FILTERS, track: trackSlug });
    setViewMode("all");
  }

  return (
    <div className="practice-library">
      {!executionAvailability.enabled ? (
        <div className="practice-notice" role="status">
          <Info size={18} aria-hidden="true" />
          <div>
            <strong>Code execution is currently disabled.</strong>{" "}
            <span>
              You can browse tracks and problems, write solutions in Python, C++, or JavaScript, and
              inspect public sample cases. Running and submitting code remain disabled until an
              isolated execution sandbox is verified.
            </span>
          </div>
        </div>
      ) : executionAvailability.isSimulated ? (
        <div className="practice-notice" data-variant="simulated" role="status">
          <Info size={18} aria-hidden="true" />
          <div>
            <SimulatedBadge />{" "}
            <span>
              Development mock execution is active. Verdicts in this environment come from
              deterministic mock fixtures and are never genuine code execution results.
            </span>
          </div>
        </div>
      ) : null}

      <div className="practice-view-header">
        <div className="practice-view-tabs" role="tablist" aria-label="Practice browsing view">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "tracks"}
            onClick={() => setViewMode("tracks")}
          >
            <Layers size={15} aria-hidden="true" />
            <span>Learning tracks</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "all"}
            onClick={() => setViewMode("all")}
          >
            <ListFilter size={15} aria-hidden="true" />
            <span>All problems ({problems.length})</span>
          </button>
        </div>

        <div className="practice-global-stats">
          <span>
            <strong>{totalSolved}</strong> / {problems.length} solved
          </span>
          {totalSimulated > 0 && (
            <span className="practice-simulated-counter">
              · {totalSimulated} simulated {totalSimulated === 1 ? "pass" : "passes"}
            </span>
          )}
        </div>
      </div>

      {recommendedProblems.length > 0 && (
        <section className="practice-recommended" aria-labelledby="recommended-heading">
          <div className="practice-recommended-head">
            <h2 id="recommended-heading">
              <Sparkles size={16} aria-hidden="true" />
              Recommended next
            </h2>
            <p>
              Suggested from prerequisite progression — every challenge remains open whenever you
              want to jump ahead.
            </p>
          </div>
          <ul className="practice-recommended-grid">
            {recommendedProblems.map((problem) => {
              const primary = problem.placements.find((p) => p.isPrimary) ?? problem.placements[0];
              const prereqsMet = problem.prerequisites.every((pr) => solvedSlugs.has(pr.slug));
              return (
                <li key={problem.id} className="practice-rec-card">
                  <div className="practice-row-top">
                    {primary && <span className="practice-track-chip">{primary.trackCode}</span>}
                    <DifficultyBadge difficulty={problem.difficulty} />
                  </div>
                  <h3>
                    <Link href={`/practice/${problem.slug}`}>{problem.title}</Link>
                  </h3>
                  <p className="practice-rec-reason">
                    {problem.prerequisites.length === 0
                      ? "Foundational entry · no prerequisites"
                      : prereqsMet
                        ? "Prerequisites complete"
                        : `Next in ${primary?.moduleTitle ?? "track"}`}
                  </p>
                  <Link href={`/practice/${problem.slug}`} className="practice-rec-link">
                    Open workbench <ArrowUpRight size={14} aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {viewMode === "tracks" ? (
        <div className="practice-tracks-layout">
          <div className="practice-track-selector" role="group" aria-label="Learning tracks">
            {tracks.map((track) => {
              const selected = activeTrack?.slug === track.slug;
              return (
                <button
                  key={track.id}
                  type="button"
                  className="practice-track-tab"
                  aria-pressed={selected}
                  data-status={track.status}
                  onClick={() => setSelectedTrackSlug(track.slug)}
                >
                  <span className="practice-track-tab-head">
                    <span className="practice-track-code">{track.code}</span>
                    {track.status === "upcoming" ? (
                      <span className="practice-upcoming-pill">Upcoming</span>
                    ) : (
                      <span className="practice-track-count">
                        {track.solvedCount}/{track.totalProblems}
                      </span>
                    )}
                  </span>
                  <span className="practice-track-tab-title">{track.title}</span>
                </button>
              );
            })}
          </div>

          {activeTrack ? (
            <section
              className="practice-track-detail"
              aria-labelledby={`track-heading-${activeTrack.slug}`}
            >
              <div className="practice-track-hero">
                <div className="practice-track-hero-main">
                  <div className="practice-row-top">
                    <span className="practice-track-code-lg">{activeTrack.code}</span>
                    {activeTrack.status === "upcoming" ? (
                      <span className="practice-upcoming-pill">Upcoming Web Playground</span>
                    ) : (
                      <span className="practice-case-summary">
                        {activeTrack.totalProblems}{" "}
                        {activeTrack.totalProblems === 1 ? "problem" : "problems"} available
                      </span>
                    )}
                  </div>
                  <h2 id={`track-heading-${activeTrack.slug}`}>{activeTrack.title}</h2>
                  <p>{activeTrack.description}</p>
                </div>

                {activeTrack.status === "active" && (
                  <div className="practice-track-progress-box">
                    <div className="practice-progress-numbers">
                      <span>Track progress</span>
                      <strong>
                        {activeTrack.solvedCount} / {activeTrack.totalProblems} solved
                      </strong>
                    </div>
                    <div
                      className="practice-progress-bar"
                      role="progressbar"
                      aria-label={`${activeTrack.code} genuine completion progress`}
                      aria-valuemin={0}
                      aria-valuemax={Math.max(1, activeTrack.totalProblems)}
                      aria-valuenow={activeTrack.solvedCount}
                    >
                      <span
                        style={{
                          width: `${
                            activeTrack.totalProblems > 0
                              ? Math.round(
                                  (activeTrack.solvedCount / activeTrack.totalProblems) * 100,
                                )
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    {activeTrack.simulatedCount > 0 && (
                      <span className="practice-simulated-counter">
                        {activeTrack.simulatedCount} simulated{" "}
                        {activeTrack.simulatedCount === 1 ? "pass" : "passes"} (not counted as
                        genuine solved)
                      </span>
                    )}
                    <button
                      type="button"
                      className="practice-sample-jump"
                      onClick={() => openFilteredByTrack(activeTrack.slug)}
                    >
                      Filter in All Problems
                    </button>
                  </div>
                )}
              </div>

              {activeTrack.curriculumNote && (
                <p className="practice-curriculum-note">
                  <BookOpen size={14} aria-hidden="true" />
                  <span>{activeTrack.curriculumNote}</span>
                </p>
              )}

              {activeTrack.status === "upcoming" ? (
                <div className="practice-upcoming-playground">
                  <div className="practice-upcoming-head">
                    <LayoutTemplate size={22} aria-hidden="true" />
                    <div>
                      <h3>CC100 Web Playground — Coming Soon</h3>
                      <p>
                        Interactive HTML and CSS exercises with live layout previews are planned for
                        a dedicated Web Playground phase. HTML/CSS execution and visual grading are
                        not enabled yet.
                      </p>
                    </div>
                  </div>
                  <div className="practice-upcoming-modules">
                    {activeTrack.modules.map((mod, idx) => (
                      <article key={mod.id} className="practice-upcoming-module-card">
                        <span className="practice-module-step">Module {idx + 1}</span>
                        <h4>{mod.title}</h4>
                        <p>{mod.description}</p>
                      </article>
                    ))}
                  </div>
                  <div className="practice-upcoming-cta">
                    <Button
                      variant="secondary"
                      onClick={() => {
                        const cc101 = tracks.find((t) => t.slug === "cc101");
                        if (cc101) setSelectedTrackSlug(cc101.slug);
                      }}
                    >
                      <Compass size={16} aria-hidden="true" />
                      Start with CC101 Programming Fundamentals
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="practice-modules-list">
                  {activeTrack.modules.map((mod, idx) => {
                    const modProblems = mod.problemSlugs
                      .map((slug) => problemBySlug.get(slug))
                      .filter((item): item is PracticeProblemLibraryItem => Boolean(item));

                    return (
                      <section
                        key={mod.id}
                        className="practice-module-block"
                        aria-labelledby={`module-${mod.id}`}
                      >
                        <div className="practice-module-head">
                          <div>
                            <span className="practice-module-step">
                              {activeTrack.code} · Module {idx + 1}
                            </span>
                            <h3 id={`module-${mod.id}`}>{mod.title}</h3>
                            <p>{mod.description}</p>
                          </div>
                          <span className="practice-module-progress">
                            {mod.solvedCount} / {mod.totalProblems} solved
                          </span>
                        </div>

                        {modProblems.length === 0 ? (
                          <p className="practice-empty-results">
                            No published problems mapped to this module yet.
                          </p>
                        ) : (
                          <ul className="practice-list">
                            {modProblems.map((problem) => (
                              <ProblemRow
                                key={problem.id}
                                problem={problem}
                                solvedSlugs={solvedSlugs}
                                showTrackBadges={false}
                              />
                            ))}
                          </ul>
                        )}
                      </section>
                    );
                  })}
                </div>
              )}
            </section>
          ) : (
            <div className="practice-empty">
              <h2>No learning tracks configured</h2>
              <p>Switch to All Problems to browse available challenges.</p>
            </div>
          )}
        </div>
      ) : (
        <>
          <section className="practice-toolbar" aria-label="Filter practice problems">
            <div className="practice-search-field">
              <label htmlFor="practice-search" className="sr-only">
                Search problems by title, topic, or track
              </label>
              <Search size={17} aria-hidden="true" className="practice-search-icon" />
              <input
                id="practice-search"
                type="search"
                value={filters.query}
                onChange={(e) => setFilters((prev) => ({ ...prev, query: e.target.value }))}
                placeholder="Search by title, topic, or track (e.g. CC101, recursion, BFS)…"
                autoComplete="off"
              />
            </div>

            <div className="practice-filter-group" role="group" aria-label="Filter by difficulty">
              {DIFFICULTY_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="practice-filter-chip"
                  aria-pressed={filters.difficulty === option}
                  onClick={() => setFilters((prev) => ({ ...prev, difficulty: option }))}
                >
                  {option === "all" ? "All levels" : DIFFICULTY_LABELS[option]}
                </button>
              ))}
            </div>

            <div className="practice-select-row">
              <label className="practice-select-field">
                <span>Track</span>
                <select
                  aria-label="Filter by learning track"
                  value={filters.track}
                  onChange={(e) => setFilters((prev) => ({ ...prev, track: e.target.value }))}
                >
                  <option value="all">All tracks</option>
                  {tracks
                    .filter((t) => t.status === "active")
                    .map((track) => (
                      <option key={track.slug} value={track.slug}>
                        {track.code} — {track.title} ({track.totalProblems})
                      </option>
                    ))}
                </select>
              </label>

              <label className="practice-select-field">
                <span>Topic</span>
                <select
                  aria-label="Filter by topic"
                  value={filters.topic}
                  onChange={(e) => setFilters((prev) => ({ ...prev, topic: e.target.value }))}
                >
                  <option value="all">All topics</option>
                  {topics.map((topic) => (
                    <option key={topic.slug} value={topic.slug}>
                      {topic.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="practice-select-field">
                <span>Language</span>
                <select
                  aria-label="Filter by supported language"
                  value={filters.language}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      language: e.target.value as "all" | ExecutionLanguage,
                    }))
                  }
                >
                  <option value="all">All languages</option>
                  {EXECUTION_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {LANGUAGE_EXECUTION_SPECS[lang].label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="practice-select-field">
                <span>Status</span>
                <select
                  aria-label="Filter by completion status"
                  value={filters.status}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      status: e.target.value as "all" | PracticeCompletionStatus,
                    }))
                  }
                >
                  <option value="all">All statuses</option>
                  <option value="unstarted">{COMPLETION_LABELS.unstarted}</option>
                  <option value="attempted">{COMPLETION_LABELS.attempted}</option>
                  <option value="solved">{COMPLETION_LABELS.solved}</option>
                  {hasSimulated && (
                    <option value="simulated_accepted">
                      {COMPLETION_LABELS.simulated_accepted}
                    </option>
                  )}
                </select>
              </label>

              {hasActiveFilters && (
                <Button
                  variant="quiet"
                  className="practice-clear-btn"
                  onClick={() => setFilters(INITIAL_FILTERS)}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                  Clear filters
                </Button>
              )}
            </div>
          </section>

          <div className="practice-meta-bar" aria-live="polite">
            <span>
              Showing <strong>{filteredProblems.length}</strong> of{" "}
              <strong>{problems.length}</strong> {problems.length === 1 ? "problem" : "problems"}
            </span>
            <span>
              <strong>{totalSolved}</strong> solved
            </span>
          </div>

          {filteredProblems.length === 0 ? (
            <div className="practice-empty">
              <h2>No matching problems</h2>
              <p>
                {problems.length === 0
                  ? "No published problems are seeded in the database yet."
                  : "Try broadening your search query or resetting one of the active filters."}
              </p>
              {hasActiveFilters && (
                <Button variant="secondary" onClick={() => setFilters(INITIAL_FILTERS)}>
                  Reset filters
                </Button>
              )}
            </div>
          ) : (
            <ul className="practice-list">
              {filteredProblems.map((problem) => (
                <ProblemRow key={problem.id} problem={problem} solvedSlugs={solvedSlugs} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
