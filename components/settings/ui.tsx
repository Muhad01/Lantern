"use client";

import type { ReactNode } from "react";

/** Section heading + description, as in the design's Settings screen. */
export function SectionHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="set-head">
      <h2 className="h-sec">{title}</h2>
      {children && <p className="ln-muted">{children}</p>}
    </div>
  );
}

/** A labelled settings row: label + hint on the left, control on the right. */
export function Row({
  label,
  hint,
  htmlFor,
  children,
  stack = false,
}: {
  label: string;
  hint?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  stack?: boolean;
}) {
  return (
    <div className={`set-row${stack ? " set-row--stack" : ""}`}>
      <div className="set-row__label">
        {htmlFor ? <label htmlFor={htmlFor}>{label}</label> : <span>{label}</span>}
        {hint && <span className="ln-muted set-row__hint">{hint}</span>}
      </div>
      <div className="set-row__control">{children}</div>
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="ln-toggle"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  );
}

/** Segmented control (design's ln-seg) as a radio group. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="ln-seg ln-seg--sm" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`ln-card set-card ${className}`}>{children}</div>;
}

export const money = (n: number | null | undefined, digits = 2) =>
  n == null ? "—" : n > 0 && n < 0.01 ? "< $0.01" : `$${n.toFixed(digits)}`;

export const compact = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
