"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { isTerminalMatchStatus, type MatchSnapshot } from "@/config/matches";
import {
  createMatchRealtimeController,
  type MatchRealtimeUiState,
  type MatchTerminalAccessOutcome,
} from "@/lib/matches/realtime-client";

const INITIAL_MATCH_REALTIME_STATE: MatchRealtimeUiState = {
  connectionState: "connecting",
  presenceAvailable: false,
  presenceByUser: {},
  clockOffsetMs: 0,
};

export function useMatchRealtime({
  matchId,
  roomCode,
  enabled,
  latestMatchRef,
  onSnapshot,
  onAccessRevoked,
  onSyncIssueChange,
}: {
  matchId: string;
  roomCode: string;
  enabled: boolean;
  latestMatchRef: RefObject<MatchSnapshot>;
  onSnapshot: (snapshot: MatchSnapshot) => void;
  onAccessRevoked: (outcome: MatchTerminalAccessOutcome) => void;
  onSyncIssueChange: (issue: string | null) => void;
}) {
  const callbacksRef = useRef({ onSnapshot, onAccessRevoked, onSyncIssueChange });
  const controllerRef = useRef<ReturnType<typeof createMatchRealtimeController> | null>(null);
  const [state, setState] = useState<MatchRealtimeUiState>(INITIAL_MATCH_REALTIME_STATE);

  useEffect(() => {
    callbacksRef.current = { onSnapshot, onAccessRevoked, onSyncIssueChange };
  });

  useEffect(() => {
    if (!enabled || isTerminalMatchStatus(latestMatchRef.current.status)) return;

    const controller = createMatchRealtimeController({
      matchId,
      roomCode,
      isHidden: () => document.hidden,
      isOnline: () => (typeof navigator === "undefined" ? true : navigator.onLine),
      getLatestSnapshot: () => latestMatchRef.current,
      onSnapshot: (snapshot) => callbacksRef.current.onSnapshot(snapshot),
      onAccessRevoked: (outcome) => callbacksRef.current.onAccessRevoked(outcome),
      onSyncIssueChange: (issue) => callbacksRef.current.onSyncIssueChange(issue),
      onStateChange: (nextState) => setState(nextState),
    });

    controllerRef.current = controller;
    controller.start();

    const onVisibility = () => controller.handleVisibilityChange();
    const onOnline = () => controller.handleOnline();
    const onOffline = () => controller.handleOffline();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      controller.stop();
      if (controllerRef.current === controller) controllerRef.current = null;
    };
  }, [enabled, latestMatchRef, matchId, roomCode]);

  return {
    ...state,
    triggerSyncNow: () => controllerRef.current?.triggerSyncNow(),
    stopSync: () => controllerRef.current?.stop(),
  };
}
