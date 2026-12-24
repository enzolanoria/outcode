"use client";

import type { PresenceStatus } from "@outcode/realtime-contracts";
import { HelpCircle, Radio, RefreshCw, Wifi, WifiOff } from "lucide-react";
import type { RealtimeConnectionState } from "@/lib/rooms/realtime-client";

const CONNECTION_META: Record<RealtimeConnectionState, { label: string; description: string }> = {
  live: {
    label: "Live sync",
    description: "Connected to realtime room updates.",
  },
  connecting: {
    label: "Connecting...",
    description: "Connecting to realtime room updates.",
  },
  reconnecting: {
    label: "Reconnecting · HTTP sync",
    description: "Realtime connection interrupted. Using automatic HTTP sync while reconnecting.",
  },
  fallback: {
    label: "HTTP sync",
    description: "Realtime server unavailable. Syncing automatically over HTTP.",
  },
  offline: {
    label: "Offline",
    description: "You appear offline. Room sync will resume when reconnected.",
  },
};

const PRESENCE_LABELS: Record<PresenceStatus, string> = {
  online: "Online",
  reconnecting: "Reconnecting",
  offline: "Offline",
  unknown: "Presence unknown",
};

export function RoomConnectionBadge({ state }: { state: RealtimeConnectionState }) {
  const meta = CONNECTION_META[state];
  return (
    <span
      className="room-connection-pill"
      data-connection={state}
      role="status"
      title={meta.description}
      aria-label={`Sync status: ${meta.label}`}
    >
      {state === "live" ? (
        <Wifi size={14} aria-hidden="true" />
      ) : state === "offline" ? (
        <WifiOff size={14} aria-hidden="true" />
      ) : state === "reconnecting" ? (
        <RefreshCw size={14} aria-hidden="true" />
      ) : (
        <Radio size={14} aria-hidden="true" />
      )}
      {meta.label}
    </span>
  );
}

export function RoomPresenceBadge({ status }: { status: PresenceStatus }) {
  return (
    <span
      className="room-presence-badge"
      data-presence={status}
      aria-label={`Connection presence: ${PRESENCE_LABELS[status]}`}
    >
      {status === "unknown" ? (
        <HelpCircle size={12} aria-hidden="true" />
      ) : (
        <span className="room-presence-dot" aria-hidden="true" />
      )}
      {PRESENCE_LABELS[status]}
    </span>
  );
}
