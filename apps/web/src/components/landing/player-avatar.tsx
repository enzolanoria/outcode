export function PlayerAvatar({ rival = false }: { rival?: boolean }) {
  return (
    <svg
      className={rival ? "avatar fox" : "avatar"}
      viewBox="0 0 16 16"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {rival ? (
        <g>
          <path
            fill="var(--fox)"
            d="M1 1h2v1h2v2h6V2h2V1h2v9h1v2h-2v1h-2v1h-2v1H6v-1H4v-1H2v-1H0v-2h1Z"
          />
          <path
            fill="var(--fox-shadow)"
            d="M1 1h2v1H2v4h3v1H2v3H1zm14 0h-2v1h1v4h-3v1h3v3h1zM6 7h4v3H6z"
          />
          <path fill="var(--sprite-ink)" d="M2 3h1v1h1v2H2zm12 0h-1v1h-1v2h2z" />
          <path
            fill="var(--sprite-cream)"
            d="M0 10h3V9h2v2h2v1h2v-1h2V9h2v1h3v2h-2v1h-2v1h-2v1H6v-1H4v-1H2v-1H0z"
          />
          <path
            fill="var(--sprite-ink)"
            d="M3 8h2v1h1v2H4v-1H3zm10 0h-2v1h-1v2h2v-1h1zM6 11h4v1H9v1H7v-1H6Z"
          />
          <path fill="var(--sprite-glint)" d="M4 9h1v1H4zm7 0h1v1h-1z" />
        </g>
      ) : (
        <g>
          <path
            fill="var(--bot-shadow)"
            d="M3 3h10v1h1v2h1v2h1v4h-2v2h-2v1H4v-1H2v-2H0V8h1V6h1V4h1z"
          />
          <path
            fill="var(--bot-light)"
            d="M4 2h3V1h2v1h3v1h2v2h-2V4H4v1H2V3h2zM0 8h1v3H0zm15 0h1v3h-1z"
          />
          <path fill="var(--bot)" d="M3 4h10v2h1v6H2V6h1zM4 13h8v1H4z" />
          <path fill="var(--sprite-ink)" d="M4 6h8v1h1v4h-1v1H4v-1H3V7h1Z" />
          <path fill="var(--sprite-glint)" d="M5 8h2v2H5zm4 0h2v2H9z" />
          <path fill="var(--bot-light)" d="M5 10h2v1H5zm4 0h2v1H9z" />
        </g>
      )}
    </svg>
  );
}
