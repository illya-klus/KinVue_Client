import Link from "next/link";
import type { ReactNode } from "react";
import { runtime } from "@/lib/format";
import { Art } from "./art";
import { Icon } from "./icons";

export type FilmCard = { id: string; title: string; durationSeconds?: number | null };

/** Poster tile: brightness + hairline + revealed meta on hover, never scale. */
export function PosterTile({ film, corner }: { film: FilmCard; corner?: ReactNode }) {
  const meta = runtime(film.durationSeconds);
  return (
    <li className="tw">
      <Link className="tile poster-t" href={`/movies/${film.id}`} aria-label={film.title}>
        <Art id={film.id} title={film.title} />
        {meta ? (
          <span className="reveal" aria-hidden="true">
            <span className="rm">{meta}</span>
          </span>
        ) : null}
        <span className="t" aria-hidden="true">
          {film.title}
        </span>
      </Link>
      <Link
        className="tgo"
        href={`/movies/${film.id}?start=1`}
        tabIndex={-1}
        aria-label={`Watch ${film.title} together`}
        data-tip="Watch together"
      >
        <Icon name="rooms" />
      </Link>
      {corner ? <span className="corner">{corner}</span> : null}
    </li>
  );
}

export function FillBar({ count }: { count: number }) {
  const lit = Math.ceil(Math.min(20, Math.max(0, count)) / 2);
  return (
    <span className="fill" aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => (
        <i key={i} className={i < lit ? undefined : "e"} />
      ))}
    </span>
  );
}

/** Live room tile (16:9). Names the film when known; never shows ids. */
export function LiveTile({
  roomId,
  movieId,
  title,
  members,
}: {
  roomId: string;
  movieId: string;
  title: string;
  members?: number;
}) {
  const seats = typeof members === "number" ? `${members} of 20 seats` : "";
  const seatsId = `live-${roomId}-seats`;
  return (
    <li className="tw">
      {/* Name = hidden verb + visible text (WCAG 2.5.3); seats as the description. */}
      <Link className="tile live" href={`/rooms/${roomId}`} aria-describedby={seats ? seatsId : undefined}>
        <Art id={movieId} title={title} kind="still" card={false} />
        <span className="over">
          <span style={{ display: "grid", gap: 6 }}>
            <span className="sr">Join </span>
            <span className="livedot">Live</span>
            <b>{title}</b>
          </span>
          {typeof members === "number" ? <FillBar count={members} /> : null}
        </span>
      </Link>
      {seats ? (
        <span className="sr" id={seatsId}>
          {seats}
        </span>
      ) : null}
    </li>
  );
}
