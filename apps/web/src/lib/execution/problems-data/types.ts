import type {
  ExecutionLanguage,
  ProblemDifficulty,
  StarterCodeMap,
  TrackStatus,
} from "../../../config/execution";

export type CuratedTestCase = {
  input: string;
  expectedOutput: string;
  isHidden: boolean;
};

export type CuratedProblemDefinition = {
  slug: string;
  title: string;
  difficulty: ProblemDifficulty;
  version: number;
  baseTimeLimitMs: number;
  baseMemoryLimitKb: number;
  supportedLanguages: readonly ExecutionLanguage[];
  learningObjectives: readonly string[];
  conceptPracticeNote: string | null;
  statementMd: string;
  constraintsMd: string;
  starterCode: StarterCodeMap;
  testCases: readonly CuratedTestCase[];
};

export type CurriculumModuleDefinition = {
  slug: string;
  title: string;
  description: string;
  orderIndex: number;
};

export type LearningTrackDefinition = {
  slug: string;
  code: string;
  title: string;
  subtitle: string;
  description: string;
  orderIndex: number;
  targetProblemCount: number;
  status: TrackStatus;
  curriculumNote: string | null;
  modules: readonly CurriculumModuleDefinition[];
};

export type TopicDefinition = {
  slug: string;
  name: string;
  description: string;
  orderIndex: number;
};

export type ProblemPlacementDefinition = {
  trackSlug: string;
  moduleSlug: string;
  orderIndex: number;
  isPrimary: boolean;
};

export type ProblemCurriculumMapping = {
  slug: string;
  placements: readonly ProblemPlacementDefinition[];
  topicSlugs: readonly string[];
  prerequisiteSlugs: readonly string[];
};

export type ReferenceSolver = (input: string) => string;
