"use client";
import {
  Check,
  CircleCheck,
  Clock3,
  LoaderCircle,
  Minus,
  Pause,
  Play,
  Terminal,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import { motion } from "motion/react";
import { matchTimeline } from "@/config/match-preview";
import { usePreviewClock } from "@/hooks/use-preview-clock";
import { IconButton } from "@/components/ui/primitives";
import { PlayerAvatar } from "./player-avatar";
import { CodePreview } from "./code-preview";

function Player({ rival = false, progress }: { rival?: boolean; progress: number }) {
  return (
    <div className={"player" + (rival ? " rival" : "")}>
      <PlayerAvatar rival={rival} />
      <div>
        <strong>{rival ? "nullpointer" : "bytepilot"}</strong>
        <div className="meter">
          <span style={{ transform: "scaleX(" + progress + ")" }} />
        </div>
      </div>
    </div>
  );
}

function resultStatus(time: number) {
  if (time >= matchTimeline.win)
    return { label: "bytepilot wins!", icon: Trophy, className: "won" };
  if (time >= matchTimeline.accepted)
    return { label: "Accepted", icon: CircleCheck, className: "passed" };
  if (time >= matchTimeline.retest) return { label: "Testing…", icon: LoaderCircle, className: "" };
  if (time >= matchTimeline.firstFailure)
    return { label: "1 failed", icon: X, className: "failed" };
  if (time >= matchTimeline.firstTest)
    return { label: "Testing…", icon: LoaderCircle, className: "" };
  return {
    label: time < matchTimeline.typingStarts ? "Match start" : "Coding…",
    icon: Terminal,
    className: "",
  };
}

function Results({ time }: { time: number }) {
  const retest = time >= matchTimeline.retest;
  const { label, icon: Status, className } = resultStatus(time);
  return (
    <div className="results">
      <div className="flex justify-between items-center">
        <strong className="flex items-center gap-2">
          <Terminal size={17} />
          Test cases
        </strong>
        <motion.span
          className={`result ${className}`}
          key={label}
          initial={{ opacity: 0, y: 3 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <Status size={16} />
          {label}
        </motion.span>
      </div>
      <div className="cases">
        {[1, 2, 3].map((n) => {
          // Cases use (5,0), (3,4) and (-2,0). Only the middle one catches subtraction.
          const done = time >= (retest ? matchTimeline.retest : matchTimeline.firstTest) + n * 420;
          const problem = n === 2 && !retest;
          const Icon = !done ? Minus : problem ? X : Check;
          const state = !done ? "pending" : problem ? "failed" : "passed";
          return (
            <motion.span
              key={n + state}
              className={state}
              initial={{ opacity: 0.5, y: 2 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <Icon size={15} />
              Case 0{n}
            </motion.span>
          );
        })}
      </div>
    </div>
  );
}

export function MatchPreview() {
  const { ref, elapsed, paused, toggle } = usePreviewClock();
  const seconds = 90 - Math.floor(Math.min(matchTimeline.win, elapsed) / 1000);
  const opacity = Math.min(1, (matchTimeline.duration - elapsed) / matchTimeline.fadeDuration);
  return (
    <div className="match-shell" ref={ref}>
      <div className="match" role="group" aria-label="Scripted Code Rush match preview">
        <p className="sr-only">
          Fictional players bytepilot and nullpointer race to add two integers in C++. After a
          failed test, bytepilot replaces subtraction with addition, passes all three tests and
          wins.
        </p>
        <div className="match-header">
          <strong>
            <Zap fill="currentColor" size={19} />
            Code Rush
          </strong>
          <span className="preview-label">Match preview</span>
          <span aria-hidden="true" className="timer">
            <Clock3 size={16} />
            01:{String(seconds - 60).padStart(2, "0")}
          </span>
          <IconButton
            label={paused ? "Play match preview" : "Pause match preview"}
            onClick={toggle}
          >
            {paused ? (
              <Play size={15} fill="currentColor" />
            ) : (
              <Pause size={15} fill="currentColor" />
            )}
          </IconButton>
        </div>
        <div aria-hidden="true" className="match-body" style={{ opacity }}>
          <div className="players">
            <Player
              progress={
                elapsed >= matchTimeline.accepted ? 1 : 0.32 + Math.min(elapsed, 10000) / 20000
              }
            />
            <span className="vs">VS</span>
            <Player rival progress={0.22 + Math.min(elapsed, matchTimeline.win) / 26000} />
          </div>
          <CodePreview time={elapsed} />
          <Results time={elapsed} />
        </div>
      </div>
    </div>
  );
}
