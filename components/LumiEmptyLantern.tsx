/** Lumi holding an empty (unlit) lantern, for the 404 page (spec 02). */
export default function LumiEmptyLantern({ width = 160 }: { width?: number }) {
  return (
    <svg
      className="ln-lumi"
      viewBox="0 0 120 90"
      width={width}
      height={(width * 90) / 120}
      role="img"
      aria-label="Lumi holding an empty lantern"
    >
      {/* Lumi */}
      <circle className="glow" cx="38" cy="46" r="27" style={{ opacity: 0.12 }} />
      <path className="line" d="M30 23 Q38 11 46 23" />
      <rect className="line body" x="26" y="22" width="24" height="7" rx="3.5" />
      <rect className="line body" x="20" y="29" width="36" height="39" rx="12" />
      <ellipse cx="38" cy="40" rx="6" ry="7" style={{ fill: "var(--border-strong)" }} />
      <circle className="face" cx="32" cy="53" r="2.2" />
      <circle className="face" cx="44" cy="53" r="2.2" />
      <path className="line" d="M33 60 Q38 57 43 60" />
      <path className="line" d="M20 52 L13 57" />
      <path className="line" d="M56 50 L70 44" />
      <rect className="line body" x="29" y="68" width="18" height="5" rx="2.5" />
      {/* Empty lantern held out */}
      <path className="line" d="M70 44 L76 36" />
      <path className="line" d="M80 30 Q86 24 92 30" />
      <rect className="line body" x="76" y="30" width="20" height="26" rx="6" />
      <path className="line" d="M80 38 h12 M80 46 h12" style={{ strokeDasharray: "2 4", opacity: 0.5 }} />
      <path className="line" d="M102 20 l3 -3 M106 28 h4 M100 14 v-4" style={{ opacity: 0.45 }} />
    </svg>
  );
}
