"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowRight, CircleAlert, Eye, EyeOff } from "lucide-react";
import { Button, ButtonLink, IconButton } from "@/components/ui/primitives";
import { authClient } from "@/lib/auth-client";
import { suppressNextSingularityOnce } from "@/lib/branding/singularity";
import { assessPassword, credentialsSchema, registrationPasswordError } from "@/config/password";

function PasswordField({
  id,
  label,
  value,
  onChange,
  register,
  describedBy,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  register: boolean;
  describedBy?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-input">
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          autoComplete={register ? "new-password" : "current-password"}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          required
          aria-describedby={describedBy}
        />
        <IconButton
          label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <EyeOff size={20} /> : <Eye size={20} />}
        </IconButton>
      </div>
    </div>
  );
}

export function AuthForm({ register = false }: { register?: boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const emailInput = useRef<HTMLInputElement>(null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const assessment = useMemo(
    () => (register ? assessPassword(password, email) : null),
    [register, password, email],
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setEmailError("");
    const form = new FormData(event.currentTarget);
    const validation = credentialsSchema.safeParse({
      email: form.get("email"),
      password: form.get("password"),
    });
    if (!validation.success) {
      setError(validation.error.issues[0].message);
      return;
    }
    if (register) {
      const problem = registrationPasswordError(
        validation.data.password,
        validation.data.email,
        form.get("confirmPassword"),
      );
      if (problem) {
        setError(problem);
        return;
      }
    }
    setPending(true);
    try {
      const result = register
        ? await authClient.signUp.email({
            ...validation.data,
            name: "Player",
            fetchOptions: { body: { confirmPassword: form.get("confirmPassword") } },
          })
        : await authClient.signIn.email(validation.data);
      if (result.error) {
        const { status, code, message } = result.error;
        if (register && code === "EMAIL_ALREADY_REGISTERED") {
          setEmailError(
            "Email already registered. Use a different email address or sign in to your existing account.",
          );
          setPassword("");
          setConfirmation("");
          emailInput.current?.focus();
          return;
        }
        setError(
          status === 429
            ? "Too many attempts. Wait a minute and try again."
            : register &&
                ["PASSWORD_POLICY", "PASSWORD_COMPROMISED", "PASSWORD_CHECK_UNAVAILABLE"].includes(
                  code ?? "",
                )
              ? (message ?? "Choose another password.")
              : status >= 500
                ? "Authentication is unavailable. Try again later."
                : register
                  ? "Couldn’t process registration. Please try again."
                  : "Couldn’t sign in. Check your email and password.",
        );
        return;
      }
      if (register) {
        setPassword("");
        setConfirmation("");
        setComplete(true);
      } else {
        suppressNextSingularityOnce();
        window.location.assign("/dashboard");
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (complete)
    return (
      <div className="account-form">
        <p role="status">
          Registration request received. Sign in with your email and password to continue.
        </p>
        <ButtonLink href="/login">
          Continue to sign in <ArrowRight />
        </ButtonLink>
      </div>
    );

  return (
    <form className="account-form" method="post" onSubmit={submit}>
      <div className="form-field">
        <label htmlFor="email">Email</label>
        <input
          ref={emailInput}
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          value={email}
          readOnly={register && pending}
          aria-invalid={Boolean(emailError)}
          aria-describedby={emailError ? "registration-email-error" : undefined}
          onChange={(event) => {
            setEmail(event.target.value);
            setEmailError("");
          }}
        />
        {emailError && (
          <p id="registration-email-error" className="form-error email-error" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            <span>{emailError}</span>
          </p>
        )}
      </div>
      <PasswordField
        id="password"
        label="Password"
        value={password}
        onChange={setPassword}
        register={register}
        describedBy={register ? "password-requirements" : undefined}
      />
      {register && assessment && (
        <>
          <div className="password-guidance" id="password-requirements">
            <p className="strength-label" aria-live="polite">
              Password strength <strong>{password ? assessment.strength : "—"}</strong>
            </p>
            <div className="strength-meter" data-score={assessment.score} aria-hidden="true">
              {[1, 2, 3, 4].map((level) => (
                <span
                  key={level}
                  data-filled={Boolean(password) && level <= Math.max(1, assessment.score)}
                />
              ))}
            </div>
            <ul className="password-checklist">
              <li data-passed={assessment.length}>
                {assessment.length ? "✓" : "○"} 15–128 characters
              </li>
              <li data-passed={Boolean(password) && assessment.accountSafe}>
                {password && assessment.accountSafe ? "✓" : "○"} Avoid your email or account details
              </li>
              <li data-passed={!assessment.predictable}>
                {!assessment.predictable ? "✓" : "○"} Avoid predictable passwords
              </li>
              <li data-passed={Boolean(password) && password === confirmation}>
                {password && password === confirmation ? "✓" : "○"} Passwords match
              </li>
            </ul>
            <p className="form-hint">
              We’ll check if your password has been exposed in a data breach.
            </p>
          </div>
          <PasswordField
            id="confirmPassword"
            label="Confirm password"
            value={confirmation}
            onChange={setConfirmation}
            register
          />
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" loading={pending}>
        {pending
          ? register
            ? "Checking password…"
            : "Signing in…"
          : register
            ? "Create account"
            : "Sign in"}
        {!pending && <ArrowRight />}
      </Button>
    </form>
  );
}
