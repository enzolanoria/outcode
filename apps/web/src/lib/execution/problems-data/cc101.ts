import type { CuratedProblemDefinition, ProblemCurriculumMapping, ReferenceSolver } from "./types";
import {
  CC101_LESSON_1_MAPPINGS,
  CC101_LESSON_1_PROBLEMS,
  CC101_LESSON_1_SOLVERS,
} from "./cc101-lessons/lesson-1-fundamentals";
import {
  CC101_LESSON_2_MAPPINGS,
  CC101_LESSON_2_PROBLEMS,
  CC101_LESSON_2_SOLVERS,
} from "./cc101-lessons/lesson-2-operators";
import {
  CC101_LESSON_3_MAPPINGS,
  CC101_LESSON_3_PROBLEMS,
  CC101_LESSON_3_SOLVERS,
} from "./cc101-lessons/lesson-3-strings";
import {
  CC101_LESSON_4_MAPPINGS,
  CC101_LESSON_4_PROBLEMS,
  CC101_LESSON_4_SOLVERS,
} from "./cc101-lessons/lesson-4-typecasting";
import {
  CC101_LESSON_5_MAPPINGS,
  CC101_LESSON_5_PROBLEMS,
  CC101_LESSON_5_SOLVERS,
} from "./cc101-lessons/lesson-5-libraries";
import {
  CC101_LESSON_6_MAPPINGS,
  CC101_LESSON_6_PROBLEMS,
  CC101_LESSON_6_SOLVERS,
} from "./cc101-lessons/lesson-6-selection";
import {
  CC101_LESSON_7_MAPPINGS,
  CC101_LESSON_7_PROBLEMS,
  CC101_LESSON_7_SOLVERS,
} from "./cc101-lessons/lesson-7-iteration";
import {
  CC101_LESSON_8_MAPPINGS,
  CC101_LESSON_8_PROBLEMS,
  CC101_LESSON_8_SOLVERS,
} from "./cc101-lessons/lesson-8-arrays";

export const CC101_PROBLEMS: readonly CuratedProblemDefinition[] = [
  ...CC101_LESSON_1_PROBLEMS,
  ...CC101_LESSON_2_PROBLEMS,
  ...CC101_LESSON_3_PROBLEMS,
  ...CC101_LESSON_4_PROBLEMS,
  ...CC101_LESSON_5_PROBLEMS,
  ...CC101_LESSON_6_PROBLEMS,
  ...CC101_LESSON_7_PROBLEMS,
  ...CC101_LESSON_8_PROBLEMS,
];

export const CC101_SOLVERS: Record<string, ReferenceSolver> = {
  ...CC101_LESSON_1_SOLVERS,
  ...CC101_LESSON_2_SOLVERS,
  ...CC101_LESSON_3_SOLVERS,
  ...CC101_LESSON_4_SOLVERS,
  ...CC101_LESSON_5_SOLVERS,
  ...CC101_LESSON_6_SOLVERS,
  ...CC101_LESSON_7_SOLVERS,
  ...CC101_LESSON_8_SOLVERS,
};

export const CC101_CURRICULUM_MAPPINGS: readonly ProblemCurriculumMapping[] = [
  ...CC101_LESSON_1_MAPPINGS,
  ...CC101_LESSON_2_MAPPINGS,
  ...CC101_LESSON_3_MAPPINGS,
  ...CC101_LESSON_4_MAPPINGS,
  ...CC101_LESSON_5_MAPPINGS,
  ...CC101_LESSON_6_MAPPINGS,
  ...CC101_LESSON_7_MAPPINGS,
  ...CC101_LESSON_8_MAPPINGS,
];
