import { useEffect, useRef } from "react";
import { Check } from "lucide-react";
import { ButtonLink } from "@/components/ui/primitives";
import { competencies, type FirstCommitResult } from "@/config/first-commit";
import { skills } from "@/config/profile";

const practiceTips = {
  fundamentals: "Practice variables, loops, functions and basic data types.",
  output: "Trace short programs by hand and track changes to variables.",
  bugs: "Read code against its requirements and test boundary cases.",
  logic: "Break problems into steps and compare possible algorithms.",
} as const;

const formatScore = new Intl.NumberFormat("en", { maximumFractionDigits: 2 });

export function FirstCommitResults({ result }: { result: FirstCommitResult }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const categories = Object.entries(competencies) as [
    keyof typeof competencies,
    (typeof competencies)[keyof typeof competencies],
  ][];
  const weakest = [...categories].sort(
    ([a, first], [b, second]) =>
      result.categoryPerformance[a] / first.count - result.categoryPerformance[b] / second.count,
  )[0][0];

  return (
    <section
      className="dashboard-panel assessment-intro assessment-results"
      aria-labelledby="result-heading"
    >
      <div className="assessment-meta">
        <Check aria-hidden="true" size={24} />
        <span>Assessment complete · Saved to your profile</span>
      </div>
      <h2 id="result-heading" ref={heading} tabIndex={-1}>
        Your First Commit results
      </h2>
      <dl className="assessment-result-summary">
        <div>
          <dt>Final score</dt>
          <dd>{formatScore.format(result.score)}%</dd>
        </div>
        <div>
          <dt>Provisional skill classification</dt>
          <dd>{skills[result.classification]}</dd>
        </div>
      </dl>
      <p>
        This learning assessment estimates your starting point. Competitive ranking will be a
        separate feature.
      </p>
      <h3>Category performance</h3>
      <ul className="assessment-competencies assessment-breakdown">
        {categories.map(([key, category]) => {
          const correct = result.categoryPerformance[key];
          return (
            <li key={key}>
              <strong>{category.label}</strong>
              <p>
                {correct} of {category.count} correct ·{" "}
                {formatScore.format((correct / category.count) * 100)}%
              </p>
              <progress aria-label={category.label} value={correct} max={category.count} />
              <p className="form-hint">
                Weight {category.weight}% ·{" "}
                {formatScore.format((correct / category.count) * category.weight)} points earned
              </p>
            </li>
          );
        })}
      </ul>
      <h3>What to practice next</h3>
      <p>
        {result.score === 100
          ? "You answered every question correctly. Try more challenging programming exercises to keep building your skills."
          : practiceTips[weakest]}
      </p>
      <ButtonLink href="/dashboard">Return to dashboard</ButtonLink>
    </section>
  );
}
