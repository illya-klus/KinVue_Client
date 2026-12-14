import { gatewayFetch } from "@/lib/gateway/client";
import type {
  CreateMoviePayload,
  MovieSearchResponse,
  SchedulePublishPayload,
} from "./movies.types";
import type {
  MediaAccessResponse,
  MovieSummary,
  WatchlistItem,
} from "@/lib/types/domain";

export type {
  CreateMoviePayload,
  SchedulePublishPayload,
} from "./movies.types";

export function searchMovies(
  q: string,
  options: { genre?: string; limit?: number; offset?: number; signal?: AbortSignal } = {},
) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (options.genre) params.set("genre", options.genre);
  params.set("limit", String(options.limit ?? 20));
  params.set("offset", String(options.offset ?? 0));
  return gatewayFetch<MovieSearchResponse>(
    `/api/movies/search?${params.toString()}`,
    { signal: options.signal },
    { auth: false },
  );
}

export function fetchMovie(movieId: string, signal?: AbortSignal) {
  return gatewayFetch<MovieSummary>(
    `/api/movies/${encodeURIComponent(movieId)}`,
    { signal },
    { auth: false },
  );
}

export function fetchAdminMovie(movieId: string, signal?: AbortSignal) {
  return gatewayFetch<MovieSummary>(`/api/admin/movies/${encodeURIComponent(movieId)}`, { signal });
}

export function fetchWatchlist(signal?: AbortSignal) {
  return gatewayFetch<{ items?: WatchlistItem[] } | WatchlistItem[]>(
    "/api/watchlist",
    { signal },
  ).then((data) => (Array.isArray(data) ? data : (data.items ?? [])));
}

export function addToWatchlist(movieId: string) {
  return gatewayFetch(`/api/movies/${movieId}/watchlist`, { method: "POST" });
}

export function removeFromWatchlist(movieId: string) {
  return gatewayFetch(`/api/movies/${movieId}/watchlist`, { method: "DELETE" });
}

export function createMovie(body: CreateMoviePayload) {
  return gatewayFetch<MovieSummary>("/api/admin/movies", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function updateMovie(
  movieId: string,
  body: Partial<CreateMoviePayload>,
) {
  return gatewayFetch<MovieSummary>(`/api/admin/movies/${movieId}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function publishMovie(movieId: string) {
  return gatewayFetch<
    MovieSummary & {
      message?: string;
      catalogSaved: boolean;
      searchIndex: "QUEUED" | "PENDING";
    }
  >(`/api/admin/movies/${movieId}/publish`, { method: "POST" });
}

export function scheduleMovie(movieId: string, body: SchedulePublishPayload) {
  return gatewayFetch<MovieSummary>(`/api/admin/movies/${movieId}/schedule`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function requestMediaAccess(movieId: string) {
  return gatewayFetch<MediaAccessResponse>(
    `/api/movies/${movieId}/media-access`,
    {
      method: "POST",
    },
  );
}
