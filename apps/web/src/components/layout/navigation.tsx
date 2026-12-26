"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Menu, Moon, Sun, X } from "lucide-react";
import { navigation } from "@/config/content";
import { ButtonLink, Container, IconButton, Logo } from "@/components/ui/primitives";
import { SignOutButton } from "@/components/account/sign-out-button";
import { toggleChromaticTheme } from "@/lib/theme/chromatic-shift";

function ThemeToggle() {
  return (
    <button className="icon-btn theme-toggle" type="button" onClick={toggleChromaticTheme}>
      <span className="theme-icon-stage" aria-hidden="true">
        <span className="theme-icon-sun">
          <Sun size={20} />
        </span>
        <span className="theme-icon-moon">
          <Moon size={20} />
        </span>
      </span>
      <span className="sr-only theme-label-light">Switch to light mode</span>
      <span className="sr-only theme-label-dark">Switch to dark mode</span>
    </button>
  );
}

export function Navbar({
  signedIn,
  accountArea = false,
  isOwner = false,
}: {
  signedIn: boolean;
  accountArea?: boolean;
  isOwner?: boolean;
}) {
  const baseLinks =
    accountArea && signedIn
      ? [
          { href: "#top", label: "Home" },
          { href: "practice", label: "Practice" },
          { href: "rooms", label: "Rooms" },
          { href: "dashboard#game-modes", label: "Game Modes" },
          { href: "profile", label: "Profile" },
        ]
      : [...navigation];
  const links =
    signedIn && isOwner
      ? [...baseLinks, { href: "admin/analytics", label: "Analytics" }]
      : baseLinks;
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);
  useEffect(() => {
    const update = () => header.current?.classList.toggle("scrolled", window.scrollY > 8);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  useEffect(() => {
    if (!expanded) return;
    const close = () => setExpanded(false);
    const outside = (e: Event) => {
      if (document.querySelector("dialog[open]")) return;
      if (e.target instanceof Node && !header.current?.contains(e.target)) close();
    };
    const media = window.matchMedia("(min-width: 801px)");
    media.addEventListener("change", close);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      media.removeEventListener("change", close);
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [expanded]);
  function collapse() {
    setExpanded(false);
    toggle.current?.focus();
  }
  return (
    <header
      ref={header}
      onKeyDown={(e) => {
        if (expanded && e.key === "Escape") collapse();
      }}
    >
      <Container className="navbar">
        <Logo onClick={() => setExpanded(false)} />
        <nav aria-label="Main" className="desktop-links">
          {links.map((n) => {
            const href = `/${n.href}`;
            const isSamePageLandingHash = !accountArea && n.href.startsWith("#");
            return isSamePageLandingHash ? (
              <a key={n.href} href={href}>
                {n.label}
              </a>
            ) : (
              <Link key={n.href} href={href}>
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="nav-actions">
          <ThemeToggle />
          {signedIn ? (
            <SignOutButton className="sign-in" />
          ) : (
            <ButtonLink variant="quiet" className="sign-in" href="/login">
              Sign In
            </ButtonLink>
          )}
          <ButtonLink className="account-link" href={signedIn ? "/dashboard" : "/register"}>
            {signedIn ? "Dashboard" : "Create Account"}
          </ButtonLink>
          <IconButton
            ref={toggle}
            className="menu-toggle"
            label={expanded ? "Close menu" : "Open menu"}
            aria-expanded={expanded}
            aria-controls="mobile-nav"
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded ? <X /> : <Menu />}
          </IconButton>
        </div>
        <nav id="mobile-nav" aria-label="Mobile" hidden={!expanded}>
          {links.map((n) => {
            const href = `/${n.href}`;
            const isSamePageLandingHash = !accountArea && n.href.startsWith("#");
            return isSamePageLandingHash ? (
              <a key={n.href} href={href} onClick={() => setExpanded(false)}>
                {n.label}
              </a>
            ) : (
              <Link key={n.href} href={href} onClick={() => setExpanded(false)}>
                {n.label}
              </Link>
            );
          })}
          {signedIn ? (
            <SignOutButton />
          ) : (
            <Link href="/login" onClick={() => setExpanded(false)}>
              Sign In
            </Link>
          )}
        </nav>
      </Container>
    </header>
  );
}
