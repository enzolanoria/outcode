"use client";

import { useRef } from "react";
import { useServerInsertedHTML } from "next/navigation";

const restoreTheme = `try {
  if (localStorage.getItem("outcode-theme") === "light") {
    document.documentElement.dataset.theme = "light";
  }
} catch {}`;

export function ThemeInitializer() {
  const inserted = useRef(false);
  useServerInsertedHTML(() => {
    if (inserted.current) return null;
    inserted.current = true;
    // Run in the initial HTML, outside the client-rendered React tree.
    return <script id="restore-theme" dangerouslySetInnerHTML={{ __html: restoreTheme }} />;
  });

  return null;
}
