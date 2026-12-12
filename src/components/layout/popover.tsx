"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

/**
 * Anchored popover (notifications, account menu). Esc and outside click close
 * it and return focus to the trigger. Desktop: opens beside the left rail,
 * aligned to the trigger's bottom edge; mobile: under the top bar (CSS).
 */
export function Popover({
  anchor,
  onClose,
  label,
  role = "dialog",
  className = "",
  children,
}: {
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
  label: string;
  role?: "dialog" | "menu";
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    const node = ref.current;
    const trigger = anchor.current;
    if (!node || !trigger || !window.matchMedia("(min-width: 821px)").matches) return;
    const rect = trigger.getBoundingClientRect();
    node.style.bottom = `${Math.max(12, window.innerHeight - rect.bottom)}px`;
  }, [anchor]);

  useEffect(() => {
    const trigger = anchor.current;
    ref.current?.querySelector<HTMLElement>("a[href],button:not([disabled])")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCloseRef.current();
        trigger?.focus();
      }
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || trigger?.contains(target)) return;
      onCloseRef.current();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [anchor]);

  return createPortal(
    <div ref={ref} className={`pop ${className}`} role={role} aria-label={label}>
      {children}
    </div>,
    document.body,
  );
}
