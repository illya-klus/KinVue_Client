"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Icon } from "./icons";

const reduced = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Horizontal rail (ART-DIRECTION-R3 §4): prev/next in the section header that
 * page by the visible width, proximity snap, edge fades only towards hidden
 * content, ←/→/Home/End between tiles, native wheel/trackpad (never hijacked).
 */
export function RailSection({
  title,
  link,
  wide = false,
  children,
}: {
  title: string;
  link?: { href: string; label: string };
  wide?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const railRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ over: false, prev: false, next: false, coarse: false });

  const update = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    const max = rail.scrollWidth - rail.clientWidth;
    const over = max > 2;
    setEdges({
      over,
      prev: over && rail.scrollLeft > 2,
      next: over && rail.scrollLeft < max - 2,
      coarse: window.matchMedia("(pointer: coarse)").matches,
    });
  }, []);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    update();
    rail.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(rail);
    const track = rail.firstElementChild;
    if (track) observer.observe(track);
    return () => {
      rail.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [update]);

  function page(dir: 1 | -1) {
    const rail = railRef.current;
    if (!rail || (dir < 0 ? !edges.prev : !edges.next)) return;
    const first = rail.querySelector<HTMLElement>(".tw");
    const step = first ? first.getBoundingClientRect().width + 16 : rail.clientWidth;
    const pageWidth = Math.max(step, Math.floor((rail.clientWidth - step * 0.3) / step) * step);
    rail.scrollBy({ left: dir * pageWidth, behavior: reduced() ? "auto" : "smooth" });
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const rail = railRef.current;
    if (!rail) return;
    const tiles = Array.from(rail.querySelectorAll<HTMLElement>(".tw > a.tile"));
    const index = tiles.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    let target = -1;
    if (event.key === "ArrowRight") target = Math.min(tiles.length - 1, index + 1);
    if (event.key === "ArrowLeft") target = Math.max(0, index - 1);
    if (event.key === "Home") target = 0;
    if (event.key === "End") target = tiles.length - 1;
    if (target < 0) return;
    event.preventDefault();
    tiles[target].focus({ preventScroll: true });
    tiles[target].scrollIntoView({ inline: "nearest", block: "nearest", behavior: reduced() ? "auto" : "smooth" });
  }

  const showNav = edges.over && !edges.coarse;
  const titleId = `${id}-t`;
  return (
    <section className="rsec" aria-labelledby={titleId}>
      <div className="sh">
        <h2 id={titleId} className="h2">
          {title}
        </h2>
        <div className="sh-r">
          {link ? <Link href={link.href}>{link.label}</Link> : null}
          {showNav ? (
            <span className="rnav">
              <button
                type="button"
                className="rbtn"
                aria-label="Previous"
                aria-controls={`${id}-r`}
                aria-disabled={!edges.prev}
                onClick={() => page(-1)}
              >
                <Icon name="back" />
              </button>
              <button
                type="button"
                className="rbtn next"
                aria-label="Next"
                aria-controls={`${id}-r`}
                aria-disabled={!edges.next}
                onClick={() => page(1)}
              >
                <Icon name="back" />
              </button>
            </span>
          ) : null}
        </div>
      </div>
      <div
        ref={railRef}
        id={`${id}-r`}
        className={`rail${wide ? " wide" : ""}${edges.prev ? " can-prev" : ""}${edges.next ? " can-next" : ""}`}
        role="region"
        aria-roledescription="carousel"
        aria-labelledby={titleId}
        onKeyDown={onKeyDown}
      >
        <ul className="rtrack">{children}</ul>
      </div>
    </section>
  );
}
