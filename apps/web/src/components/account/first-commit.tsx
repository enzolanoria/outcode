"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Circle, GitCommitHorizontal, LogOut } from "lucide-react";
import { beginFirstCommit, submitFirstCommit } from "@/app/(account)/first-commit/actions";
import { suppressNextSingularityOnce } from "@/lib/branding/singularity";
import { Button, ButtonLink, Container, Eyebrow } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { competencies, type FirstCommitResult, type PublicQuestion } from "@/config/first-commit";
import { FirstCommitResults } from "./first-commit-results";

export function FirstCommit({ initialResult }: { initialResult: FirstCommitResult | null }) {
  const [submittedResult, setSubmittedResult] = useState<FirstCommitResult | null>(null);
  const result = initialResult ?? submittedResult;
  const [attemptId, setAttemptId] = useState("");
  const busy = useRef(false);
  const [questions, setQuestions] = useState<PublicQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [position, setPosition] = useState(0);
  const [review, setReview] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [exitRequest, setExitRequest] = useState<{ proceed: () => void } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const active = questions.length > 0 && !result;
  const answered = Object.keys(answers).length;

  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const checkLink = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      const link = event.target.closest("a[href]");
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.target === "_blank" ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const destination = new URL(link.href);
      if (destination.origin !== location.origin || link.hasAttribute("download")) return;
      if (destination.pathname === location.pathname && destination.search === location.search)
        return;
      event.preventDefault();
      event.stopPropagation();
      if (busy.current) return;
      setExitRequest(
        (current) =>
          current ?? {
            proceed: () => {
              window.removeEventListener("beforeunload", warn);
              suppressNextSingularityOnce();
              window.location.assign(destination.href);
            },
          },
      );
    };
    const checkSignOut = (event: Event) => {
      if (!(event instanceof CustomEvent) || typeof event.detail?.proceed !== "function") return;
      event.preventDefault();
      if (busy.current) return;
      const proceed = event.detail.proceed as () => void;
      setExitRequest((current) => current ?? { proceed });
    };
    const signedOut = () => window.removeEventListener("beforeunload", warn);
    // A browser history restore must not revive an assessment the player left.
    const resetRestoredAssessment = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      setQuestions([]);
      setAnswers({});
      setPosition(0);
      setReview(false);
      setAttemptId("");
      setError("");
      setExitRequest(null);
    };
    window.addEventListener("outcode:before-sign-out", checkSignOut);
    window.addEventListener("outcode:signed-out", signedOut);
    window.addEventListener("beforeunload", warn);
    window.addEventListener("pageshow", resetRestoredAssessment);
    document.addEventListener("click", checkLink, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("pageshow", resetRestoredAssessment);
      document.removeEventListener("click", checkLink, true);
      window.removeEventListener("outcode:before-sign-out", checkSignOut);
      window.removeEventListener("outcode:signed-out", signedOut);
    };
  }, [active]);

  useEffect(() => {
    if (active) heading.current?.focus();
  }, [active, position, review]);

  async function begin() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const attempt = await beginFirstCommit();
      if (attempt.status === "completed") {
        setSubmittedResult(attempt.result);
      } else {
        setAttemptId(attempt.attemptId);
        setQuestions(attempt.questions);
      }
    } catch {
      setError("Could not load the questions. Try again.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function submit() {
    if (busy.current || answered !== questions.length) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const submission = await submitFirstCommit({
        attemptId,
        answers: questions.map((question) => ({
          questionId: question.id,
          choiceId: answers[question.id],
        })),
      });
      if (submission.status === "completed") {
        setExitRequest(null);
        setSubmittedResult(submission.result);
      } else {
        setError(
          "The assessment or answers could not be verified. Reload First Commit to continue.",
        );
      }
    } catch {
      setError(
        "Could not confirm your submission. Try again or reopen First Commit to check your saved results.",
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function visit(index: number) {
    if (busy.current) return;
    setPosition(index);
    setReview(false);
    setError("");
  }

  const question = questions[position];

  return (
    <main id="main" className="dashboard-page first-commit-page">
      {exitRequest && (
        <Dialog
          title="Leaving so soon?"
          introduction={
            <div className="exit-dialog-intro">
              <Eyebrow>First Commit / Exit Assessment</Eyebrow>
              <span className="dashboard-icon">
                <LogOut aria-hidden="true" size={24} />
              </span>
            </div>
          }
          descriptionId="exit-assessment-description"
          onDismiss={() => setExitRequest(null)}
          confirmation={{
            continueLabel: "Continue assessment",
            leaveLabel: "Leave assessment",
            onLeave: () => {
              setExitRequest(null);
              exitRequest.proceed();
            },
          }}
        >
          <p id="exit-assessment-description">
            Your unfinished answers will be discarded. You can reopen these questions when you
            return.
          </p>
        </Dialog>
      )}
      <Container>
        <Eyebrow>Placement assessment</Eyebrow>
        <h1>First Commit</h1>
        {result ? (
          <FirstCommitResults result={result} />
        ) : !active ? (
          <section
            className="dashboard-panel assessment-intro"
            aria-labelledby="assessment-intro-heading"
          >
            <div className="assessment-meta">
              <GitCommitHorizontal aria-hidden="true" size={28} />
              <span>10 questions</span>
              <span>5–10 minutes</span>
              <span>No time limit</span>
            </div>
            <h2 id="assessment-intro-heading">Find your starting point.</h2>
            <p>
              Try an optional set of programming challenges designed to estimate provisional
              programming proficiency across four competencies.
            </p>
            <ul className="assessment-competencies">
              {Object.values(competencies).map((competency) => (
                <li key={competency.label}>
                  <strong>{competency.label}</strong>
                  <p>{competency.description}</p>
                </li>
              ))}
            </ul>
            <p>
              Review all 10 answers before submitting. Your result is final and will set your
              provisional skill classification. Refreshing or leaving can discard unfinished
              answers.
            </p>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <div className="assessment-actions">
              <Button onClick={begin} loading={pending}>
                {pending ? "Loading…" : "Begin assessment"} <ArrowRight aria-hidden="true" />
              </Button>
              <ButtonLink href="/dashboard" variant="secondary">
                Skip to dashboard
              </ButtonLink>
            </div>
          </section>
        ) : (
          <>
            <div className="assessment-progress">
              <span role="status">
                {answered} of {questions.length} answered
              </span>
              <progress
                aria-label="Assessment questions answered"
                value={answered}
                max={questions.length}
              />
              <ButtonLink variant="quiet" href="/dashboard">
                Exit assessment
              </ButtonLink>
            </div>
            <div className="assessment-layout">
              <section
                className="dashboard-panel assessment-question"
                aria-labelledby="question-heading"
              >
                {review ? (
                  <>
                    <h2 id="question-heading" ref={heading} tabIndex={-1}>
                      Review your answers
                    </h2>
                    <p>
                      {questions.length - answered} unanswered. Select any question to revisit your
                      answer.
                    </p>
                    <ol className="assessment-review">
                      {questions.map((item, index) => (
                        <li key={item.id}>
                          <strong>Question {index + 1}</strong>
                          <p>{item.statement}</p>
                          <p>
                            {item.choices.find((choice) => choice.id === answers[item.id])?.text ??
                              "Unanswered"}
                          </p>
                          <Button
                            variant="secondary"
                            disabled={pending}
                            onClick={() => visit(index)}
                          >
                            Revisit question {index + 1}
                          </Button>
                        </li>
                      ))}
                    </ol>
                    <p className="dashboard-note">
                      Submit when you are ready. You can complete First Commit once.
                    </p>
                    {error && (
                      <p role="alert" className="form-error">
                        {error}
                      </p>
                    )}
                    <div className="assessment-actions" aria-busy={pending}>
                      <Button
                        onClick={submit}
                        loading={pending}
                        disabled={answered !== questions.length}
                      >
                        {pending ? "Submitting…" : "Submit assessment"}{" "}
                        <ArrowRight aria-hidden="true" />
                      </Button>
                    </div>
                    {pending && <p role="status">Saving your assessment…</p>}
                  </>
                ) : (
                  <>
                    <h2 id="question-heading" ref={heading} tabIndex={-1}>
                      Question {position + 1} of {questions.length}
                    </h2>
                    <p className="assessment-statement">{question.statement}</p>
                    {question.language === "pseudocode" && (
                      <p className="form-hint">
                        Pseudocode · statements run in order. END closes a block; = assigns a value
                        or compares equality inside a condition.
                      </p>
                    )}
                    {question.code && (
                      <div className="assessment-code">
                        <span>
                          {question.language === "javascript" ? "JavaScript" : "Pseudocode"}
                        </span>
                        <pre tabIndex={0}>
                          <code>{question.code}</code>
                        </pre>
                      </div>
                    )}
                    <fieldset className="assessment-choices">
                      <legend>Choose one answer</legend>
                      {question.choices.map((choice, i) => (
                        <label key={choice.id} className="assessment-choice">
                          <input
                            type="radio"
                            name={question.id}
                            value={choice.id}
                            checked={answers[question.id] === choice.id}
                            onChange={() =>
                              setAnswers((old) => ({ ...old, [question.id]: choice.id }))
                            }
                          />
                          <span className="assessment-letter">{String.fromCharCode(65 + i)}</span>
                          <span>{choice.text}</span>
                        </label>
                      ))}
                    </fieldset>
                    <div className="assessment-actions">
                      {position > 0 && (
                        <Button variant="secondary" onClick={() => visit(position - 1)}>
                          <ArrowLeft aria-hidden="true" /> Previous
                        </Button>
                      )}
                      <Button
                        onClick={() =>
                          position === questions.length - 1 ? setReview(true) : visit(position + 1)
                        }
                      >
                        {position === questions.length - 1 ? "Review answers" : "Next question"}{" "}
                        <ArrowRight aria-hidden="true" />
                      </Button>
                    </div>
                  </>
                )}
              </section>
              <aside
                className="dashboard-panel assessment-navigation"
                aria-label="Question navigation"
              >
                <h2>Questions</h2>
                <div className="assessment-index">
                  {questions.map((item, index) => (
                    <button
                      key={item.id}
                      type="button"
                      aria-current={!review && index === position ? "step" : undefined}
                      aria-label={`Question ${index + 1}, ${answers[item.id] !== undefined ? "answered" : "unanswered"}`}
                      disabled={pending}
                      onClick={() => visit(index)}
                    >
                      {index + 1}
                      {answers[item.id] !== undefined ? (
                        <Check size={14} aria-hidden="true" />
                      ) : (
                        <Circle size={14} aria-hidden="true" />
                      )}
                    </button>
                  ))}
                </div>
                {!review && (
                  <Button variant="secondary" onClick={() => setReview(true)}>
                    Review answers
                  </Button>
                )}
              </aside>
            </div>
          </>
        )}
      </Container>
    </main>
  );
}
