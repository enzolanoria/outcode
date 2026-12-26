"use client";
import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Compass,
  Info,
  Layers,
  LayoutTemplate,
  ListFilter,
  Maximize2,
  RotateCcw,
  Search,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/primitives";
import {
  BROWSER_LABELS,
  BROWSER_NOTE,
  EXECUTION_LANGUAGES,
  LANGUAGE_EXECUTION_SPECS,
  type ExecutionAvailabilityInfo,
  type ExecutionLanguage,
  type PracticeCompletionStatus,
  type PracticeLibraryPayload,
  type PracticeProblemLibraryItem,
  type ProblemDifficulty,
} from "@/config/execution";
import { requestAutoFullscreenFromClick } from "@/lib/execution/fullscreen";
import {
  collectContextualTrackTopics,
  DEFAULT_EDITOR_PREFERENCES,
  EDITOR_PREFERENCES_KEY,
  filterPracticeProblems,
  loadEditorPreferences,
  saveEditorPreferences,
  type EditorPreferences,
  type PracticeFilterState,
} from "@/lib/execution/workbench-state";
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

const PREFS_LISTENERS = new Set<() => void>();
let cachedPrefsRaw: string | null = null;
let cachedPrefsValue: EditorPreferences = DEFAULT_EDITOR_PREFERENCES;

function subscribePrefs(listener: () => void) {
  PREFS_LISTENERS.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    PREFS_LISTENERS.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function getClientPrefs(): EditorPreferences {
  try {
    const raw = window.localStorage.getItem(EDITOR_PREFERENCES_KEY);
    if (raw === cachedPrefsRaw) return cachedPrefsValue;
    cachedPrefsRaw = raw;
    cachedPrefsValue = loadEditorPreferences(window.localStorage);
    return cachedPrefsValue;
  } catch {
    return DEFAULT_EDITOR_PREFERENCES;
  }
}

function getServerPrefs(): EditorPreferences {
  return DEFAULT_EDITOR_PREFERENCES;
}

function ProblemRow({
  problem,
  solvedSlugs,
  showTrackBadges = true,
  indexNumber,
}: {
  problem: PracticeProblemLibraryItem;
  solvedSlugs: ReadonlySet<string>;
  showTrackBadges?: boolean;
  indexNumber?: number;
}) {
  return (
    <li className="practice-row">
      <div className="practice-row-main">
        <div className="practice-row-top">
          {indexNumber !== undefined && <span className="practice-row-index">#{indexNumber}</span>}
          <CompletionStatusBadge status={problem.completionStatus} />
          {problem.completionStatus === "solved" && problem.browserChecked && (
            <CompletionStatusBadge status="browser_checked" />
          )}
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
          <Link
            href={`/practice/${problem.slug}`}
            onClick={(event) => requestAutoFullscreenFromClick(event)}
          >
            {problem.title}
          </Link>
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
                  onClick={(event) => requestAutoFullscreenFromClick(event)}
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
        <Link
          href={`/practice/${problem.slug}`}
          className="btn secondary"
          onClick={(event) => requestAutoFullscreenFromClick(event)}
        >
          Open workbench <ArrowUpRight size={16} aria-hidden="true" />
        </Link>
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
  const [selectedLessonSlug, setSelectedLessonSlug] = useState<string>("all");
  const [selectedTrackTopic, setSelectedTrackTopic] = useState<string>("all");
  const [overviewOpen, setOverviewOpen] = useState<boolean>(false);
  const [expandedLessons, setExpandedLessons] = useState<Record<string, boolean>>({});
  const [filters, setFilters] = useState<PracticeFilterState>(INITIAL_FILTERS);

  const editorPrefs = useSyncExternalStore(subscribePrefs, getClientPrefs, getServerPrefs);

  function toggleAutoFullscreen() {
    const next: EditorPreferences = {
      ...editorPrefs,
      autoFullscreen: !editorPrefs.autoFullscreen,
    };
    cachedPrefsValue = next;
    cachedPrefsRaw = JSON.stringify(next);
    saveEditorPreferences(next, window.localStorage);
    for (const listener of PREFS_LISTENERS) {
      listener();
    }
  }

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

  // Topics relevant ONLY to the currently selected lesson (or whole track when "all").
  const contextualTopics = useMemo(
    () => collectContextualTrackTopics(activeTrack, selectedLessonSlug, problemBySlug),
    [activeTrack, selectedLessonSlug, problemBySlug],
  );

  // Next recommended problem specifically inside the active track.
  const activeTrackNextProblem = useMemo(() => {
    if (!activeTrack || activeTrack.status !== "active") return null;
    let firstUnsolved: PracticeProblemLibraryItem | null = null;
    for (const mod of activeTrack.modules) {
      for (const slug of mod.problemSlugs) {
        const item = problemBySlug.get(slug);
        if (!item || item.completionStatus === "solved") continue;
        if (!firstUnsolved) firstUnsolved = item;
        if (item.prerequisites.every((pr) => solvedSlugs.has(pr.slug))) {
          return { problem: item, moduleTitle: mod.title };
        }
      }
    }
    if (!firstUnsolved) return null;
    const mod = activeTrack.modules.find((m) => m.problemSlugs.includes(firstUnsolved!.slug));
    return { problem: firstUnsolved, moduleTitle: mod?.title ?? activeTrack.title };
  }, [activeTrack, problemBySlug, solvedSlugs]);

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

  const browser = executionAvailability.mode === "browser";
  const totalChecked = problems.filter((p) => p.browserChecked).length;
  const totalSolved = solvedSlugs.size;
  const totalSimulated = problems.filter((p) => p.completionStatus === "simulated_accepted").length;

  function selectTrack(trackSlug: string) {
    setSelectedTrackSlug(trackSlug);
    setSelectedLessonSlug("all");
    setSelectedTrackTopic("all");
    setOverviewOpen(false);
  }

  function handleLessonChange(nextLessonSlug: string) {
    setSelectedLessonSlug(nextLessonSlug);
    // Always reset topic selection when switching lessons so stale topics never hide results.
    setSelectedTrackTopic("all");
  }

  function formatLessonLabel(title: string, index: number): string {
    const clean = title.replace(/^Lesson \d+:\s*/i, "");
    return `Lesson ${index + 1}: ${clean}`;
  }

  function isModuleExpanded(
    trackSlug: string,
    moduleSlug: string,
    index: number,
    moduleCount: number,
  ) {
    if (selectedLessonSlug !== "all" || selectedTrackTopic !== "all") return true;
    const key = `${trackSlug}/${moduleSlug}`;
    if (key in expandedLessons) return expandedLessons[key];
    // For larger tracks (e.g. CC101's 8 lessons), expand Lesson 1 by default so the full
    // lesson roadmap stays scannable while every lesson remains 1-click expandable (zero locks).
    return moduleCount <= 5 || index === 0;
  }

  function toggleModuleExpanded(trackSlug: string, moduleSlug: string, currentlyExpanded: boolean) {
    const key = `${trackSlug}/${moduleSlug}`;
    setExpandedLessons((prev) => ({ ...prev, [key]: !currentlyExpanded }));
  }

  function setAllTrackModulesExpanded(expand: boolean) {
    if (!activeTrack) return;
    const patch: Record<string, boolean> = {};
    for (const mod of activeTrack.modules) {
      patch[`${activeTrack.slug}/${mod.slug}`] = expand;
    }
    setExpandedLessons((prev) => ({ ...prev, ...patch }));
  }

  function openFilteredByTrack(trackSlug: string) {
    setFilters({ ...INITIAL_FILTERS, track: trackSlug });
    setViewMode("all");
  }

  return (
    <div className="practice-library">
      {browser ? (
        <div className="practice-notice" role="note">
          <Info size={18} aria-hidden="true" />
          <span>
            <strong>Browser practice · Public tests only</strong> {BROWSER_NOTE} Only server
            verification earns Solved.
          </span>
        </div>
      ) : !executionAvailability.enabled ? (
        <div className="practice-notice" role="status">
          <Info size={18} aria-hidden="true" />
          <div>
            <strong>Code execution is currently disabled.</strong>{" "}
            <span>
              You can browse tracks and problems, write solutions in C++, Python, or JavaScript, and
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

        <div className="practice-header-right">
          <button
            type="button"
            className="practice-auto-fs-toggle"
            aria-pressed={editorPrefs.autoFullscreen}
            onClick={toggleAutoFullscreen}
            title="Automatically enter browser fullscreen when opening a problem"
          >
            <Maximize2 size={13} aria-hidden="true" />
            <span>Auto fullscreen: {editorPrefs.autoFullscreen ? "On" : "Off"}</span>
          </button>

          <div className="practice-global-stats">
            <span>
              <strong>{totalSolved}</strong> / {problems.length}{" "}
              {browser ? "verified · " + totalChecked + " browser-checked" : "solved"}
            </span>
            {totalSimulated > 0 && (
              <span className="practice-simulated-counter">
                · {totalSimulated} simulated {totalSimulated === 1 ? "pass" : "passes"}
              </span>
            )}
          </div>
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
                    <Link
                      href={`/practice/${problem.slug}`}
                      onClick={(event) => requestAutoFullscreenFromClick(event)}
                    >
                      {problem.title}
                    </Link>
                  </h3>
                  <p className="practice-rec-reason">
                    {problem.prerequisites.length === 0
                      ? "Foundational entry · no prerequisites"
                      : prereqsMet
                        ? "Prerequisites complete"
                        : `Next in ${primary?.moduleTitle ?? "track"}`}
                  </p>
                  <Link
                    href={`/practice/${problem.slug}`}
                    className="practice-rec-link"
                    onClick={(event) => requestAutoFullscreenFromClick(event)}
                  >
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
                  onClick={() => selectTrack(track.slug)}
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
              <div className="practice-track-header">
                <div className="practice-track-header-top">
                  <div className="practice-track-header-title">
                    <span className="practice-track-code-lg">{activeTrack.code}</span>
                    <h2 id={`track-heading-${activeTrack.slug}`}>{activeTrack.title}</h2>
                    {activeTrack.status === "upcoming" ? (
                      <span className="practice-upcoming-pill">Upcoming Web Playground</span>
                    ) : (
                      <span className="practice-case-summary">
                        {activeTrack.modules.length}{" "}
                        {activeTrack.modules.length === 1 ? "lesson" : "lessons"} ·{" "}
                        {activeTrack.totalProblems}{" "}
                        {activeTrack.totalProblems === 1 ? "problem" : "problems"}
                      </span>
                    )}
                  </div>

                  {activeTrack.status === "active" && (
                    <button
                      type="button"
                      className="practice-sample-jump"
                      onClick={() => openFilteredByTrack(activeTrack.slug)}
                    >
                      Filter in All Problems
                    </button>
                  )}
                </div>

                <p className="practice-track-desc">{activeTrack.description}</p>

                {activeTrackNextProblem && (
                  <div className="practice-track-next-inline">
                    <span className="practice-track-next-label">
                      <Sparkles size={13} aria-hidden="true" />
                      Recommended next:
                    </span>
                    <Link
                      href={`/practice/${activeTrackNextProblem.problem.slug}`}
                      className="practice-track-next-link"
                      onClick={(event) => requestAutoFullscreenFromClick(event)}
                    >
                      {activeTrackNextProblem.problem.title}
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </Link>
                    <span className="practice-track-next-mod">
                      · {activeTrackNextProblem.moduleTitle}
                    </span>
                  </div>
                )}

                {activeTrack.curriculumNote && (
                  <p className="practice-curriculum-note-inline">
                    <BookOpen size={13} aria-hidden="true" />
                    <span>{activeTrack.curriculumNote}</span>
                  </p>
                )}
              </div>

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
                        if (cc101) selectTrack(cc101.slug);
                      }}
                    >
                      <Compass size={16} aria-hidden="true" />
                      Start with CC101 Programming Fundamentals
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Compact contextual curriculum filter toolbar */}
                  <div
                    className="practice-curriculum-toolbar"
                    aria-label={`${activeTrack.code} curriculum filters`}
                  >
                    <div className="practice-curriculum-controls">
                      <label className="practice-compact-select">
                        <span>Lesson</span>
                        <select
                          aria-label="Filter by lesson"
                          value={selectedLessonSlug}
                          onChange={(e) => handleLessonChange(e.target.value)}
                        >
                          <option value="all">
                            All lessons ({activeTrack.solvedCount}/{activeTrack.totalProblems})
                          </option>
                          {activeTrack.modules.map((mod, idx) => (
                            <option key={mod.id} value={mod.slug}>
                              {formatLessonLabel(mod.title, idx)} ({mod.solvedCount}/
                              {mod.totalProblems})
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="practice-compact-select">
                        <span>Topic</span>
                        <select
                          aria-label="Filter by topic in selected lesson"
                          value={selectedTrackTopic}
                          disabled={contextualTopics.length === 0}
                          onChange={(e) => setSelectedTrackTopic(e.target.value)}
                        >
                          <option value="all">All topics ({contextualTopics.length})</option>
                          {contextualTopics.map((topic) => (
                            <option key={topic.slug} value={topic.slug}>
                              {topic.name}
                            </option>
                          ))}
                        </select>
                      </label>

                      {(selectedLessonSlug !== "all" || selectedTrackTopic !== "all") && (
                        <button
                          type="button"
                          className="practice-toolbar-reset"
                          onClick={() => {
                            setSelectedLessonSlug("all");
                            setSelectedTrackTopic("all");
                          }}
                        >
                          <RotateCcw size={13} aria-hidden="true" />
                          <span>Reset</span>
                        </button>
                      )}
                    </div>

                    <div className="practice-curriculum-meta">
                      <div className="practice-compact-progress">
                        <span className="practice-compact-progress-text">
                          <strong>{activeTrack.solvedCount}</strong> / {activeTrack.totalProblems}{" "}
                          solved
                          {activeTrack.simulatedCount > 0
                            ? ` · ${activeTrack.simulatedCount} sim`
                            : ""}
                        </span>
                        <div
                          className="practice-progress-bar practice-progress-bar--compact"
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
                      </div>

                      <button
                        type="button"
                        className="practice-overview-toggle"
                        aria-expanded={overviewOpen}
                        aria-controls="curriculum-overview-panel"
                        onClick={() => setOverviewOpen((open) => !open)}
                      >
                        <span>Overview</span>
                        {overviewOpen ? (
                          <ChevronDown size={14} aria-hidden="true" />
                        ) : (
                          <ChevronRight size={14} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {overviewOpen && (
                    <section
                      id="curriculum-overview-panel"
                      className="practice-curriculum-overview"
                      aria-label={`${activeTrack.code} curriculum overview`}
                    >
                      <div className="practice-overview-head">
                        <span>
                          Lesson progress ({activeTrack.modules.length}{" "}
                          {activeTrack.modules.length === 1 ? "lesson" : "lessons"})
                        </span>
                        <div className="practice-overview-actions">
                          {selectedLessonSlug === "all" && selectedTrackTopic === "all" ? (
                            <>
                              <button
                                type="button"
                                className="practice-sample-jump"
                                onClick={() => setAllTrackModulesExpanded(true)}
                              >
                                Expand all
                              </button>
                              <button
                                type="button"
                                className="practice-sample-jump"
                                onClick={() => setAllTrackModulesExpanded(false)}
                              >
                                Collapse all
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="practice-sample-jump"
                              onClick={() => {
                                setSelectedLessonSlug("all");
                                setSelectedTrackTopic("all");
                              }}
                            >
                              Show all lessons
                            </button>
                          )}
                        </div>
                      </div>

                      <ul className="practice-overview-grid">
                        {activeTrack.modules.map((mod, idx) => {
                          const pct =
                            mod.totalProblems > 0
                              ? Math.round((mod.solvedCount / mod.totalProblems) * 100)
                              : 0;
                          const isSelected = selectedLessonSlug === mod.slug;
                          return (
                            <li key={mod.id}>
                              <button
                                type="button"
                                className="practice-overview-item"
                                aria-pressed={isSelected}
                                onClick={() => handleLessonChange(isSelected ? "all" : mod.slug)}
                              >
                                <span className="practice-overview-item-top">
                                  <span className="practice-overview-item-name">
                                    {formatLessonLabel(mod.title, idx)}
                                  </span>
                                  <span className="practice-overview-item-count">
                                    {mod.solvedCount}/{mod.totalProblems}
                                  </span>
                                </span>
                                <span className="practice-overview-bar" aria-hidden="true">
                                  <span style={{ width: `${pct}%` }} />
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  )}

                  <div className="practice-modules-list">
                    {activeTrack.modules
                      .filter(
                        (mod) => selectedLessonSlug === "all" || mod.slug === selectedLessonSlug,
                      )
                      .map((mod) => {
                        const modIdx = activeTrack.modules.findIndex((m) => m.id === mod.id);
                        const allModProblems = mod.problemSlugs
                          .map((slug) => problemBySlug.get(slug))
                          .filter((item): item is PracticeProblemLibraryItem => Boolean(item));
                        const visibleModProblems =
                          selectedTrackTopic === "all"
                            ? allModProblems
                            : allModProblems.filter((p) =>
                                p.topics.some((t) => t.slug === selectedTrackTopic),
                              );

                        if (selectedTrackTopic !== "all" && visibleModProblems.length === 0) {
                          return null;
                        }

                        const expanded = isModuleExpanded(
                          activeTrack.slug,
                          mod.slug,
                          modIdx,
                          activeTrack.modules.length,
                        );
                        const pct =
                          mod.totalProblems > 0
                            ? Math.round((mod.solvedCount / mod.totalProblems) * 100)
                            : 0;

                        return (
                          <section
                            key={mod.id}
                            className="practice-module-block"
                            aria-labelledby={`module-${mod.id}`}
                          >
                            <div className="practice-module-head">
                              <button
                                type="button"
                                className="practice-module-toggle"
                                aria-expanded={expanded}
                                aria-controls={`module-list-${mod.id}`}
                                onClick={() =>
                                  toggleModuleExpanded(activeTrack.slug, mod.slug, expanded)
                                }
                              >
                                <span className="practice-module-chevron" aria-hidden="true">
                                  {expanded ? (
                                    <ChevronDown size={16} />
                                  ) : (
                                    <ChevronRight size={16} />
                                  )}
                                </span>
                                <div>
                                  <span className="practice-module-step">
                                    {activeTrack.code} · Lesson {modIdx + 1}
                                  </span>
                                  <h3 id={`module-${mod.id}`}>{mod.title}</h3>
                                  <p>{mod.description}</p>
                                </div>
                              </button>

                              <div className="practice-module-progress-wrap">
                                <span className="practice-module-progress">
                                  {mod.solvedCount} / {mod.totalProblems} solved
                                </span>
                                <div className="practice-module-mini-bar" aria-hidden="true">
                                  <span style={{ width: `${pct}%` }} />
                                </div>
                              </div>
                            </div>

                            {expanded && (
                              <div id={`module-list-${mod.id}`}>
                                {visibleModProblems.length === 0 ? (
                                  <p className="practice-empty-results">
                                    No published problems mapped to this lesson yet.
                                  </p>
                                ) : (
                                  <ul className="practice-list">
                                    {visibleModProblems.map((problem, problemIdx) => (
                                      <ProblemRow
                                        key={problem.id}
                                        problem={problem}
                                        solvedSlugs={solvedSlugs}
                                        showTrackBadges={false}
                                        indexNumber={problemIdx + 1}
                                      />
                                    ))}
                                  </ul>
                                )}
                              </div>
                            )}
                          </section>
                        );
                      })}
                  </div>
                </>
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
                placeholder="Search by title, topic, or track (e.g. CC101, bitwise, switch, BFS)…"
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
                      {browser ? BROWSER_LABELS[lang] : LANGUAGE_EXECUTION_SPECS[lang].label}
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
                  {browser && (
                    <option value="browser_checked">{COMPLETION_LABELS.browser_checked}</option>
                  )}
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
