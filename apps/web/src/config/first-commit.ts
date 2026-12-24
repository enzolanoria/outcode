export type PublicQuestion = {
  id: string;
  statement: string;
  code?: string;
  language: "pseudocode" | "javascript" | "neutral";
  choices: { id: string; text: string }[];
};

export const competencies = {
  fundamentals: {
    label: "Programming fundamentals",
    count: 3,
    weight: 20,
    description: "Variables, control flow, functions and data types.",
  },
  output: {
    label: "Output prediction",
    count: 3,
    weight: 25,
    description: "Read code and trace how it behaves.",
  },
  bugs: {
    label: "Bug identification",
    count: 2,
    weight: 25,
    description: "Find logical errors and incorrect behavior.",
  },
  logic: {
    label: "Problem-solving logic",
    count: 2,
    weight: 30,
    description: "Choose algorithms and reason through solutions.",
  },
} as const;

export type CategoryPerformance = Record<keyof typeof competencies, number>;
export type CompletedClassification = "beginner" | "intermediate" | "advanced" | "expert";
export type FirstCommitResult = {
  score: number;
  classification: CompletedClassification;
  categoryPerformance: CategoryPerformance;
  completedAt: string;
};
