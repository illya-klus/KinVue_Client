import Link from "next/link";

/** Route-backed tabs (Library, People): real links, so Back and deep links work. */
export function PageTabs({
  label,
  current,
  tabs,
}: {
  label: string;
  current: string;
  tabs: { href: string; label: string; count?: number }[];
}) {
  return (
    <nav className="tabs" aria-label={label}>
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.href === current ? "page" : undefined}>
          {t.label}
          {typeof t.count === "number" ? <span className="c">{t.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}
