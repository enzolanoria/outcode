"use client";

import { useEffect, useState } from "react";
import { Check, Copy, KeyRound, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { copyTextWithFallback } from "@/lib/clipboard";

type HandoffState = {
  code: string;
  expiresAtMs: number;
};

export function LanHandoffCreatePanel() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [handoff, setHandoff] = useState<HandoffState | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const [copied, setCopied] = useState(false);
  const [copyFallbackHint, setCopyFallbackHint] = useState("");

  useEffect(() => {
    if (!handoff) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => clearInterval(timer);
  }, [handoff]);

  const secondsLeft = handoff ? Math.max(0, Math.ceil((handoff.expiresAtMs - nowMs) / 1000)) : 0;

  async function handleGenerate() {
    setError("");
    setCopied(false);
    setCopyFallbackHint("");
    setPending(true);
    try {
      const response = await fetch("/api/auth/lan-handoff/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = (await response.json().catch(() => null)) as {
        status?: string;
        code?: string;
        expiresAt?: string;
        error?: string;
      } | null;

      if (!response.ok || data?.status !== "ok" || !data.code || !data.expiresAt) {
        setError(data?.error ?? "Unable to generate a LAN code right now. Please try again.");
        return;
      }

      setNowMs(Date.now());
      setHandoff({
        code: data.code,
        expiresAtMs: Date.parse(data.expiresAt),
      });
    } catch {
      setError("Network error while generating LAN code. Please try again.");
    } finally {
      setPending(false);
    }
  }

  async function handleCopy() {
    if (!handoff) return;
    setCopyFallbackHint("");
    const ok = await copyTextWithFallback(handoff.code);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } else {
      setCopyFallbackHint(`Copy unavailable. Type ${handoff.code} into the LAN host sign-in page.`);
    }
  }

  const expired = handoff !== null && secondsLeft <= 0;

  return (
    <div className="account-form">
      {handoff ? (
        <div className="dashboard-panel" role="status" aria-live="polite">
          <p className="form-hint">
            {expired
              ? "This one-time code has expired. Generate a fresh code below."
              : `One-time LAN code · expires in ${secondsLeft}s`}
          </p>
          <p
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "1.75rem",
              letterSpacing: "0.12em",
              fontWeight: 700,
              margin: "0.75rem 0",
            }}
          >
            {handoff.code}
          </p>
          <div className="room-action-row">
            <Button type="button" variant="secondary" onClick={handleCopy} disabled={expired}>
              {copied ? (
                <Check size={16} aria-hidden="true" />
              ) : (
                <Copy size={16} aria-hidden="true" />
              )}
              {copied ? "Copied" : "Copy code"}
            </Button>
            <Button type="button" onClick={handleGenerate} loading={pending}>
              <RefreshCw size={16} aria-hidden="true" />
              {pending ? "Generating…" : "New code"}
            </Button>
          </div>
          {copyFallbackHint && (
            <p className="form-hint" role="status">
              {copyFallbackHint}
            </p>
          )}
        </div>
      ) : (
        <Button type="button" onClick={handleGenerate} loading={pending}>
          <KeyRound size={16} aria-hidden="true" />
          {pending ? "Generating…" : "Generate one-time LAN code"}
        </Button>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <p className="form-hint">
        Codes expire after 60 seconds and can only be used once. Enter this code on the local LAN
        host&apos;s HTTPS sign-in page without typing your account password on the LAN server.
      </p>
    </div>
  );
}
