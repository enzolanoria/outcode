"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button, IconButton } from "./primitives";

export function Dialog({
  title,
  children,
  onDismiss,
  introduction,
  descriptionId,
  confirmation,
}: {
  title: string;
  children: ReactNode;
  onDismiss: () => void;
  introduction?: ReactNode;
  descriptionId?: string;
  confirmation?: { continueLabel: string; leaveLabel: string; onLeave: () => void };
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const continueButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const trigger = document.activeElement;
    el.showModal();
    return () => {
      el.close();
      if (trigger instanceof HTMLElement) trigger.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    (continueButton.current ?? heading.current)?.focus({ preventScroll: true });
    ref.current?.scrollTo(0, 0);
  }, [title]);
  function close(action = onDismiss) {
    const el = ref.current;
    if (!el || el.classList.contains("closing")) return;
    el.classList.add("closing");
    Promise.allSettled(el.getAnimations().map((a) => a.finished)).then(action);
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      aria-describedby={descriptionId}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Tab") return;
        const controls = e.currentTarget.querySelectorAll<HTMLElement>("button,input,select");
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (!first || !last) return;
        if (e.shiftKey && (e.target === first || e.target === heading.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && e.target === last) {
          e.preventDefault();
          first.focus();
        }
      }}
    >
      <div className="dialog-body">
        {introduction}
        <div className="flex items-center justify-between gap-2">
          <h2 id="dialog-title" ref={heading} tabIndex={-1}>
            {title}
          </h2>
          <IconButton label="Close dialog" onClick={() => close()}>
            <X size={20} />
          </IconButton>
        </div>
        {children}
        {confirmation && (
          <div className="confirmation-actions">
            <Button ref={continueButton} onClick={() => close()}>
              {confirmation.continueLabel}
            </Button>
            <Button variant="secondary" onClick={() => close(confirmation.onLeave)}>
              {confirmation.leaveLabel}
            </Button>
          </div>
        )}
      </div>
    </dialog>
  );
}
