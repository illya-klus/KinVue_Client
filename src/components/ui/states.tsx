import type { ReactNode } from "react";
import { Hall } from "./hall";
import { Icon, type IconName } from "./icons";

/** Banner: what happened + one recovery action (DESIGN.md §6.16). */
export function Notice({
  tone = "info",
  title,
  children,
  actions,
  icon,
  role,
}: {
  tone?: "info" | "warn" | "err" | "ok";
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  icon?: IconName;
  role?: "alert" | "status";
}) {
  const glyph: IconName = icon ?? (tone === "ok" ? "check" : tone === "info" ? "alert" : "alert");
  return (
    <div className={`notice${tone === "info" ? "" : ` ${tone}`}`} role={role ?? (tone === "err" ? "alert" : "status")}>
      <Icon name={glyph} />
      <div>
        <b>{title}</b>
        {children}
        {actions ? <div className="acts">{actions}</div> : null}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <Hall kind="mini" />
      <h2>{title}</h2>
      {children ? <p className="meta">{children}</p> : null}
      {action}
    </div>
  );
}

export function PosterSkeletons({ count = 6, label = "Loading" }: { count?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="grid">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="sk" style={{ aspectRatio: "2/3" }} />
      ))}
    </div>
  );
}

export function RowSkeletons({ count = 3, label = "Loading" }: { count?: number; label?: string }) {
  return (
    <div role="status" aria-label={label}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "40px 1fr", gap: 14, padding: "12px 0" }}>
          <div className="sk" style={{ height: 40, borderRadius: "50%" }} />
          <div className="sk" style={{ height: 16, width: "40%", alignSelf: "center" }} />
        </div>
      ))}
    </div>
  );
}

export function StillSkeletons({ count = 3, label = "Loading" }: { count?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="grid live-grid">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="sk" style={{ aspectRatio: "16/9" }} />
      ))}
    </div>
  );
}
