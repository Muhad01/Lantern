"use client";

import { useCallback, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/icons";
import { useDismiss } from "@/components/ui/overlay";
import { SKILL_CHIPS, TOOL_LABEL, type ToolId } from "@/lib/shared/composer";
import type { ComposerHandle } from "./Composer";

/** One-click starters under the composer (spec 04). */
export default function SkillChips({ composer }: { composer: React.RefObject<ComposerHandle | null> }) {
  const [picker, setPicker] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setPicker(false), []);
  useDismiss(picker, close, root);

  function run(chip: (typeof SKILL_CHIPS)[number]) {
    const c = composer.current;
    if (!c) return;
    if ("picker" in chip) {
      setPicker((p) => !p);
      return;
    }
    if ("tool" in chip) c.setTool(chip.tool);
    if ("template" in chip) c.applyTemplate(chip.template);
    if ("pickFiles" in chip && chip.pickFiles) c.pickFiles();
  }

  function pick(tool: ToolId) {
    composer.current?.setTool(tool);
    composer.current?.focus();
    close();
  }

  return (
    <div className="skills" ref={root}>
      {SKILL_CHIPS.map((chip) => (
        <span key={chip.id} className="skills__item">
          <button
            type="button"
            className="ln-chip"
            onClick={() => run(chip)}
            aria-haspopup={"picker" in chip ? "menu" : undefined}
            aria-expanded={"picker" in chip ? picker : undefined}
          >
            <Icon name={chip.icon as IconName} size={16} /> {chip.label}
            {chip.badge && (
              <span className={`ln-badge ${chip.badge === "New" ? "ln-badge--new" : "ln-badge--accent"}`}>
                {chip.badge}
              </span>
            )}
          </button>
          {"picker" in chip && picker && (
            <div className="ln-menu skills__picker" role="menu">
              {chip.picker.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="menuitem"
                  className="ln-menu__item"
                  onClick={() => pick(t)}
                >
                  {TOOL_LABEL[t]}
                </button>
              ))}
            </div>
          )}
        </span>
      ))}
    </div>
  );
}
