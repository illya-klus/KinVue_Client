import type { ReactElement } from "react";

// Icon paths from the approved prototype (design/prototype/app.js, `I`).
const stroke = (children: ReactElement) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {children}
  </svg>
);

const ICONS = {
  play: (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M7 4.8v14.4a.8.8 0 0 0 1.2.7l11.3-7.2a.8.8 0 0 0 0-1.4L8.2 4.1A.8.8 0 0 0 7 4.8Z"
        fill="currentColor"
      />
    </svg>
  ),
  pause: (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor" />
      <rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor" />
    </svg>
  ),
  search: stroke(
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.4-4.4" />
    </>,
  ),
  bell: stroke(
    <>
      <path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15Z" />
      <path d="M10 20.5a2 2 0 0 0 4 0" />
    </>,
  ),
  home: stroke(<path d="M4 10.5 12 4l8 6.5V20h-5v-5H9v5H4Z" />),
  rooms: stroke(
    <>
      <rect x="3.5" y="4" width="17" height="10.5" rx="1.5" />
      <circle cx="7" cy="19" r="1.3" />
      <circle cx="12" cy="19" r="1.3" />
      <circle cx="17" cy="19" r="1.3" />
    </>,
  ),
  library: stroke(<path d="M7 4h10v16l-5-3.5L7 20Z" />),
  people: stroke(
    <>
      <circle cx="9" cy="9" r="3.2" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0" />
      <circle cx="17" cy="9.5" r="2.5" />
      <path d="M15.5 14.3A4.5 4.5 0 0 1 20.5 19" />
    </>,
  ),
  plus: stroke(<path d="M12 5v14M5 12h14" />),
  link: stroke(
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </>,
  ),
  lock: stroke(
    <>
      <rect x="5" y="10.5" width="14" height="9.5" rx="1.5" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>,
  ),
  globe: stroke(
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17" />
    </>,
  ),
  close: stroke(<path d="M6 6l12 12M18 6 6 18" />),
  back: stroke(<path d="m14.5 5.5-6.5 6.5 6.5 6.5" />),
  check: stroke(<path d="m5 12.5 4.5 4.5L19 7.5" />),
  alert: stroke(
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v5.5M12 16.2v.3" />
    </>,
  ),
  wifiOff: stroke(
    <>
      <path d="M3 3l18 18" />
      <path d="M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.6M19 13a10 10 0 0 0-2.4-1.7M2 9.5a15 15 0 0 1 4.3-2.7M22 9.5A15 15 0 0 0 12 5.5c-.9 0-1.8.1-2.6.2" />
    </>,
  ),
  cal: stroke(
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="1.5" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    </>,
  ),
  upload: stroke(
    <>
      <path d="M12 15.5V4.5M7.5 9 12 4.5 16.5 9" />
      <path d="M4.5 15v3.5a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V15" />
    </>,
  ),
  user: stroke(
    <>
      <circle cx="12" cy="8.5" r="3.7" />
      <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
    </>,
  ),
  logout: stroke(
    <>
      <path d="M15 4.5h3.5A1.5 1.5 0 0 1 20 6v12a1.5 1.5 0 0 1-1.5 1.5H15" />
      <path d="M10 16.5 14.5 12 10 7.5M14.5 12H4" />
    </>,
  ),
  shield: stroke(<path d="M12 3.5 19 6v6c0 4.2-3 7.2-7 8.5-4-1.3-7-4.3-7-8.5V6Z" />),
  copy: stroke(
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="1.5" />
      <path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
    </>,
  ),
  door: stroke(
    <>
      <path d="M6 20V4.5A.5.5 0 0 1 6.5 4H16v16" />
      <path d="M3.5 20h17M12.5 12.5v.5" />
    </>,
  ),
  send: stroke(
    <>
      <path d="M4.5 12 20 4.5 15.5 20l-3.2-6.3Z" />
      <path d="m12.3 13.7 7.7-9.2" />
    </>,
  ),
  retry: stroke(
    <>
      <path d="M19.5 12A7.5 7.5 0 1 1 17 6.4" />
      <path d="M19.5 4v4h-4" />
    </>,
  ),
  chat: stroke(<path d="M4.5 5.5h15v10h-9l-4 3.5v-3.5h-2Z" />),
  dots: stroke(
    <>
      <circle cx="5.5" cy="12" r="1.2" fill="currentColor" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
      <circle cx="18.5" cy="12" r="1.2" fill="currentColor" />
    </>,
  ),
  bookmark: stroke(<path d="M7 4h10v16l-5-3.5L7 20Z" />),
  saved: (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d="M7 4h10v16l-5-3.5L7 20Z" fill="currentColor" />
    </svg>
  ),
  crown: (
    <svg viewBox="0 0 20 14" aria-hidden="true" focusable="false">
      <path d="M2 12 1 3l5 4 4-6 4 6 5-4-1 9Z" fill="currentColor" />
    </svg>
  ),
  film: stroke(
    <>
      <rect x="4" y="3.5" width="16" height="17" rx="1.5" />
      <path d="M8 3.5v17M16 3.5v17" />
    </>,
  ),
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name }: { name: IconName }) {
  return ICONS[name];
}
