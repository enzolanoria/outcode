"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { RoomSnapshot } from "@/config/rooms";
import type { RoomTerminalOutcome } from "@/lib/rooms/poller";
import {
  createRoomRealtimeController,
  type RoomRealtimeUiState,
} from "@/lib/rooms/realtime-client";

const INITIAL_REALTIME_STATE: RoomRealtimeUiState = {
  connectionState: "connecting",
  presenceAvailable: false,
  presenceByUser: {},
  clockOffsetMs: 0,
};

export function useRoomRealtime({
  code,
  enabled,
  isMutatingRef,
  requestSeqRef,
  latestSnapshotRef,
  onSnapshot,
  onTerminal,
  onSyncIssueChange,
}: {
  code: string;
  enabled: boolean;
  isMutatingRef: RefObject<boolean>;
  requestSeqRef: RefObject<number>;
  latestSnapshotRef: RefObject<RoomSnapshot>;
  onSnapshot: (snapshot: RoomSnapshot) => void;
  onTerminal: (outcome: RoomTerminalOutcome) => void;
  onSyncIssueChange: (issue: string | null) => void;
}) {
  const callbacksRef = useRef({ onSnapshot, onTerminal, onSyncIssueChange });
  const controllerRef = useRef<ReturnType<typeof createRoomRealtimeController> | null>(null);
  const [state, setState] = useState<RoomRealtimeUiState>(INITIAL_REALTIME_STATE);

  useEffect(() => {
    callbacksRef.current = { onSnapshot, onTerminal, onSyncIssueChange };
  });

  useEffect(() => {
    if (!enabled) return;

    const controller = createRoomRealtimeController({
      code,
      isHidden: () => document.hidden,
      isOnline: () => (typeof navigator === "undefined" ? true : navigator.onLine),
      isMutating: () => isMutatingRef.current,
      getSeq: () => requestSeqRef.current,
      getLatestVersion: () => latestSnapshotRef.current.version,
      onSnapshot: (snapshot) => callbacksRef.current.onSnapshot(snapshot),
      onTerminal: (outcome) => callbacksRef.current.onTerminal(outcome),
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
  }, [code, enabled, isMutatingRef, latestSnapshotRef, requestSeqRef]);

  return {
    ...state,
    pauseForMutation: () => controllerRef.current?.pauseForMutation(),
    resumeAfterMutation: () => controllerRef.current?.resumeAfterMutation(),
    stopSync: () => controllerRef.current?.stop(),
  };
}
