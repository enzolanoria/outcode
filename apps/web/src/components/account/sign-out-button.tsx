"use client";

import { useState } from "react";
import { Button } from "@/components/ui/primitives";
import { authClient } from "@/lib/auth-client";

export function SignOutButton({ className }: { className?: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  function requestSignOut() {
    const request = new CustomEvent("outcode:before-sign-out", {
      cancelable: true,
      detail: { proceed: signOut },
    });
    if (window.dispatchEvent(request)) void signOut();
  }

  async function signOut() {
    setPending(true);
    setError(false);
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error();
      window.dispatchEvent(new Event("outcode:signed-out"));
      window.location.assign("/");
    } catch {
      setError(true);
      setPending(false);
    }
  }

  return (
    <div className={`sign-out ${className ?? ""}`}>
      <Button variant="quiet" disabled={pending} onClick={requestSignOut}>
        {pending ? "Signing out…" : "Sign Out"}
      </Button>
      {error && (
        <span role="alert" className="form-error">
          Couldn’t sign out. Try again.
        </span>
      )}
    </div>
  );
}
