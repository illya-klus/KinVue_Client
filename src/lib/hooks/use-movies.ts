"use client";

import { useEffect, useMemo, useState } from "react";
import { fetchMovie } from "@/lib/api/movies";
import type { MovieSummary } from "@/lib/types/domain";

/**
 * Film details for ids that come without a title (public rooms, scheduled
 * nights, invites). The API has no batch endpoint (DESIGN.md §10.3 item 3),
 * so this reads `GET /api/movies/:id` once per id per page load and caches it.
 */
const cache = new Map<string, Promise<MovieSummary | null>>();

function load(id: string) {
  let hit = cache.get(id);
  if (!hit) {
    hit = fetchMovie(id).catch(() => {
      cache.delete(id);
      return null;
    });
    cache.set(id, hit);
  }
  return hit;
}

export function useMovies(ids: (string | undefined | null)[]): Map<string, MovieSummary> {
  const key = Array.from(new Set(ids.filter((id): id is string => Boolean(id)))).sort().join(",");
  const [movies, setMovies] = useState<Map<string, MovieSummary>>(() => new Map());

  useEffect(() => {
    if (!key) return;
    let alive = true;
    const list = key.split(",");
    void Promise.all(list.map((id) => load(id).then((m) => [id, m] as const))).then((pairs) => {
      if (!alive) return;
      setMovies((current) => {
        const next = new Map(current);
        for (const [id, movie] of pairs) if (movie) next.set(id, movie);
        return next;
      });
    });
    return () => {
      alive = false;
    };
  }, [key]);

  return useMemo(() => movies, [movies]);
}

/** Title for display; never the id. */
export function titleOf(movies: Map<string, MovieSummary>, id: string, fallback = "A film"): string {
  return movies.get(id)?.title ?? fallback;
}
