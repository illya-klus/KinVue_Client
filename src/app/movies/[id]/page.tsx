"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { HlsPlayer } from "@/components/media/hls-player";
import { StartRoomSheet } from "@/components/movies/start-room-sheet";
import { Art } from "@/components/ui/art";
import { Icon } from "@/components/ui/icons";
import { EmptyState, Notice } from "@/components/ui/states";
import { FillBar } from "@/components/ui/tiles";
import { useToast } from "@/components/ui/toast";
import { addToWatchlist, fetchMovie, fetchWatchlist, removeFromWatchlist } from "@/lib/api/movies";
import { listPublicRooms } from "@/lib/api/rooms";
import { useAuth } from "@/lib/auth/auth-context";
import { describeError } from "@/lib/gateway/errors";
import { runtime } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";

export default function MovieRoute() {
  return (
    <Suspense>
      <Movie />
    </Suspense>
  );
}

function Movie() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const toast = useToast();
  const { accessToken, isAdmin } = useAuth();
  const signedIn = Boolean(accessToken);
  const movie = useLoad((signal) => fetchMovie(id, signal), [id], { fallbackError: "Couldn't load this film." });
  const saved = useLoad(
    (signal) => fetchWatchlist(signal).then((items) => items.some((w) => w.movieId === id)),
    [id, signedIn],
    { enabled: signedIn },
  );
  const rooms = useLoad((signal) => listPublicRooms(signal), [signedIn], { enabled: signedIn });
  const [sheet, setSheet] = useState(false);
  const [solo, setSolo] = useState(false);
  const [saving, setSaving] = useState(false);

  // `?start=1` (from a tile's Watch together) opens the sheet once.
  useEffect(() => {
    if (params.get("start") && movie.data) {
      if (signedIn) setSheet(true);
      router.replace(pathname, { scroll: false });
    }
  }, [params, movie.data, signedIn, router, pathname]);

  const loginHref = `/login?returnTo=${encodeURIComponent(pathname)}`;

  if (movie.error) {
    return (
      <div className="page">
        <EmptyState
          title="This film isn't available"
          action={
            <>
              <button type="button" className="btn btn-ghost" onClick={movie.reload}>
                <Icon name="retry" />
                Try again
              </button>
              <Link className="btn btn-primary" href="/movies/search">
                Find a film
              </Link>
            </>
          }
        >
          {movie.error}
        </EmptyState>
      </div>
    );
  }
  if (!movie.data) {
    return (
      <div className="page movie" role="status" aria-label="Loading film">
        <section className="mgrid">
          <div className="sk" style={{ aspectRatio: "16/9" }} />
          <div style={{ display: "grid", gap: 14, alignContent: "start" }}>
            <div className="sk" style={{ height: 56, width: "80%" }} />
            <div className="sk" style={{ height: 16, width: "40%" }} />
            <div className="sk" style={{ height: 80 }} />
          </div>
        </section>
      </div>
    );
  }

  const film = movie.data;
  const title = film.title;
  const meta = [runtime(film.durationSeconds), (film.genres ?? []).join(", ")].filter(Boolean).join(" · ");
  const live = (rooms.data ?? []).filter((r) => r.movieId === id);
  const isSaved = Boolean(saved.data);

  async function toggleSave() {
    setSaving(true);
    try {
      if (isSaved) await removeFromWatchlist(id);
      else await addToWatchlist(id);
      saved.setData(!isSaved);
      toast(isSaved ? "Removed" : "Saved");
    } catch (err) {
      toast(describeError(err, "Couldn't update your library."), { error: true });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="page movie">
      <Link href="/movies/search" className="ibtn solid mback" aria-label="Back to search" data-tip="Back">
        <Icon name="back" />
      </Link>
      <section className="mgrid">
        <div className="mframe">
          <Art id={id} title={title} kind="still" card={false} />
        </div>
        <div className="copy">
          <h1 className="display" style={{ fontSize: "clamp(40px,4.4vw,72px)" }}>
            {title}
          </h1>
          {meta ? <p className="meta">{meta}</p> : null}
          {film.description ? <p className="desc">{film.description}</p> : null}
          {signedIn ? (
            <div className="acts">
              <button type="button" className="btn btn-primary btn-lg" onClick={() => setSheet(true)}>
                <Icon name="rooms" />
                Watch together
              </button>
              <button
                type="button"
                className="ibtn solid"
                aria-label="Watch alone"
                aria-pressed={solo}
                data-tip="Watch alone"
                onClick={() => setSolo((v) => !v)}
              >
                <Icon name="play" />
              </button>
              <button
                type="button"
                className="ibtn solid"
                aria-pressed={isSaved}
                aria-label={isSaved ? "Saved to library" : "Save to library"}
                data-tip={isSaved ? "Saved" : "Save"}
                disabled={saving || saved.loading}
                onClick={() => void toggleSave()}
              >
                <Icon name={isSaved ? "saved" : "bookmark"} />
              </button>
              {isAdmin ? (
                <Link className="btn btn-ghost btn-sm" href={`/admin/movies/${id}/edit`}>
                  Edit
                </Link>
              ) : null}
            </div>
          ) : (
            <div className="acts">
              <Link className="btn btn-primary btn-lg" href={loginHref}>
                Sign in to watch
              </Link>
            </div>
          )}
          {saved.error ? <Notice tone="warn" title="Couldn't check your library" /> : null}
          {live.map((r) => (
            <div key={r.id} className="livebar">
              <span className="livedot">Live</span>
              {typeof r.memberCount === "number" ? (
                <>
                  <FillBar count={r.memberCount} />
                  <span className="micro">{r.memberCount}/20</span>
                </>
              ) : null}
              <Link className="btn btn-ghost btn-sm" href={`/rooms/${r.id}`}>
                Join
              </Link>
            </div>
          ))}
          {solo && signedIn ? <HlsPlayer movieId={id} /> : null}
        </div>
      </section>
      {sheet ? (
        <StartRoomSheet
          movie={{ id, title, durationSeconds: film.durationSeconds }}
          onClose={() => setSheet(false)}
        />
      ) : null}
    </div>
  );
}
