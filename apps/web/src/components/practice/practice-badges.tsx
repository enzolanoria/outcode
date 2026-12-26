"use client";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  Cpu,
  FlaskConical,
  MonitorCheck,
  Loader2,
  TerminalSquare,
  XCircle,
} from "lucide-react";
import type {
  PracticeCompletionStatus,
  ProblemDifficulty,
  SubmissionStatus,
  SubmissionVerdict,
} from "@/config/execution";

export const DIFFICULTY_LABELS: Record<ProblemDifficulty, string> = {
  easy: "Easy",
  medium: "Medium",
  hard: "Hard",
};

export const COMPLETION_LABELS: Record<PracticeCompletionStatus, string> = {
  unstarted: "Unstarted",
  attempted: "Attempted",
  simulated_accepted: "Simulated pass",
  solved: "Solved (Server Verified)",
  browser_checked: "Browser Checked (Public Tests)",
};

export const VERDICT_LABELS: Record<SubmissionVerdict, string> = {
  accepted: "Accepted",
  wrong_answer: "Wrong Answer",
  compilation_error: "Compilation Error",
  runtime_error: "Runtime Error",
  time_limit_exceeded: "Time Limit Exceeded",
  memory_limit_exceeded: "Memory Limit Exceeded",
  internal_error: "Internal Error",
};

export function DifficultyBadge({ difficulty }: { difficulty: ProblemDifficulty }) {
  return (
    <span className="practice-difficulty-pill" data-difficulty={difficulty}>
      <span className="practice-dot" aria-hidden="true" />
      {DIFFICULTY_LABELS[difficulty]}
    </span>
  );
}

export function CompletionStatusBadge({ status }: { status: PracticeCompletionStatus }) {
  return (
    <span className="practice-status-pill" data-completion={status}>
      {status === "solved" ? (
        <CheckCircle2 size={14} aria-hidden="true" />
      ) : status === "browser_checked" ? (
        <MonitorCheck size={14} aria-hidden="true" />
      ) : status === "simulated_accepted" ? (
        <FlaskConical size={14} aria-hidden="true" />
      ) : status === "attempted" ? (
        <Clock size={14} aria-hidden="true" />
      ) : (
        <Circle size={14} aria-hidden="true" />
      )}
      {COMPLETION_LABELS[status]}
    </span>
  );
}

export function SubmissionVerdictBadge({
  status,
  verdict,
  isSimulated,
}: {
  status: SubmissionStatus;
  verdict: SubmissionVerdict | null;
  isSimulated?: boolean;
}) {
  const tone =
    status === "queued" || status === "running"
      ? "pending"
      : verdict === "accepted"
        ? isSimulated
          ? "simulated"
          : "success"
        : verdict === "time_limit_exceeded" || verdict === "memory_limit_exceeded"
          ? "warning"
          : "danger";

  const label =
    status === "queued"
      ? "Queued"
      : status === "running"
        ? "Running"
        : verdict
          ? VERDICT_LABELS[verdict]
          : "Failed";

  return (
    <span className="practice-verdict-pill" data-tone={tone}>
      {status === "queued" ? (
        <Clock size={14} aria-hidden="true" />
      ) : status === "running" ? (
        <Loader2 size={14} className="practice-spin" aria-hidden="true" />
      ) : verdict === "accepted" ? (
        isSimulated ? (
          <FlaskConical size={14} aria-hidden="true" />
        ) : (
          <CheckCircle2 size={14} aria-hidden="true" />
        )
      ) : verdict === "compilation_error" ? (
        <TerminalSquare size={14} aria-hidden="true" />
      ) : verdict === "time_limit_exceeded" ? (
        <Clock size={14} aria-hidden="true" />
      ) : verdict === "memory_limit_exceeded" ? (
        <Cpu size={14} aria-hidden="true" />
      ) : verdict === "internal_error" ? (
        <AlertTriangle size={14} aria-hidden="true" />
      ) : (
        <XCircle size={14} aria-hidden="true" />
      )}
      {label}
    </span>
  );
}

export function SimulatedBadge() {
  return (
    <span
      className="practice-simulated-pill"
      title="Evaluated by a dev/test mock adapter, not a live sandbox"
    >
      <FlaskConical size={13} aria-hidden="true" />
      Simulated (mock)
    </span>
  );
}
