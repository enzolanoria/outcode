import { PlayerAvatar } from "./player-avatar";
import { MousePointer2, EyeOff, Check } from "lucide-react";
import type { Mode } from "@/config/content";

export function ModeArt({ id }: { id: Mode["id"] }) {
  switch (id) {
    case "rush":
      return (
        <span className="race">
          {[false, true].map((rival) => (
            <span key={String(rival)}>
              <PlayerAvatar rival={rival} />
              <i>
                <b />
              </i>
            </span>
          ))}
        </span>
      );
    case "hunt":
      return (
        <code className="hunt-art">
          <span>
            for (int i = 0; i <mark>&lt;=</mark> n; i++)
          </span>
          <span> sum += arr[i];</span>
        </code>
      );
    case "relay":
      return (
        <span className="relay-art">
          <code>return a + b;</code>
          <span>
            <MousePointer2 />
            bytepilot
          </span>
          <span>
            <MousePointer2 />
            nullpointer
          </span>
        </span>
      );
    case "blind":
      return (
        <span className="blind-art">
          <code>
            int main() &#123;
            <br /> solve();
            <br /> return 0;
            <br />
            &#125;
          </code>
          <EyeOff />
        </span>
      );
    case "oracle":
      return (
        <code className="oracle-art">
          <span>cout &lt;&lt; 7 / 2;</span>
          <span>
            &gt; <b>3</b>
            <i />
          </span>
        </code>
      );
    case "pixel":
      return (
        <span className="pixel-art">
          <i />
          <i />
          <Check />
        </span>
      );
  }
}

export function Cherries() {
  return (
    <svg className="cherries" viewBox="0 0 48 40" shapeRendering="crispEdges" aria-hidden="true">
      <path
        fill="var(--leaf)"
        d="M27 6h3v6h2v5h2v6h-3v-5h-2v-6h-2v3h-3v3h-3v2h-3v4h-3v-5h2v-2h3v-2h3v-3h2V9H14V7h-3V5H9V1h11v2h4v2h3z"
      />
      <path fill="var(--sprite-cream)" d="M14 3h5v2h-5zM30 4h2v3h-2z" />
      {[9, 26].map((x, i) => (
        <g key={x} transform={`translate(${x} ${i ? 19 : 22})`}>
          <path fill="var(--bot-shadow)" d="M4 0h8v2h2v2h2v8h-2v2h-2v2H4v-2H2v-2H0V4h2V2h2Z" />
          <path fill="var(--bot)" d="M4 0h8v2h2v8h-2v2H9v2H4v-2H2v-2H0V4h2V2h2Z" />
          <path fill="var(--sprite-glint)" d="M4 3h4v2H5v3H3V5h1Z" />
          <path fill="var(--sprite-ink)" d="M7 0h3v2H7Z" />
        </g>
      ))}
      <path
        fill="var(--color-ink)"
        d="M3 12h2v3h3v2H5v3H3v-3H0v-2h3zM41 6h2v3h3v2h-3v3h-2v-3h-3V9h3z"
      />
    </svg>
  );
}

export function Skyline() {
  return (
    <div className="skyline" aria-hidden="true">
      <div className="sun" />
      <svg
        className="sky"
        viewBox="0 0 440 300"
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
      >
        <defs>
          <path
            id="cloud"
            d="M0 16h9v-3h6v-3h11V6h5V2h6V0h17v3h7v4h6v4h15v3h10v2zm15 4h28v2H15zm44 1h14v1H59z"
          />
          <path id="spark" d="M-1-5h2v3h1v1h3v2H2v1H1v3h-2V2h-1V1h-3v-2h3v-1h1z" />
        </defs>
        <g fill="var(--sky-cloud)">
          <use href="#cloud" x="372" y="54" />
          <use href="#cloud" transform="translate(64 25) scale(.63)" />
          <use href="#cloud" transform="translate(400 144) scale(.85)" />
          <use href="#cloud" transform="translate(-26 190) scale(.43)" />
        </g>
        <g fill="var(--color-accent)">
          <use href="#spark" x="152" y="18" />
          <use href="#spark" x="47" y="76" />
          <use href="#spark" x="423" y="109" />
          <use href="#spark" x="-9" y="222" />
          <path d="M21 36h2v2h-2zM198 32h2v2h-2zM235 12h1v1h-1zM291 21h2v2h-2zM407 18h2v2h-2zM431 84h1v1h-1z" />
        </g>
      </svg>
      <svg
        className="city"
        viewBox="0 0 500 134"
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
      >
        <defs>
          <pattern id="windows" width="11" height="15" patternUnits="userSpaceOnUse">
            <path fill="var(--window-light)" d="M0 1h2v2H0zm5 0h2v2H5zm0 5h2v2H5zm-5 5h2v2H0z" />
          </pattern>
          <g id="tower">
            <path
              d="M0 93h4l9-34h-1v-6h3l3-21h-1v-5h2V15h1V0h2v15h1v12h2v5h-1l3 21h3v6h-1l9 34h4v5H0zm18-40h6l-3-18zm3 14-5-6-3 13zm-5-8 5 6 5-6zm7 8 6 7-3-13zm-2 2-8 9h16zm-13 24h3q10-21 20 0h3l-4-12H12Z"
              fillRule="evenodd"
            />
            <path fill="var(--color-accent)" d="M20 0h2v3h-2zm-3 28h8v1h-8zm-5 26h18v2H12z" />
          </g>
        </defs>
        <g fill="var(--sky-back)">
          <path d="M0 134v-12h52v-7h15v-12h23V88h8v-7h12v20h19V63h18v15h32V51h22v17h19v12h10V62h28v16h23V45h20v31h33v-9h24V38h10v-8h15v37h18V48h15v5h17V39h15V24h7v-6h1v6h9v34h45v76Z" />
          <use href="#tower" x="91" y="9" />
        </g>
        <path
          fill="var(--sky-front)"
          d="M0 134v-6h35v-3h32v-4h12V99h6v-3h12v18h10V95h18v12h12V87h10V75h3v12h9v14h10V79h16v24h6V68h12v-4h1v4h7v18h30V73h10V58h1v15h10v23h23V65h7v-4h10v4h8V50h24v38h21V67h9v-4h11v4h5V46h15v30h15V59h30v17h15V43h8v-9h17v-7h1v7h6v28h13v72Z"
        />
        <path
          fill="url(#windows)"
          d="M82 101h11v14H82zm30-4h11v10h-11zm29-7h15v25h-15zm32-6h9v16h-9zm23-12h10v35h-10zm21 18h20v10h-20zm33-12h9v32h-9zm40-7h12v17h-12zm24-12h16v35h-16zm47 13h16v33h-16zm23-20h8v25h-8zm32 13h19v25h-19zm45-17h17v32h-17zm9-10h14v3h-14z"
        />
        <path
          fill="var(--sky-near)"
          d="M0 134h500V87h-7V71h-10v-3h-6v3h-6v20h-25V70h-2v21h-13v16h-26V90h-10v-8h-1v8h-11v20h-34V96h-17v-3h-7v3h-5v12h-47V99h-7V86h-2v13h-11v20h-29v-9h-14v7h-44v-9h-16v13h-27v-6h-12v11H73v5H0z"
        />
        <path
          fill="var(--window-light)"
          d="M477 76h11v2h-11zm0 5h11v2h-11zm-38 16h4v2h-4zm9 0h8v2h-8zm-60 2h2v3h-2zm6 0h2v3h-2zm6 0h2v3h-2zm-135 5h2v2h-2zm-8 0h2v2h-2zm-101 10h4v2h-4z"
        />
      </svg>
    </div>
  );
}
