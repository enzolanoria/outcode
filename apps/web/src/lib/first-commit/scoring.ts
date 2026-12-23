import "server-only";
import { z } from "zod";
import {
  competencies,
  type CategoryPerformance,
  type CompletedClassification,
} from "../../config/first-commit";
import { bank, selectAssessment } from "./bank";

const competencySchema = z.enum(["fundamentals", "output", "bugs", "logic"]);
const choiceSchema = z.object({ id: z.string(), text: z.string() });
const questionSchema = z.object({
  id: z.string(),
  statement: z.string(),
  code: z.string().optional(),
  language: z.enum(["pseudocode", "javascript", "neutral"]),
  choices: z.array(choiceSchema).length(4),
  competency: competencySchema,
  correctChoiceId: z.string(),
});

export const authorizedQuestionsSchema = z.array(questionSchema).length(10);
export type AuthorizedQuestion = z.infer<typeof questionSchema>;

export const submissionSchema = z.strictObject({
  attemptId: z.uuid(),
  answers: z
    .array(
      z.strictObject({
        questionId: z.string(),
        choiceId: z.string(),
      }),
    )
    .length(10),
});

export function createAuthorizedQuestions(language?: string): AuthorizedQuestion[] {
  return selectAssessment(language).map((question) => {
    const original = bank.find((item) => item.id === question.id)!;
    return {
      ...question,
      competency: original.competency,
      correctChoiceId: String(original.correct),
    };
  });
}

export function publicQuestions(questions: AuthorizedQuestion[]) {
  return questions.map(({ id, statement, code, language, choices }) => ({
    id,
    statement,
    code,
    language,
    choices,
  }));
}

// Six units represent one percentage point. Every question has an integer weight
// in these units, so classification and persistence require no rounding.
export const SCORE_UNITS_PER_PERCENT = 6;

export function classifyScore(scoreUnits: number): CompletedClassification {
  if (scoreUnits < 40 * SCORE_UNITS_PER_PERCENT) return "beginner";
  if (scoreUnits < 70 * SCORE_UNITS_PER_PERCENT) return "intermediate";
  if (scoreUnits < 90 * SCORE_UNITS_PER_PERCENT) return "advanced";
  return "expert";
}

export function scoreAssessment(
  questions: AuthorizedQuestion[],
  answers: z.infer<typeof submissionSchema>["answers"],
) {
  const questionsById = new Map(questions.map((question) => [question.id, question]));
  const submitted = new Set<string>();
  const categoryPerformance: CategoryPerformance = {
    fundamentals: 0,
    output: 0,
    bugs: 0,
    logic: 0,
  };
  for (const answer of answers) {
    const question = questionsById.get(answer.questionId);
    if (
      !question ||
      submitted.has(answer.questionId) ||
      !question.choices.some((choice) => choice.id === answer.choiceId)
    )
      return null;
    submitted.add(answer.questionId);
    if (answer.choiceId === question.correctChoiceId) categoryPerformance[question.competency]++;
  }
  if (submitted.size !== questions.length) return null;

  let scoreUnits = 0;
  for (const category of competencySchema.options) {
    const { count, weight } = competencies[category];
    scoreUnits += categoryPerformance[category] * ((weight * SCORE_UNITS_PER_PERCENT) / count);
  }

  return {
    answers,
    scoreUnits,
    categoryPerformance,
    classification: classifyScore(scoreUnits),
  };
}
