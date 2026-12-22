"use client";
import { useId, useState } from "react";
import { Plus } from "lucide-react";
export function Accordion({ items }: { items: readonly (readonly [string, string])[] }) {
  const [active, setActive] = useState<number | null>(null);
  const id = useId();
  return (
    <div className="accordion">
      {items.map(([q, a], i) => {
        const expanded = i === active;
        return (
          <div className="question" key={q}>
            <h3>
              <button
                type="button"
                onClick={() => setActive(expanded ? null : i)}
                aria-expanded={expanded}
                aria-controls={id + i}
              >
                {q}
                <Plus size={20} />
              </button>
            </h3>
            <div id={id + i} className="answer" aria-hidden={!expanded}>
              <div>
                <p>{a}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
