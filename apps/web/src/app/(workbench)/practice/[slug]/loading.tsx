export default function PracticeProblemLoading() {
  return (
    <main
      id="main"
      className="practice-workbench-page"
      aria-busy="true"
      aria-label="Loading practice workbench"
      style={{
        minHeight: "100dvh",
        display: "grid",
        gridTemplateRows: "3.25rem 1fr",
        background: "var(--bg)",
        color: "var(--text-muted)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 1.25rem",
          borderBottom: "1px solid var(--border)",
          background: "var(--surface)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <span
            style={{
              width: "5.5rem",
              height: "1rem",
              borderRadius: "999px",
              background: "var(--border)",
              opacity: 0.7,
            }}
          />
          <span
            style={{
              width: "12rem",
              height: "1.1rem",
              borderRadius: "6px",
              background: "var(--border)",
              opacity: 0.55,
            }}
          />
        </div>
        <span style={{ fontSize: "0.85rem" }} role="status">
          Loading problem…
        </span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.35fr)",
          gap: "1px",
          background: "var(--border)",
        }}
      >
        <section
          aria-hidden="true"
          style={{
            padding: "1.5rem",
            background: "var(--bg)",
            display: "grid",
            alignContent: "start",
            gap: "0.9rem",
          }}
        >
          <div
            style={{
              width: "65%",
              height: "1.5rem",
              borderRadius: "6px",
              background: "var(--surface)",
            }}
          />
          <div
            style={{
              width: "92%",
              height: "0.9rem",
              borderRadius: "6px",
              background: "var(--surface)",
            }}
          />
          <div
            style={{
              width: "84%",
              height: "0.9rem",
              borderRadius: "6px",
              background: "var(--surface)",
            }}
          />
          <div
            style={{
              width: "76%",
              height: "0.9rem",
              borderRadius: "6px",
              background: "var(--surface)",
            }}
          />
        </section>

        <section
          aria-hidden="true"
          style={{
            padding: "1.25rem",
            background: "var(--surface)",
            display: "grid",
            gridTemplateRows: "1fr 11rem",
            gap: "1rem",
          }}
        >
          <div
            style={{
              borderRadius: "10px",
              border: "1px solid var(--border)",
              background: "var(--bg)",
            }}
          />
          <div
            style={{
              borderRadius: "10px",
              border: "1px solid var(--border)",
              background: "var(--bg)",
            }}
          />
        </section>
      </div>
    </main>
  );
}
