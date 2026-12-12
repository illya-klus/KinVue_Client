"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Art } from "@/components/ui/art";
import { Icon } from "@/components/ui/icons";
import { RailSection } from "@/components/ui/rail";
import { EmptyState, Notice } from "@/components/ui/states";
import { LiveTile, PosterTile } from "@/components/ui/tiles";
import { fetchWatchlist, searchMovies } from "@/lib/api/movies";
import { listPublicRooms } from "@/lib/api/rooms";
import { useAuth } from "@/lib/auth/auth-context";
import { describeError } from "@/lib/gateway/errors";
import { runtime } from "@/lib/format";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { useLoad } from "@/lib/hooks/use-load";
import { titleOf, useMovies } from "@/lib/hooks/use-movies";
import { useOnline } from "@/lib/hooks/use-online";
import { movieIdOf, type MovieSummary } from "@/lib/types/domain";

export default function SearchRoute() {
  return (
    <Suspense>
      <Search />
    </Suspense>
  );
}

type Result = { query: string; genre: string; hits: MovieSummary[] };

function Search() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const online = useOnline();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [genre, setGenre] = useState(params.get("genre") ?? "");
  const debounced = useDebouncedValue(q.trim(), 300);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!params.get("q")) inputRef.current?.focus({ preventScroll: true });
    // Focus once on arrival only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the query in the URL so Back and shared links restore the search.
  useEffect(() => {
    const next = new URLSearchParams();
    if (debounced) next.set("q", debounced);
    if (genre) next.set("genre", genre);
    const qs = next.toString();
    if (qs !== params.toString()) router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [debounced, genre, pathname, params, router]);

  useEffect(() => {
    if (debounced.length < 2 || !online) return;
    const controller = new AbortController();
    setError(null);
    searchMovies(debounced, { genre: genre || undefined, signal: controller.signal })
      .then((data) => setResult({ query: debounced, genre, hits: data.hits ?? [] }))
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(describeError(err, "Search isn't responding."));
      });
    return () => controller.abort();
  }, [debounced, genre, online, retry]);

  const typed = q.trim();
  const pending = typed.length >= 2 && (!result || result.query !== typed || result.genre !== genre) && !error;
  const genres = useMemo(() => {
    const set = new Set<string>();
    for (const hit of result?.hits ?? []) for (const g of hit.genres ?? []) set.add(g);
    if (genre) set.add(genre);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [result, genre]);

  let body: ReactNode;
  if (!online) {
    body = (
      <Notice tone="warn" icon="wifiOff" title="Search needs a connection">
        Your library still works.
      </Notice>
    );
  } else if (!typed) {
    body = <Idle />;
  } else if (typed.length === 1) {
    body = (
      <p className="meta" style={{ padding: "24px 0" }}>
        Keep typing
      </p>
    );
  } else if (error) {
    body = (
      <Notice
        tone="err"
        title={error}
        actions={
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRetry((n) => n + 1)}>
            <Icon name="retry" />
            Try again
          </button>
        }
      />
    );
  } else if (pending) {
    body = <SearchSkeleton />;
  } else if (!result?.hits.length) {
    body = (
      <EmptyState
        title={`Nothing for “${typed}”`}
        action={
          genre ? (
            <button type="button" className="btn btn-ghost" onClick={() => setGenre("")}>
              All genres
            </button>
          ) : undefined
        }
      >
        Try a shorter word.
      </EmptyState>
    );
  } else {
    const [first, ...rest] = result.hits;
    const firstId = movieIdOf(first) ?? "";
    const meta = [runtime(first.durationSeconds), (first.genres ?? []).join(", ")].filter(Boolean).join(" · ");
    body = (
      <>
        <article className="feature">
          <Art id={firstId} title={first.title} kind="still" card={false} />
          <div className="txt">
            <h2 className="h1">
              <Link href={`/movies/${firstId}`} style={{ textDecoration: "none" }}>
                <Highlight text={first.title} query={typed} />
              </Link>
            </h2>
            {meta ? <p className="meta">{meta}</p> : null}
            <div className="acts" style={{ display: "flex", gap: 8 }}>
              <Link className="btn btn-primary" href={`/movies/${firstId}?start=1`}>
                <Icon name="rooms" />
                Watch together
              </Link>
              <Link className="ibtn solid" href={`/movies/${firstId}`} aria-label="Details" data-tip="Details">
                <Icon name="dots" />
              </Link>
            </div>
          </div>
        </article>
        {rest.length ? (
          <ul className="grid">
            {rest.map((hit) => {
              const id = movieIdOf(hit) ?? hit.title;
              return <PosterTile key={id} film={{ id, title: hit.title, durationSeconds: hit.durationSeconds }} />;
            })}
          </ul>
        ) : null}
      </>
    );
  }

  return (
    <div className="page">
      <h1 className="sr">Search</h1>
      <div className="searchbox" role="search">
        <Icon name="search" />
        <label htmlFor="qs" className="sr">
          Search films
        </label>
        <input
          ref={inputRef}
          id="qs"
          type="search"
          placeholder="Films, genres"
          autoComplete="off"
          maxLength={300}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      {genres.length && typed.length >= 2 ? (
        <div className="chips" role="group" aria-label="Genre">
          {genres.map((g) => (
            <button
              key={g}
              type="button"
              className="chip"
              aria-pressed={genre === g}
              onClick={() => setGenre((current) => (current === g ? "" : g))}
            >
              {g}
            </button>
          ))}
        </div>
      ) : null}
      <div aria-live="polite" style={{ marginTop: 24 }}>
        {body}
      </div>
    </div>
  );
}

function Highlight({ text, query }: { text: string; query: string }) {
  const at = text.toLowerCase().indexOf(query.toLowerCase());
  if (at < 0 || !query) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </>
  );
}

function SearchSkeleton() {
  return (
    <div role="status" aria-label="Loading">
      <div className="feature">
        <div className="sk" style={{ aspectRatio: "16/9" }} />
        <div style={{ display: "grid", gap: 14 }}>
          <div className="sk" style={{ height: 44, width: "70%" }} />
          <div className="sk" style={{ height: 16, width: "40%" }} />
          <div className="sk" style={{ height: 48, width: 220, borderRadius: 999 }} />
        </div>
      </div>
    </div>
  );
}

/** No browse endpoint (DESIGN.md §10.3 item 6): idle shows what's live and your list. */
function Idle() {
  const { accessToken } = useAuth();
  const rooms = useLoad((signal) => listPublicRooms(signal), [accessToken], { enabled: Boolean(accessToken) });
  const list = useLoad((signal) => fetchWatchlist(signal), [accessToken], { enabled: Boolean(accessToken) });
  const movies = useMovies((rooms.data ?? []).map((r) => r.movieId));
  const live = rooms.data ?? [];
  const saved = list.data ?? [];
  if (!live.length && !saved.length) {
    return (
      <p className="meta" style={{ padding: "8px 0" }}>
        Type a title, a word from the description, or a genre.
      </p>
    );
  }
  return (
    <div className="home" style={{ marginTop: 16 }}>
      {live.length ? (
        <RailSection title="Showing now" link={{ href: "/rooms", label: "All rooms" }} wide>
          {live.map((r) => (
            <LiveTile key={r.id} roomId={r.id} movieId={r.movieId} title={titleOf(movies, r.movieId)} members={r.memberCount} />
          ))}
        </RailSection>
      ) : null}
      {saved.length ? (
        <RailSection title="Your list" link={{ href: "/watchlist", label: "Library" }}>
          {saved.map((w) => (
            <PosterTile key={w.movieId} film={{ id: w.movieId, title: w.title ?? "Saved film" }} />
          ))}
        </RailSection>
      ) : null}
    </div>
  );
}
