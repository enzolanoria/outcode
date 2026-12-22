"use client";
import { useEffect, useRef, useState } from "react";
import { Menu, Moon, Play, Sun, X } from "lucide-react";
import { navigation } from "@/config/content";
import { Button, Container, IconButton, Logo } from "@/components/ui/primitives";
import { usePreview } from "@/components/landing/previews";

function ThemeToggle() {
  function toggleTheme() {
    const root = document.documentElement;
    const theme = root.dataset.theme === "light" ? "dark" : "light";
    root.dataset.theme = theme;
    try {
      localStorage.setItem("outcode-theme", theme);
    } catch {
      // Keep the tab usable when browser storage is blocked.
    }
  }
  return (
    <button className="icon-btn theme-toggle" type="button" onClick={toggleTheme}>
      <span className="to-light">
        <Sun size={20} />
        <span className="sr-only">Switch to light mode</span>
      </span>
      <span className="to-dark">
        <Moon size={20} />
        <span className="sr-only">Switch to dark mode</span>
      </span>
    </button>
  );
}

export function Navbar() {
  const open = usePreview();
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
          {navigation.map((n) => (
            <a key={n.href} href={n.href}>
              {n.label}
            </a>
          ))}
        </nav>
        <div className="nav-actions">
          <ThemeToggle />
          <Button variant="quiet" className="sign-in" onClick={() => open("Sign In")}>
            Sign In
          </Button>
          <Button
            className="play"
            onClick={() => {
              setExpanded(false);
              open("Play Now");
            }}
          >
            <Play fill="currentColor" />
            Play Now
          </Button>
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
          {navigation.map((n) => (
            <a key={n.href} href={n.href} onClick={() => setExpanded(false)}>
              {n.label}
            </a>
          ))}
          <Button
            variant="quiet"
            onClick={() => {
              collapse();
              open("Sign In");
            }}
          >
            Sign In
          </Button>
        </nav>
      </Container>
    </header>
  );
}
