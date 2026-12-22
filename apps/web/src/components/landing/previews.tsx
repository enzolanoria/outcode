"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { ArrowRight, Check, Construction, LogIn, Plus } from "lucide-react";
import { modes, type Mode } from "@/config/content";
import { Button } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";

type Preview = "Sign In" | "Play Now" | "Create a Room" | "Join a Room" | Mode;
const PreviewContext = createContext<((value: Preview) => void) | null>(null);

export function usePreview() {
  const open = useContext(PreviewContext);
  if (!open) throw new Error("Preview actions require PreviewProvider.");
  return open;
}

export function RoomActions() {
  const open = usePreview();
  return (
    <div className="room-actions">
      <Button onClick={() => open("Create a Room")}>
        <Plus />
        Create a Room
      </Button>
      <Button variant="secondary" onClick={() => open("Join a Room")}>
        <LogIn />
        Join a Room
      </Button>
    </div>
  );
}

function RoomSetup() {
  const [mode, setMode] = useState<Mode>(modes[0]);
  return (
    <>
      <p>Preview a room setup. Select a mode to see its format.</p>
      <div className="picker" role="group" aria-label="Game mode">
        {modes.map((m) => (
          <button key={m.id} aria-pressed={m === mode} onClick={() => setMode(m)}>
            <m.icon size={17} />
            {m.name}
            {m === mode && <Check className="ml-auto" size={16} />}
          </button>
        ))}
      </div>
      <div className="selection" aria-live="polite">
        <strong>
          {mode.format} · {mode.style}
        </strong>
        <p>{mode.description}</p>
      </div>
      <p className="notice">
        <Construction />
        Room creation is still in development.
      </p>
    </>
  );
}

function JoinPreview() {
  const [code, setCode] = useState("");
  return (
    <>
      <p>Try entering a six-character invitation code. This preview only formats your input.</p>
      <label htmlFor="room-code">Room code</label>
      <input
        id="room-code"
        aria-describedby="code-info"
        placeholder="ABC-123"
        autoComplete="off"
        spellCheck="false"
        value={code}
        onChange={(e) => {
          const clean = e.target.value
            .replace(/[^a-z0-9]/gi, "")
            .toUpperCase()
            .slice(0, 6);
          setCode(clean.replace(/^(.{3})(.+)$/, "$1-$2"));
        }}
      />
      <p id="code-info" className="notice">
        <Construction />
        Joining rooms is unavailable. Codes aren’t sent or checked.
      </p>
    </>
  );
}

function PreviewContent({ value }: { value: Preview }) {
  const open = usePreview();
  switch (value) {
    case "Sign In":
      return (
        <>
          <p>
            Accounts and sign-in are planned for a future release. You can explore the match preview
            and game modes without an account.
          </p>
          <Button onClick={() => open("Play Now")}>
            Explore room previews
            <ArrowRight />
          </Button>
        </>
      );
    case "Play Now":
      return (
        <>
          <p>Multiplayer is in development. Explore either room preview to see how it will work.</p>
          <RoomActions />
        </>
      );
    case "Create a Room":
      return <RoomSetup />;
    case "Join a Room":
      return <JoinPreview />;
    default:
      return (
        <>
          <p>{value.description}</p>
          <h3>Planned rules</h3>
          <ol>
            {value.rules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ol>
          <p className="notice">
            <Construction />
            Gameplay is still in development.
          </p>
        </>
      );
  }
}

export function PreviewProvider({ children }: { children: ReactNode }) {
  const [value, setValue] = useState<Preview | null>(null);
  return (
    <PreviewContext.Provider value={setValue}>
      {children}
      {value && (
        <Dialog
          title={typeof value === "string" ? value : value.name}
          onDismiss={() => setValue(null)}
        >
          <PreviewContent value={value} />
        </Dialog>
      )}
    </PreviewContext.Provider>
  );
}
