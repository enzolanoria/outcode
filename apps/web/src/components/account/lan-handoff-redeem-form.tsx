"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { suppressNextSingularityOnce } from "@/lib/branding/singularity";

export function LanHandoffRedeemForm() {
  const [code, setCode] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const trimmed = code.trim();
    if (!trimmed) {
      setError("Enter the 10-character LAN code from Outcode Online Practice.");
      return;
    }

    setPending(true);
    try {
      const response = await fetch("/api/auth/lan-handoff/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: trimmed }),
      });
      const data = (await response.json().catch(() => null)) as {
        status?: string;
        error?: string;
      } | null;

      if (!response.ok || data?.status !== "ok") {
        setError(
          data?.error ??
            "Code is invalid, expired, or already used. Generate a new code on Outcode Online Practice.",
        );
        return;
      }

      suppressNextSingularityOnce();
      window.location.assign("/rooms");
    } catch {
      setError("Unable to reach the LAN host. Check your Wi-Fi connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="account-form" method="post" onSubmit={handleSubmit}>
      <div className="form-field">
        <label htmlFor="lan-code">One-time LAN code</label>
        <input
          id="lan-code"
          name="code"
          type="text"
          inputMode="text"
          autoComplete="one-time-code"
          spellCheck={false}
          placeholder="XXXXX-XXXXX"
          maxLength={24}
          value={code}
          onChange={(event) => setCode(event.target.value.toUpperCase())}
          required
          style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.08em" }}
        />
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" loading={pending}>
        {pending ? "Verifying code…" : "Sign in to LAN match"}
        {!pending && <ArrowRight />}
      </Button>
      <p className="form-hint">
        Passwords are never entered on the LAN host. Open Outcode Online Practice on your device,
        visit <strong>/lan-connect</strong>, and enter the 60-second code here.
      </p>
    </form>
  );
}
