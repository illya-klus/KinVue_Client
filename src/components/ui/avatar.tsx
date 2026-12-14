import { avatarColor, initialsOf } from "@/lib/format";

export type Person = { id: string; name: string; avatarUrl?: string | null };

export function Avatar({
  person,
  size,
  label,
}: {
  person: Person;
  size?: "xs" | "sm" | "lg";
  /** Give a label only where the picture carries meaning (profile header). */
  label?: string;
}) {
  const safeUrl = person.avatarUrl && /^https:\/\//i.test(person.avatarUrl) ? person.avatarUrl : null;
  return (
    <span
      className={`av${size ? ` ${size}` : ""}`}
      style={{ background: avatarColor(person.id) }}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {safeUrl ? (
        // User-provided https URL; not limited to a Next Image host allowlist.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={safeUrl} alt="" referrerPolicy="no-referrer" />
      ) : (
        initialsOf(person.name)
      )}
    </span>
  );
}

/** Non-overlapping 24 px stack with "+N" after three (ART-DIRECTION-R3 §5). */
export function AvatarStack({ people, max = 3 }: { people: Person[]; max?: number }) {
  if (!people.length) return null;
  return (
    <span className="stack" role="img" aria-label={people.map((p) => p.name).join(", ")}>
      {people.slice(0, max).map((p) => (
        <Avatar key={p.id} person={p} size="xs" />
      ))}
      {people.length > max ? <span className="more">+{people.length - max}</span> : null}
    </span>
  );
}
