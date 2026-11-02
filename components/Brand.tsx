// Lantern logo mark and the Lumi mascot, as drawn in the design system.

export function LanternMark({ size = 24 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} role="img" aria-label="Lantern">
      <circle cx="12" cy="13.5" r="7" style={{ fill: "var(--accent)", opacity: 0.22 }} />
      <path
        d="M9 5.5 Q12 1 15 5.5"
        style={{ fill: "none", stroke: "var(--ink)", strokeWidth: 1.8, strokeLinecap: "round" }}
      />
      <rect
        x="5"
        y="5.5"
        width="14"
        height="16"
        rx="4.5"
        style={{ fill: "none", stroke: "var(--ink)", strokeWidth: 1.8 }}
      />
      <circle cx="12" cy="13.5" r="3.4" style={{ fill: "var(--accent)" }} />
    </svg>
  );
}

export function Lumi({
  width = 40,
  float = false,
  wave = false,
}: {
  width?: number;
  float?: boolean;
  wave?: boolean;
}) {
  return (
    <svg
      className={`ln-lumi${float ? " ln-lumi--float" : ""}`}
      viewBox="0 0 66 72"
      width={width}
      height={Math.round((width * 72) / 66)}
      role="img"
      aria-label="Lumi"
    >
      <circle className="glow" cx="32" cy="38" r="27" />
      <path className="line" d="M24 15 Q32 3 40 15" />
      <rect className="line body" x="20" y="14" width="24" height="7" rx="3.5" />
      <rect className="line body" x="14" y="21" width="36" height="39" rx="12" />
      <ellipse className="core" cx="32" cy="32" rx="6" ry="7" />
      <circle className="face" cx="26" cy="45" r="2.2" />
      <circle className="face" cx="38" cy="45" r="2.2" />
      <path className="line" d="M28 50.5 Q32 54 36 50.5" />
      {wave ? (
        <>
          <path className="line" d="M14 44 L6 50" />
          <path className="line" d="M50 42 L58 34" />
        </>
      ) : (
        <>
          <path className="line" d="M14 44 L7 49" />
          <path className="line" d="M50 44 L57 49" />
        </>
      )}
      <rect className="line body" x="23" y="60" width="18" height="5" rx="2.5" />
    </svg>
  );
}
