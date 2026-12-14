"use client";

import Link from "next/link";
import { useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { PageTabs } from "@/components/layout/page-tabs";
import { Icon } from "@/components/ui/icons";
import { EmptyState, Notice, PosterSkeletons } from "@/components/ui/states";
import { PosterTile } from "@/components/ui/tiles";
import { useToast } from "@/components/ui/toast";
import { fetchWatchlist, removeFromWatchlist } from "@/lib/api/movies";
import { describeError } from "@/lib/gateway/errors";
import { useLoad } from "@/lib/hooks/use-load";

export default function WatchlistPage() {
  return (
    <RequireAuth>
      <Saved />
    </RequireAuth>
  );
}

const LIBRARY_TABS = [
  { href: "/watchlist", label: "Saved" },
  { href: "/scheduled", label: "Planned" },
];

function Saved() {
  const toast = useToast();
  const list = useLoad((signal) => fetchWatchlist(signal), [], { fallbackError: "Couldn't load your library." });
  const [removing, setRemoving] = useState<string | null>(null);
  const items = list.data ?? [];

  async function remove(movieId: string, title: string) {
    setRemoving(movieId);
    try {
      await removeFromWatchlist(movieId);
      list.setData((current) => (current ?? []).filter((w) => w.movieId !== movieId));
      toast(`Removed ${title}`);
    } catch (err) {
      toast(describeError(err, "Couldn't remove it."), { error: true });
    } finally {
      setRemoving(null);
    }
  }

  return (
    <div className="page">
      <h1 className="h1" style={{ marginBottom: 20 }}>
        Library
      </h1>
      <PageTabs
        label="Library"
        current="/watchlist"
        tabs={LIBRARY_TABS.map((t) => (t.href === "/watchlist" && list.data ? { ...t, count: items.length } : t))}
      />
      {list.error ? (
        <Notice
          tone="err"
          title={list.error}
          actions={
            <button type="button" className="btn btn-ghost btn-sm" onClick={list.reload}>
              <Icon name="retry" />
              Try again
            </button>
          }
        />
      ) : list.loading && !list.data ? (
        <PosterSkeletons label="Loading your library" />
      ) : items.length ? (
        <ul className="grid">
          {items.map((w) => {
            const title = w.title ?? "Saved film";
            return (
              <PosterTile
                key={w.movieId}
                film={{ id: w.movieId, title }}
                corner={
                  <button
                    type="button"
                    className="ibtn solid"
                    aria-label={`Remove ${title}`}
                    data-tip="Remove"
                    disabled={removing === w.movieId}
                    onClick={() => void remove(w.movieId, title)}
                  >
                    <Icon name="close" />
                  </button>
                }
              />
            );
          })}
        </ul>
      ) : (
        <EmptyState
          title="Nothing saved yet"
          action={
            <Link className="btn btn-primary" href="/movies/search">
              Find a film
            </Link>
          }
        />
      )}
    </div>
  );
}
