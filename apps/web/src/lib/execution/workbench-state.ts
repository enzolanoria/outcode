import type {
  ExecutionLanguage,
  PracticeCompletionStatus,
  PracticeLearningTrack,
  PracticeProblemLibraryItem,
  ProblemDifficulty,
  StarterCodeMap,
} from "@/config/execution";

export type CodeBufferMap = Record<ExecutionLanguage, string>;

export type EditorPreferences = {
  fontSize: number;
  tabSize: 2 | 4;
  wordWrap: "on" | "off";
  minimap: boolean;
  autoFullscreen: boolean;
};

export type WorkbenchLayoutPreferences = {
  leftWidthPct: number;
  editorHeightPct: number;
  descriptionCollapsed: boolean;
  outputCollapsed: boolean;
};

export const EDITOR_PREFERENCES_KEY = "outcode-editor-prefs-v1";
export const WORKBENCH_LAYOUT_KEY = "outcode-workbench-layout-v1";
export const MIN_EDITOR_FONT_SIZE = 12;
export const MAX_EDITOR_FONT_SIZE = 20;

export const DEFAULT_EDITOR_PREFERENCES: EditorPreferences = {
  fontSize: 14,
  tabSize: 4,
  wordWrap: "off",
  minimap: false,
  autoFullscreen: true,
};

export const DEFAULT_WORKBENCH_LAYOUT: WorkbenchLayoutPreferences = {
  leftWidthPct: 35,
  editorHeightPct: 68,
  descriptionCollapsed: false,
  outputCollapsed: false,
};

export function clampLeftWidthPct(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_WORKBENCH_LAYOUT.leftWidthPct;
  return Math.min(55, Math.max(22, Math.round(value)));
}

export function clampEditorHeightPct(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_WORKBENCH_LAYOUT.editorHeightPct;
  return Math.min(82, Math.max(30, Math.round(value)));
}

export function clampFontSize(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_EDITOR_PREFERENCES.fontSize;
  return Math.min(MAX_EDITOR_FONT_SIZE, Math.max(MIN_EDITOR_FONT_SIZE, Math.round(value)));
}

export function resolveInitialExecutionLanguage(
  profileLanguage: string,
  supportedLanguages: readonly ExecutionLanguage[] = ["python", "cpp", "javascript"],
  primaryTrackSlug?: string | null,
): ExecutionLanguage {
  const allowed = supportedLanguages.length > 0 ? supportedLanguages : (["python"] as const);
  // BatStateU CC101 defaults to C++ while retaining other supported languages.
  if (primaryTrackSlug === "cc101" && allowed.includes("cpp")) {
    return "cpp";
  }
  if (
    (profileLanguage === "python" ||
      profileLanguage === "cpp" ||
      profileLanguage === "javascript") &&
    allowed.includes(profileLanguage)
  ) {
    return profileLanguage;
  }
  return allowed[0];
}

/**
 * Initializes independent in-session buffers for Python, C++, and JavaScript from server starter code.
 */
export function createInitialCodeBuffers(starterCode: StarterCodeMap): CodeBufferMap {
  return {
    python: starterCode.python ?? "",
    cpp: starterCode.cpp ?? "",
    javascript: starterCode.javascript ?? "",
  };
}

/**
 * Preserves the current language buffer before activating another language so switching
 * languages never discards in-session code.
 */
export function switchBufferLanguage(
  buffers: CodeBufferMap,
  currentLanguage: ExecutionLanguage,
  nextLanguage: ExecutionLanguage,
  currentCode: string,
): { buffers: CodeBufferMap; language: ExecutionLanguage; code: string } {
  const updated: CodeBufferMap = {
    ...buffers,
    [currentLanguage]: currentCode,
  };
  return {
    buffers: updated,
    language: nextLanguage,
    code: updated[nextLanguage],
  };
}

export function isBufferDirty(
  buffers: CodeBufferMap,
  starterCode: StarterCodeMap,
  language: ExecutionLanguage,
): boolean {
  return buffers[language] !== (starterCode[language] ?? "");
}

export function resetBufferForLanguage(
  buffers: CodeBufferMap,
  starterCode: StarterCodeMap,
  language: ExecutionLanguage,
): CodeBufferMap {
  return {
    ...buffers,
    [language]: starterCode[language] ?? "",
  };
}

export type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function loadEditorPreferences(storage?: StorageLike | null): EditorPreferences {
  if (!storage) return { ...DEFAULT_EDITOR_PREFERENCES };
  try {
    const raw = storage.getItem(EDITOR_PREFERENCES_KEY);
    if (!raw) return { ...DEFAULT_EDITOR_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<EditorPreferences>;
    return {
      fontSize: clampFontSize(
        typeof parsed.fontSize === "number" ? parsed.fontSize : DEFAULT_EDITOR_PREFERENCES.fontSize,
      ),
      tabSize: parsed.tabSize === 2 || parsed.tabSize === 4 ? parsed.tabSize : 4,
      wordWrap: parsed.wordWrap === "on" || parsed.wordWrap === "off" ? parsed.wordWrap : "off",
      minimap: typeof parsed.minimap === "boolean" ? parsed.minimap : false,
      autoFullscreen:
        typeof parsed.autoFullscreen === "boolean"
          ? parsed.autoFullscreen
          : DEFAULT_EDITOR_PREFERENCES.autoFullscreen,
    };
  } catch {
    return { ...DEFAULT_EDITOR_PREFERENCES };
  }
}

export function saveEditorPreferences(
  prefs: EditorPreferences,
  storage?: StorageLike | null,
): void {
  if (!storage) return;
  try {
    storage.setItem(EDITOR_PREFERENCES_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private browsing errors cleanly.
  }
}

export function loadWorkbenchLayout(storage?: StorageLike | null): WorkbenchLayoutPreferences {
  if (!storage) return { ...DEFAULT_WORKBENCH_LAYOUT };
  try {
    const raw = storage.getItem(WORKBENCH_LAYOUT_KEY);
    if (!raw) return { ...DEFAULT_WORKBENCH_LAYOUT };
    const parsed = JSON.parse(raw) as Partial<WorkbenchLayoutPreferences>;
    return {
      leftWidthPct: clampLeftWidthPct(
        typeof parsed.leftWidthPct === "number"
          ? parsed.leftWidthPct
          : DEFAULT_WORKBENCH_LAYOUT.leftWidthPct,
      ),
      editorHeightPct: clampEditorHeightPct(
        typeof parsed.editorHeightPct === "number"
          ? parsed.editorHeightPct
          : DEFAULT_WORKBENCH_LAYOUT.editorHeightPct,
      ),
      descriptionCollapsed:
        typeof parsed.descriptionCollapsed === "boolean" ? parsed.descriptionCollapsed : false,
      outputCollapsed: typeof parsed.outputCollapsed === "boolean" ? parsed.outputCollapsed : false,
    };
  } catch {
    return { ...DEFAULT_WORKBENCH_LAYOUT };
  }
}

export function saveWorkbenchLayout(
  layout: WorkbenchLayoutPreferences,
  storage?: StorageLike | null,
): void {
  if (!storage) return;
  try {
    storage.setItem(WORKBENCH_LAYOUT_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage quota or private browsing errors cleanly.
  }
}

export type PracticeFilterState = {
  query: string;
  difficulty: "all" | ProblemDifficulty;
  track: "all" | string;
  topic: "all" | string;
  language: "all" | ExecutionLanguage;
  status: "all" | PracticeCompletionStatus;
};

export function collectAvailableConcepts(
  problems: readonly PracticeProblemLibraryItem[],
): string[] {
  const set = new Set<string>();
  for (const problem of problems) {
    for (const concept of problem.concepts) {
      set.add(concept);
    }
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/**
 * Returns the distinct topics present in the selected lesson of a curriculum track
 * (or across all lessons in the track when `selectedLessonSlug === "all"`).
 */
export function collectContextualTrackTopics(
  track: PracticeLearningTrack | null,
  selectedLessonSlug: string,
  problemBySlug: ReadonlyMap<string, PracticeProblemLibraryItem>,
): Array<{ slug: string; name: string }> {
  if (!track) return [];
  const seen = new Map<string, string>();
  for (const mod of track.modules) {
    if (selectedLessonSlug !== "all" && mod.slug !== selectedLessonSlug) continue;
    for (const slug of mod.problemSlugs) {
      const problem = problemBySlug.get(slug);
      if (!problem) continue;
      for (const topic of problem.topics) {
        if (!seen.has(topic.slug)) seen.set(topic.slug, topic.name);
      }
    }
  }
  return [...seen.entries()].map(([slug, name]) => ({ slug, name }));
}

export function filterPracticeProblems(
  problems: readonly PracticeProblemLibraryItem[],
  filters: PracticeFilterState,
): PracticeProblemLibraryItem[] {
  const normalizedQuery = filters.query.trim().toLowerCase();
  return problems.filter((problem) => {
    if (filters.difficulty !== "all" && problem.difficulty !== filters.difficulty) {
      return false;
    }
    if (
      filters.track !== "all" &&
      !problem.placements.some((pl) => pl.trackSlug === filters.track)
    ) {
      return false;
    }
    if (
      filters.topic !== "all" &&
      !problem.topics.some((t) => t.slug === filters.topic || t.name === filters.topic) &&
      !problem.concepts.includes(filters.topic)
    ) {
      return false;
    }
    if (filters.language !== "all" && !problem.supportedLanguages.includes(filters.language)) {
      return false;
    }
    if (
      filters.status !== "all" &&
      problem.completionStatus !== filters.status &&
      !(filters.status === "browser_checked" && problem.browserChecked)
    ) {
      return false;
    }
    if (normalizedQuery) {
      const matchesTitle = problem.title.toLowerCase().includes(normalizedQuery);
      const matchesSlug = problem.slug.toLowerCase().includes(normalizedQuery);
      const matchesConcept = problem.concepts.some((c) =>
        c.toLowerCase().includes(normalizedQuery),
      );
      const matchesTrack = problem.placements.some(
        (pl) =>
          pl.trackCode.toLowerCase().includes(normalizedQuery) ||
          pl.trackTitle.toLowerCase().includes(normalizedQuery) ||
          pl.moduleTitle.toLowerCase().includes(normalizedQuery),
      );
      if (!matchesTitle && !matchesSlug && !matchesConcept && !matchesTrack) {
        return false;
      }
    }
    return true;
  });
}

/**
 * Recommends up to `limit` next problems based on track/module order and genuine prerequisite
 * completion, without ever locking users out of any challenge.
 */
export function computeRecommendedNextSlugs(
  problems: readonly PracticeProblemLibraryItem[],
  tracks: readonly PracticeLearningTrack[],
  limit: number = 4,
): string[] {
  const bySlug = new Map(problems.map((p) => [p.slug, p]));
  const solvedSlugs = new Set(
    problems.filter((p) => p.completionStatus === "solved").map((p) => p.slug),
  );

  // Build ordered unique candidate list walking active tracks and modules in curriculum order.
  const orderedSlugs: string[] = [];
  const seen = new Set<string>();
  for (const track of tracks) {
    if (track.status !== "active") continue;
    for (const mod of track.modules) {
      for (const slug of mod.problemSlugs) {
        if (!seen.has(slug) && bySlug.has(slug)) {
          seen.add(slug);
          orderedSlugs.push(slug);
        }
      }
    }
  }
  for (const problem of problems) {
    if (!seen.has(problem.slug)) {
      seen.add(problem.slug);
      orderedSlugs.push(problem.slug);
    }
  }

  const ready: string[] = [];
  const fallback: string[] = [];

  for (const slug of orderedSlugs) {
    const item = bySlug.get(slug);
    if (!item || item.completionStatus === "solved") continue;
    const prereqsMet = item.prerequisites.every((pr) => solvedSlugs.has(pr.slug));
    if (prereqsMet) {
      ready.push(slug);
    } else {
      fallback.push(slug);
    }
  }

  // Prioritize problems whose prerequisites are already met, then earliest remaining problems.
  return [...ready, ...fallback].slice(0, Math.max(0, limit));
}

export type MarkdownInlineToken =
  | { type: "text"; value: string }
  | { type: "strong"; value: string }
  | { type: "code"; value: string };

export type MarkdownBlock =
  | { type: "heading"; text: string }
  | { type: "paragraph"; tokens: MarkdownInlineToken[] }
  | { type: "list"; items: MarkdownInlineToken[][] };

export function tokenizeInlineCode(text: string): MarkdownInlineToken[] {
  const tokens: MarkdownInlineToken[] = [];
  const parts = text.split("`");
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;
    if (i % 2 === 1) {
      tokens.push({ type: "code", value: part });
      continue;
    }
    const boldParts = part.split("**");
    if (boldParts.length >= 3 && boldParts.length % 2 === 1) {
      for (let j = 0; j < boldParts.length; j++) {
        const segment = boldParts[j];
        if (!segment) continue;
        tokens.push({ type: j % 2 === 1 ? "strong" : "text", value: segment });
      }
    } else {
      tokens.push({ type: "text", value: part });
    }
  }
  return tokens;
}

/**
 * Safe minimal markdown parser for trusted server-stored problem statements and constraints.
 * Supports `### Heading`, bullet lists (`- item`), paragraphs, and inline `` `code` `` spans
 * without ever using dangerouslySetInnerHTML.
 */
export function parseProblemMarkdown(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let listItems: MarkdownInlineToken[][] = [];
  let paragraphLines: string[] = [];

  function flushList() {
    if (listItems.length > 0) {
      blocks.push({ type: "list", items: listItems });
      listItems = [];
    }
  }

  function flushParagraph() {
    if (paragraphLines.length > 0) {
      blocks.push({
        type: "paragraph",
        tokens: tokenizeInlineCode(paragraphLines.join(" ")),
      });
      paragraphLines = [];
    }
  }

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      flushParagraph();
      continue;
    }
    if (line.startsWith("### ")) {
      flushList();
      flushParagraph();
      blocks.push({ type: "heading", text: line.slice(4).trim() });
      continue;
    }
    if (line.startsWith("- ")) {
      flushParagraph();
      listItems.push(tokenizeInlineCode(line.slice(2).trim()));
      continue;
    }
    flushList();
    paragraphLines.push(line);
  }

  flushList();
  flushParagraph();
  return blocks;
}
