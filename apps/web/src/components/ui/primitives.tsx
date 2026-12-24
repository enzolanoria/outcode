import Image from "next/image";
import Link from "next/link";
import type { ComponentProps } from "react";
import { brandName } from "@/config/content";

export function Logo({ onClick }: Pick<ComponentProps<"a">, "onClick">) {
  return (
    <Link href="/#top" className="logo" aria-label={`${brandName} home`} onClick={onClick}>
      <Image src="/branding/outcode-logo.png" width={900} height={300} sizes="300px" alt="" />
    </Link>
  );
}

export function Container({ className = "", ...props }: ComponentProps<"div">) {
  return <div className={"wrap " + className} {...props} />;
}

export function Button({
  className = "",
  variant = "primary",
  loading = false,
  disabled,
  ...props
}: ComponentProps<"button"> & {
  variant?: "primary" | "secondary" | "quiet";
  loading?: boolean;
}) {
  return (
    <button
      type="button"
      className={"btn " + variant + " " + className}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-loading={loading ? "true" : undefined}
      {...props}
    />
  );
}

export function ButtonLink({
  className = "",
  variant = "primary",
  ...props
}: ComponentProps<"a"> & { variant?: "primary" | "secondary" | "quiet" }) {
  return <a className={"btn " + variant + " " + className} {...props} />;
}

export function IconButton({
  label,
  className = "",
  loading = false,
  disabled,
  ...props
}: ComponentProps<"button"> & { label: string; loading?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={"icon-btn " + className}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-loading={loading ? "true" : undefined}
      {...props}
    />
  );
}

export function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <span className="eyebrow">
      <span className="asterisk" aria-hidden="true" />
      {children}
    </span>
  );
}
