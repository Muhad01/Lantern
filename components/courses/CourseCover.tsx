import type { Cover } from "@/lib/shared/courses";

/**
 * Lantern's own course cover art (spec 11: original illustrations in one consistent style):
 * a soft colour field with a simple line motif. No external images.
 */
const MOTIFS: Record<Cover["motif"], React.ReactNode> = {
  graph: (
    <>
      <path d="M18 62 C40 62 44 22 64 22 S90 50 104 30" className="cc-s" />
      <path d="M18 66H104M22 70V14" className="cc-s cc-thin" />
      <circle cx="64" cy="22" r="5" className="cc-f" />
    </>
  ),
  matrix: (
    <>
      <path d="M30 16h-6v48h6M90 16h6v48h-6" className="cc-s" />
      {[0, 1, 2].map((r) => [0, 1, 2].map((c) => <circle key={`${r}${c}`} cx={42 + c * 18} cy={26 + r * 14} r="3.5" className={r === c ? "cc-f" : "cc-s"} />))}
    </>
  ),
  wave: (
    <>
      <path d="M12 40 C24 18 36 18 48 40 S72 62 84 40 S100 18 110 30" className="cc-s" />
      <path d="M12 58 C24 46 36 46 48 58 S72 70 84 58" className="cc-s cc-thin" />
      <circle cx="48" cy="40" r="5" className="cc-f" />
    </>
  ),
  nodes: (
    <>
      <path d="M30 22 L60 40 L90 22 M60 40 L44 64 M60 40 L80 64" className="cc-s" />
      {[
        [30, 22],
        [90, 22],
        [44, 64],
        [80, 64],
      ].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r="6" className="cc-s cc-bg" />
      ))}
      <circle cx="60" cy="40" r="7" className="cc-f" />
    </>
  ),
  blocks: (
    <>
      <rect x="20" y="20" width="22" height="22" rx="5" className="cc-s" />
      <rect x="50" y="38" width="22" height="22" rx="5" className="cc-s" />
      <rect x="80" y="20" width="22" height="22" rx="5" className="cc-s" />
      <path d="M42 31 L50 49 M72 49 L80 31" className="cc-s" />
      <circle cx="61" cy="49" r="5" className="cc-f" />
    </>
  ),
  orbit: (
    <>
      <ellipse cx="60" cy="40" rx="40" ry="16" className="cc-s" />
      <ellipse cx="60" cy="40" rx="16" ry="30" className="cc-s cc-thin" />
      <circle cx="60" cy="40" r="7" className="cc-f" />
      <circle cx="100" cy="40" r="4" className="cc-f" />
    </>
  ),
  bars: (
    <>
      <path d="M18 66H104" className="cc-s cc-thin" />
      {[
        [26, 40],
        [44, 28],
        [62, 48],
        [80, 18],
      ].map(([x, h], i) => (
        <rect key={x} x={x} y={66 - h} width="12" height={h} rx="3" className={i === 3 ? "cc-f" : "cc-s"} />
      ))}
    </>
  ),
  quote: (
    <>
      <path d="M28 30 h50 a8 8 0 0 1 8 8 v12 a8 8 0 0 1 -8 8 h-30 l-12 10 v-10 h-8 a8 8 0 0 1 -8 -8 v-12 a8 8 0 0 1 8 -8z" className="cc-s" />
      <path d="M40 40h28M40 48h18" className="cc-s cc-thin" />
      <circle cx="94" cy="22" r="6" className="cc-f" />
    </>
  ),
  spark: (
    <>
      <path d="M60 12 L66 34 L88 40 L66 46 L60 68 L54 46 L32 40 L54 34 Z" className="cc-s" />
      <path d="M92 16 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z" className="cc-f" />
    </>
  ),
  scale: (
    <>
      <path d="M60 16 V64 M40 64 H80 M26 26 H94" className="cc-s" />
      <path d="M26 26 L16 46 H36 Z M94 26 L84 46 H104 Z" className="cc-s" />
      <circle cx="60" cy="16" r="5" className="cc-f" />
    </>
  ),
  atom: (
    <>
      <ellipse cx="60" cy="40" rx="36" ry="12" className="cc-s" />
      <ellipse cx="60" cy="40" rx="36" ry="12" transform="rotate(60 60 40)" className="cc-s" />
      <ellipse cx="60" cy="40" rx="36" ry="12" transform="rotate(-60 60 40)" className="cc-s" />
      <circle cx="60" cy="40" r="6" className="cc-f" />
    </>
  ),
  tree: (
    <>
      <path d="M60 64 V30 M60 44 L40 30 M60 38 L82 24 M40 30 L30 18 M40 30 L44 16 M82 24 L94 16" className="cc-s" />
      <circle cx="60" cy="64" r="5" className="cc-f" />
      <circle cx="30" cy="18" r="4" className="cc-s cc-bg" />
      <circle cx="94" cy="16" r="4" className="cc-s cc-bg" />
    </>
  ),
};

export default function CourseCover({ cover, className = "" }: { cover: Cover; className?: string }) {
  return (
    <div className={`ln-course__cover bg-${cover.color} cc ${className}`}>
      <svg viewBox="0 0 120 80" aria-hidden="true">
        {MOTIFS[cover.motif] ?? MOTIFS.spark}
      </svg>
    </div>
  );
}
