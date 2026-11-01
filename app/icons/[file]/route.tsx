import { ImageResponse } from "next/og";

// PWA icons, generated at build time: the Lantern mark on the warm off-white ground.
const ICONS = {
  "icon-192.png": { size: 192, maskable: false },
  "icon-512.png": { size: 512, maskable: false },
  "maskable-512.png": { size: 512, maskable: true },
  "apple-touch-icon.png": { size: 180, maskable: true },
} as const;

export function generateStaticParams() {
  return Object.keys(ICONS).map((file) => ({ file }));
}

export async function GET(_req: Request, ctx: RouteContext<"/icons/[file]">) {
  const { file } = await ctx.params;
  const icon = ICONS[file as keyof typeof ICONS];
  if (!icon) return new Response("Not found", { status: 404 });
  const { size, maskable } = icon;
  // Maskable icons keep the mark inside the 80% safe zone.
  const mark = Math.round(size * (maskable ? 0.56 : 0.72));

  return new ImageResponse(
    (
      <div
        style={{
          width: size,
          height: size,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#FAFAF7",
          borderRadius: maskable ? 0 : size * 0.22,
        }}
      >
        <svg viewBox="0 0 24 24" width={mark} height={mark}>
          <circle cx="12" cy="13.5" r="7" fill="#F2A93B" fillOpacity="0.22" />
          <path
            d="M9 5.5 Q12 1 15 5.5"
            fill="none"
            stroke="#1C1E26"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <rect
            x="5"
            y="5.5"
            width="14"
            height="16"
            rx="4.5"
            fill="none"
            stroke="#1C1E26"
            strokeWidth="1.8"
          />
          <circle cx="12" cy="13.5" r="3.4" fill="#F2A93B" />
        </svg>
      </div>
    ),
    { width: size, height: size },
  );
}
