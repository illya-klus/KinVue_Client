import Link from "next/link";

/** Final mark: round-3 option 08 «Squircle K» (DESIGN.md R3.3). Geometry is fixed; do not redraw. */
export function Mark() {
  return (
    <svg className="kv-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <path d="M32 4C52 4 60 12 60 32S52 60 32 60 4 52 4 32 12 4 32 4Z" fill="#f2b664" />
      <rect x="17" y="17" width="9" height="30" fill="#0e0e10" />
      <polygon points="29,32 38,17 48,17 39,32 48,47 38,47" fill="#0e0e10" />
    </svg>
  );
}

export function Lockup({ href = "/" }: { href?: string }) {
  return (
    <Link className="mark lockup" href={href} aria-label="KinVue">
      <Mark />
      <span className="kv-word" aria-hidden="true">
        KinVue
      </span>
    </Link>
  );
}
