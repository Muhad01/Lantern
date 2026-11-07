"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { SETTINGS_SECTIONS, type SettingsSection } from "@/lib/shared/settings";
import GeneralSection from "./GeneralSection";
import ProvidersSection from "./ProvidersSection";
import ModelsSection from "./ModelsSection";
import VoiceSection from "./VoiceSection";
import IntegrationsSection from "./IntegrationsSection";
import NotificationsSection from "./NotificationsSection";
import MemorySection from "./MemorySection";
import UsageSection from "./UsageSection";
import DataSection from "./DataSection";
import AboutSection from "./AboutSection";

const SECTIONS: Record<SettingsSection, () => React.ReactNode> = {
  general: GeneralSection,
  providers: ProvidersSection,
  models: ModelsSection,
  voice: VoiceSection,
  integrations: IntegrationsSection,
  notifications: NotificationsSection,
  memory: MemorySection,
  usage: UsageSection,
  data: DataSection,
  about: AboutSection,
};

/** /settings/[section] (spec 03). Unknown sections fall back to General. */
export default function SettingsScreen() {
  const params = useParams<{ section?: string[] }>();
  const requested = params.section?.[0] ?? "general";
  const current: SettingsSection = requested in SECTIONS ? (requested as SettingsSection) : "general";
  const Section = SECTIONS[current];

  return (
    <div className="page set-page">
      <nav className="set-nav" aria-label="Settings sections">
        <h1 className="h-title">Settings</h1>
        <ul>
          {SETTINGS_SECTIONS.map((s) => (
            <li key={s.id}>
              <Link
                className="ln-nav"
                href={`/settings/${s.id}`}
                aria-current={s.id === current ? "page" : undefined}
              >
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <section className="set-body" aria-label={SETTINGS_SECTIONS.find((s) => s.id === current)?.label}>
        <Section />
      </section>
    </div>
  );
}
