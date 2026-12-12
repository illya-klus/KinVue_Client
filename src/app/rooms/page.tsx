"use client";

import Link from "next/link";
import { RequireAuth } from "@/components/auth/require-auth";
import { Icon } from "@/components/ui/icons";
import { EmptyState, Notice, StillSkeletons } from "@/components/ui/states";
import { LiveTile } from "@/components/ui/tiles";
import { listPublicRooms } from "@/lib/api/rooms";
import { useLoad } from "@/lib/hooks/use-load";
import { titleOf, useMovies } from "@/lib/hooks/use-movies";

export default function RoomsPage() {
  return (
    <RequireAuth>
      <Rooms />
    </RequireAuth>
  );
}

function Rooms() {
  const rooms = useLoad((signal) => listPublicRooms(signal), [], { fallbackError: "Couldn't load rooms." });
  const list = rooms.data ?? [];
  const movies = useMovies(list.map((r) => r.movieId));
  return (
    <div className="page">
      <div className="ph">
        <h1 className="h1">Live now</h1>
        <Link className="btn btn-primary" href="/movies/search">
          <Icon name="plus" />
          New room
        </Link>
      </div>
      {rooms.error ? (
        <Notice
          tone="err"
          title={rooms.error}
          actions={
            <button type="button" className="btn btn-ghost btn-sm" onClick={rooms.reload}>
              <Icon name="retry" />
              Try again
            </button>
          }
        />
      ) : rooms.loading && !rooms.data ? (
        <StillSkeletons label="Loading rooms" />
      ) : list.length ? (
        <ul className="grid live-grid">
          {list.map((r) => (
            <LiveTile key={r.id} roomId={r.id} movieId={r.movieId} title={titleOf(movies, r.movieId)} members={r.memberCount} />
          ))}
        </ul>
      ) : (
        <EmptyState
          title="No rooms live"
          action={
            <Link className="btn btn-primary" href="/movies/search">
              Find a film
            </Link>
          }
        >
          Open one from any film.
        </EmptyState>
      )}
    </div>
  );
}
