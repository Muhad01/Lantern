import type { Metadata } from "next";
import { Inter, Caveat, Kalam, JetBrains_Mono, Lexend, Noto_Nastaliq_Urdu } from "next/font/google";
import "./globals.css";
import "./auth.css";
import "./shell.css";
import "./settings.css";
import "./home.css";
import "./chat.css";
import "./kb.css";
import "./session.css";
import "./study.css";
import "./courses.css";
import "./feed.css";
import OfflineBanner from "@/components/shell/OfflineBanner";
import ServiceWorker from "@/components/shell/ServiceWorker";
import Toaster from "@/components/ui/Toaster";
import { PREPAINT_SCRIPT } from "@/lib/shared/prepaint";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const caveat = Caveat({ variable: "--font-caveat", subsets: ["latin"], weight: ["500", "600", "700"] });
const kalam = Kalam({ variable: "--font-kalam", subsets: ["latin"], weight: ["400", "700"] });
const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});
// Dyslexia-friendly reading font (Settings › General › Accessibility); only downloaded when used.
const lexend = Lexend({ variable: "--font-lexend", subsets: ["latin"], preload: false });
// Spec 15 §1b: Urdu text on the board and in replies. Its @font-face only covers Arabic-script
// characters, so the browser downloads it only when such text appears.
const nastaliq = Noto_Nastaliq_Urdu({ variable: "--font-nastaliq", subsets: ["arabic"], weight: ["400", "700"], preload: false });

export const metadata: Metadata = {
  title: { default: "Lantern", template: "%s · Lantern" },
  description: "An open-source AI study agent that teaches from your own lecture files.",
  appleWebApp: { capable: true, title: "Lantern", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${inter.variable} ${caveat.variable} ${kalam.variable} ${jetbrainsMono.variable} ${lexend.variable} ${nastaliq.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREPAINT_SCRIPT }} />
      </head>
      <body>
        <OfflineBanner />
        {children}
        <Toaster />
        <ServiceWorker />
      </body>
    </html>
  );
}
