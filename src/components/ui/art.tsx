import type { CSSProperties } from "react";
import { toneFor } from "@/lib/format";

/**
 * Film artwork slot. The API exposes `posterKey` but no delivery URL
 * (DESIGN.md §10.3 item 5), so production shows the designed title card in a
 * stable tone derived from the film id. No stock or generated imagery.
 */
export function Art({
  id,
  title,
  kind = "poster",
  card = true,
}: {
  id: string;
  title: string;
  kind?: "poster" | "still";
  card?: boolean;
}) {
  return (
    <div className={`art ${kind}`} style={{ "--tone": toneFor(id) } as CSSProperties}>
      {card ? (
        <span className="card" aria-hidden="true">
          {title}
        </span>
      ) : null}
    </div>
  );
}
