"use client";

import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import { Lockup } from "@/components/brand/logo";
import { PlanList } from "@/components/rooms/plan-list";
import { Art } from "@/components/ui/art";
import { AvatarStack } from "@/components/ui/avatar";
import { Hall } from "@/components/ui/hall";
import { RailSection } from "@/components/ui/rail";
import { Notice, PosterSkeletons } from "@/components/ui/states";
import { LiveTile, PosterTile } from "@/components/ui/tiles";
import { payloadField } from "@/lib/api/notifications";
import { fetchWatchlist } from "@/lib/api/movies";
import { listPublicRooms, listScheduledRooms } from "@/lib/api/rooms";
import { useAuth } from "@/lib/auth/auth-context";
import { nightLabel } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { titleOf, useMovies } from "@/lib/hooks/use-movies";
import { useNotifications } from "@/lib/notifications/notifications-context";
import { usePeople } from "@/lib/people/people-context";

export default function HomeRoute() {
  const { accessToken, isReady } = useAuth();
  if (!isReady) return <div className="page" role="status" aria-label="Loading" />;
  return accessToken ? <Tonight /> : <Landing />;
}

function Landing() {
  return (
    <div className="landing">
      <Hall kind="full" />
      <div className="top">
        <Lockup />
        <span className="sp" />
        <Link className="btn btn-ghost btn-sm" href="/login">
          Sign in
        </Link>
      </div>
      <section className="lhero">
        <h1 className="display">
          Same film.
          <br />
          Same second.
          <br />
          Same row.
        </h1>
        <div className="acts">
          <Link className="btn btn-primary btn-lg" href="/register">
            Create account
          </Link>
        </div>
      </section>
      <section className="lines" aria-label="How it works">
        <p>
          <b>Send a link.</b>
        </p>
        <p>
          <b>Start together.</b>
        </p>
        <p>
          <b>React from your seat.</b>
        </p>
      </section>
      <footer>
        <span>KinVue</span>
        <span>Fonts: Manrope, SIL Open Font License 1.1</span>
      </footer>
    </div>
  );
}

function Tonight() {
  const { items: notifications } = useNotifications();
  const { person, known } = usePeople();
  const rooms = useLoad((signal) => listPublicRooms(signal), [], { fallbackError: "Couldn't load live rooms." });
  const plans = useLoad((signal) => listScheduledRooms(signal), [], { fallbackError: "Couldn't load planned nights." });
  const list = useLoad((signal) => fetchWatchlist(signal), [], { fallbackError: "Couldn't load your list." });

  const invite = notifications.find((n) => n.type === "ROOM_INVITED" && !n.readAt && payloadField(n, "roomId"));
  const upcoming = useMemo(
    () =>
      (plans.data ?? [])
        .filter((p) => p.status === "SCHEDULED" && Date.parse(p.scheduledFor) > Date.now() - 3_600_000)
        .sort((a, b) => Date.parse(a.scheduledFor) - Date.parse(b.scheduledFor)),
    [plans.data],
  );
  const movies = useMovies([...(rooms.data ?? []).map((r) => r.movieId), ...upcoming.map((p) => p.movieId)]);

  // A film appears in one place only (DESIGN R3: Set `used`).
  const used = new Set<string>();
  let card: ReactNode;
  const next = upcoming[0];
  if (invite) {
    const roomId = payloadField(invite, "roomId")!;
    const from = payloadField(invite, "fromUserId");
    card = (
      <>
        <article className="nextcard">
          <div className="nc-txt" style={{ gridColumn: "1 / 3" }}>
            <h2 className="h2">{known(from) ? `${person(from).name} saved you a seat` : "You're invited to a room"}</h2>
            <p className="meta">Live now</p>
          </div>
          <div className="nc-act">
            <Link className="btn btn-primary" href={`/rooms/${roomId}`}>
              Join
            </Link>
          </div>
        </article>
        {next ? (
          <p className="also">
            Also:{" "}
            <Link href={`/movies/${next.movieId}`}>
              {nightLabel(next.scheduledFor).day} {nightLabel(next.scheduledFor).time} ·{" "}
              {titleOf(movies, next.movieId)}
            </Link>
          </p>
        ) : null}
      </>
    );
  } else if (next) {
    used.add(next.movieId);
    const title = titleOf(movies, next.movieId);
    const when = nightLabel(next.scheduledFor);
    card = (
      <article className="nextcard">
        <Link href={`/movies/${next.movieId}`} className="nc-art" tabIndex={-1} aria-hidden="true">
          <Art id={next.movieId} title={title} card={false} />
        </Link>
        <div className="nc-txt">
          <h2 className="h2">
            <Link href={`/movies/${next.movieId}`}>{title}</Link>
          </h2>
          <p className="meta">
            {when.day} {when.time}
          </p>
          {next.inviteeIds.length ? <AvatarStack people={next.inviteeIds.map((id) => person(id))} /> : null}
        </div>
        <div className="nc-act">
          {next.status === "SCHEDULED" && Date.parse(next.scheduledFor) <= Date.now() ? (
            <Link className="btn btn-primary" href={`/rooms/${next.roomId}`}>
              Join
            </Link>
          ) : (
            <Link className="btn btn-ghost" href={`/movies/${next.movieId}`}>
              Details
            </Link>
          )}
        </div>
      </article>
    );
  } else {
    card = (
      <div className="acts">
        <Link className="btn btn-primary" href="/movies/search">
          Start a room
        </Link>
        <Link className="btn btn-ghost" href="/movies/search">
          Find a film
        </Link>
      </div>
    );
  }

  const live = (rooms.data ?? []).filter((r) => !used.has(r.movieId));
  live.forEach((r) => used.add(r.movieId));
  upcoming.forEach((p) => used.add(p.movieId));
  const saved = (list.data ?? []).filter((w) => !used.has(w.movieId));

  return (
    <>
      <section className="band">
        <Hall kind="band" />
        <div className="band-in">
          <h1 className="h1">Tonight</h1>
          {card}
        </div>
      </section>
      <div className="page home">
        {rooms.error ? (
          <Notice
            tone="err"
            title={rooms.error}
            actions={
              <button type="button" className="btn btn-ghost btn-sm" onClick={rooms.reload}>
                Try again
              </button>
            }
          />
        ) : rooms.loading && !rooms.data ? (
          <PosterSkeletons count={4} label="Loading live rooms" />
        ) : live.length ? (
          <RailSection title="Live now" link={{ href: "/rooms", label: "All rooms" }} wide>
            {live.map((r) => (
              <LiveTile
                key={r.id}
                roomId={r.id}
                movieId={r.movieId}
                title={titleOf(movies, r.movieId)}
                members={r.memberCount}
              />
            ))}
          </RailSection>
        ) : null}
        {list.error ? (
          <Notice
            tone="err"
            title={list.error}
            actions={
              <button type="button" className="btn btn-ghost btn-sm" onClick={list.reload}>
                Try again
              </button>
            }
          />
        ) : saved.length ? (
          <RailSection title="Your list" link={{ href: "/watchlist", label: "Library" }}>
            {saved.map((w) => (
              <PosterTile key={w.movieId} film={{ id: w.movieId, title: w.title ?? "Saved film" }} />
            ))}
          </RailSection>
        ) : null}
        {upcoming.length >= 2 ? (
          <section aria-labelledby="planned-h">
            <div className="sh">
              <h2 id="planned-h" className="h2">
                Planned
              </h2>
              <Link href="/scheduled">All</Link>
            </div>
            <PlanList rows={upcoming} movies={movies} home />
          </section>
        ) : null}
      </div>
    </>
  );
}
