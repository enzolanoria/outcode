"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { RoomSnapshot } from "@/config/rooms";
import { createRoomPoller, type RoomTerminalOutcome } from "@/lib/rooms/poller";

export function useRoomPolling({
  code,
  enabled,
  isMutatingRef,
  requestSeqRef,
  onSnapshot,
  onTerminal,
  onSyncIssueChange,
}: {
  code: string;
  enabled: boolean;
  isMutatingRef: RefObject<boolean>;
  requestSeqRef: RefObject<number>;
  onSnapshot: (snapshot: RoomSnapshot) => void;
  onTerminal: (outcome: RoomTerminalOutcome) => void;
  onSyncIssueChange: (issue: string | null) => void;
}) {
  const callbacksRef = useRef({ onSnapshot, onTerminal, onSyncIssueChange });
  const pollerRef = useRef<ReturnType<typeof createRoomPoller> | null>(null);

  useEffect(() => {
    callbacksRef.current = { onSnapshot, onTerminal, onSyncIssueChange };
  });

  useEffect(() => {
    if (!enabled) return;

    const poller = createRoomPoller({
      url: `/api/rooms/${encodeURIComponent(code)}`,
      isHidden: () => document.hidden,
      isOnline: () => (typeof navigator === "undefined" ? true : navigator.onLine),
      isMutating: () => isMutatingRef.current,
      getSeq: () => requestSeqRef.current,
      onSnapshot: (snapshot) => callbacksRef.current.onSnapshot(snapshot),
      onTerminal: (outcome) => callbacksRef.current.onTerminal(outcome),
      onSyncIssueChange: (issue) => callbacksRef.current.onSyncIssueChange(issue),
    });

    pollerRef.current = poller;
    poller.start();

    const onVisibility = () => poller.handleVisibilityChange();
    const onOnline = () => poller.handleOnline();
    const onOffline = () => poller.handleOffline();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      poller.stop();
      if (pollerRef.current === poller) pollerRef.current = null;
    };
  }, [code, enabled, isMutatingRef, requestSeqRef]);

  return {
    pauseForMutation: () => pollerRef.current?.pauseForMutation(),
    resumeAfterMutation: () => pollerRef.current?.resumeAfterMutation(),
    stopPolling: () => pollerRef.current?.stop(),
  };
}
