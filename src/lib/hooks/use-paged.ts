"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { describeError } from "@/lib/gateway/errors";

type PageFn<T> = (cursor?: string, signal?: AbortSignal) => Promise<{ items: T[]; nextCursor?: string | null }>;

/** Cursor pagination: first page on mount, `more()` appends, `reset()` reloads from the top. */
export function usePaged<T>(fetchPage: PageFn<T>, fallbackError: string) {
  const [items, setItems] = useState<T[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;
  const controller = useRef<AbortController | null>(null);

  const run = useCallback(
    (from?: string) => {
      controller.current?.abort();
      const c = new AbortController();
      controller.current = c;
      setLoading(true);
      setError(null);
      fetchRef
        .current(from, c.signal)
        .then((page) => {
          if (c.signal.aborted) return;
          setItems((current) => (from ? [...(current ?? []), ...page.items] : page.items));
          setCursor(page.nextCursor ?? null);
        })
        .catch((err: unknown) => {
          if (!c.signal.aborted) setError(describeError(err, fallbackError));
        })
        .finally(() => {
          if (!c.signal.aborted) setLoading(false);
        });
    },
    [fallbackError],
  );

  useEffect(() => {
    run();
    return () => controller.current?.abort();
  }, [run]);

  return {
    items,
    loading,
    error,
    hasMore: Boolean(cursor),
    more: () => cursor && run(cursor),
    reset: () => run(),
    remove: (keep: (item: T) => boolean) => setItems((current) => (current ?? []).filter(keep)),
  };
}
