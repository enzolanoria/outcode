"use client";
import { ArrowUpRight } from "lucide-react";
import { modes } from "@/config/content";
import { usePreview } from "./previews";
import { ModeArt } from "./artwork";

export function Modes() {
  const open = usePreview();
  return (
    <div className="mode-grid">
      {modes.map((mode, i) => (
        <button
          type="button"
          key={mode.id}
          className={"mode " + mode.id}
          onClick={() => open(mode)}
          aria-haspopup="dialog"
        >
          <span className="mode-index" aria-hidden="true">
            0{i + 1}
            <ArrowUpRight size={19} />
          </span>
          <span className="mode-art" aria-hidden="true">
            <ModeArt id={mode.id} />
          </span>
          <span className="mode-name">
            <mode.icon size={22} />
            {mode.name}
          </span>
          <span className="desc">{mode.description}</span>
          <span className="format">
            {mode.format}
            <span> / </span>
            {mode.style}
          </span>
        </button>
      ))}
    </div>
  );
}
