"use client";

import { useEffect, useId, useState } from "react";

/**
 * «Зал» (The Hall): hairline cinema architecture behind landing, auth, invite,
 * the Home band and empty states (ART-DIRECTION-R3 §2.1). Draws in once per
 * page load; later mounts and reduced motion show the final state.
 */
let drawnThisLoad = false;

type Kind = "full" | "band" | "mini";

function Line({ d, o, i, screen }: { d: string; o: number; i: number; screen?: boolean }) {
  return (
    <path
      d={d}
      pathLength={1}
      stroke={`rgba(244,244,245,${o.toFixed(3)})`}
      className={screen ? "screen-line" : undefined}
      style={{ ["--i" as string]: i }}
    />
  );
}

export function Hall({ kind }: { kind: Kind }) {
  const raw = useId().replace(/[^a-zA-Z0-9]/g, "");
  // Read-only during render so server and first client render agree; the
  // flag flips after mount, so later client navigations show the final state.
  // Reduced motion is handled in CSS.
  const [draw] = useState(() => kind !== "mini" && !drawnThisLoad);
  useEffect(() => {
    if (kind !== "mini") drawnThisLoad = true;
  }, [kind]);
  const mini = kind === "mini";
  const band = kind === "band";
  const a = mini ? 0.6 : 1;
  const ga = band ? 0.7 : mini ? 0.6 : 1;
  const k = (o: number) => o * a;
  const glowStops = (
    <>
      <stop offset="0" stopColor={`rgba(242,182,100,${(0.065 * ga).toFixed(3)})`} />
      <stop offset=".5" stopColor={`rgba(242,182,100,${(0.02 * ga).toFixed(3)})`} />
      <stop offset="1" stopColor="rgba(242,182,100,0)" />
    </>
  );
  const id = `h${raw}`;
  return (
    <div className={`hall ${kind}${draw ? " draw" : ""}`} aria-hidden="true">
      <svg className="hall-svg d" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMin slice" focusable="false">
        <defs>
          <radialGradient id={`${id}g`}>{glowStops}</radialGradient>
          <linearGradient id={`${id}f`} x1="0" y1="140" x2="0" y2="780" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#fff" />
            <stop offset="1" stopColor="#000" />
          </linearGradient>
          <mask id={`${id}fm`} maskUnits="userSpaceOnUse" x="-400" y="-100" width="2400" height="1100">
            <rect x="-400" y="-100" width="2400" height="1100" fill={`url(#${id}f)`} />
          </mask>
          <linearGradient id={`${id}e`} x1="0" x2="1440" y1="0" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#000" />
            <stop offset=".18" stopColor="#fff" />
            <stop offset=".82" stopColor="#fff" />
            <stop offset="1" stopColor="#000" />
          </linearGradient>
          <mask id={`${id}em`} maskUnits="userSpaceOnUse" x="-100" y="0" width="1640" height="1100">
            <rect x="-100" y="0" width="1640" height="1100" fill={`url(#${id}e)`} />
          </mask>
        </defs>
        <ellipse className="hg" cx="720" cy="140" rx="560" ry="240" fill={`url(#${id}g)`} />
        <g mask={`url(#${id}fm)`}>
          <Line d="M480 140 L-220 900" o={k(0.07)} i={1} />
          <Line d="M960 140 L1660 900" o={k(0.07)} i={1} />
          {mini ? null : (
            <>
              <Line d="M620 140 L300 900" o={k(0.05)} i={2} />
              <Line d="M820 140 L1140 900" o={k(0.05)} i={2} />
            </>
          )}
        </g>
        {mini || band ? null : (
          <g mask={`url(#${id}em)`}>
            <Line d="M-40 650 Q720 604 1480 650" o={k(0.045)} i={3} />
            <Line d="M-40 735 Q720 680 1480 735" o={k(0.04)} i={4} />
            <Line d="M-40 825 Q720 760 1480 825" o={k(0.035)} i={5} />
          </g>
        )}
        <Line d="M720 140 H480" o={k(0.18)} i={0} screen />
        <Line d="M720 140 H960" o={k(0.18)} i={0} screen />
      </svg>
      <svg className="hall-svg m" viewBox="0 0 390 844" preserveAspectRatio="xMidYMin slice" focusable="false">
        <defs>
          <radialGradient id={`${id}mg`}>{glowStops}</radialGradient>
          <linearGradient id={`${id}mf`} x1="0" y1="96" x2="0" y2="700" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#fff" />
            <stop offset="1" stopColor="#000" />
          </linearGradient>
          <mask id={`${id}mfm`} maskUnits="userSpaceOnUse" x="-400" y="-100" width="1200" height="1100">
            <rect x="-400" y="-100" width="1200" height="1100" fill={`url(#${id}mf)`} />
          </mask>
          <linearGradient id={`${id}me`} x1="0" x2="390" y1="0" y2="0" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#000" />
            <stop offset=".18" stopColor="#fff" />
            <stop offset=".82" stopColor="#fff" />
            <stop offset="1" stopColor="#000" />
          </linearGradient>
          <mask id={`${id}mem`} maskUnits="userSpaceOnUse" x="-100" y="0" width="590" height="1100">
            <rect x="-100" y="0" width="590" height="1100" fill={`url(#${id}me)`} />
          </mask>
        </defs>
        <ellipse className="hg" cx="195" cy="96" rx="220" ry="120" fill={`url(#${id}mg)`} />
        <g mask={`url(#${id}mfm)`}>
          <Line d="M110 96 L-160 844" o={k(0.07)} i={1} />
          <Line d="M280 96 L550 844" o={k(0.07)} i={1} />
        </g>
        {mini || band ? null : (
          <g mask={`url(#${id}mem)`}>
            <Line d="M-20 600 Q195 572 410 600" o={k(0.04)} i={3} />
            <Line d="M-20 690 Q195 654 410 690" o={k(0.04)} i={4} />
          </g>
        )}
        <Line d="M195 96 H110" o={k(0.18)} i={0} screen />
        <Line d="M195 96 H280" o={k(0.18)} i={0} screen />
      </svg>
    </div>
  );
}
