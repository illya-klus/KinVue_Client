"use client";

import { useCallback, useEffect, useRef, useState, type DependencyList } from "react";
import { describeError } from "@/lib/gateway/errors";

export type LoadState<T> = {
  data: T | undefined;
  error: string | null;
  loading: boolean;
  reload: () => void;
  setData: (update: T | ((current: T | undefined) => T)) => void;
};

/**
 * One loading/error/data pattern for every page. The request is aborted when
 * deps change or the component unmounts, and stale responses are dropped.
 */
export function useLoad<T>(
  load: (signal: AbortSignal) => Promise<T>,
  deps: DependencyList,
  options: { enabled?: boolean; fallbackError?: string } = {},
): LoadState<T> {
  const enabled = options.enabled ?? true;
  const fallback = options.fallbackError ?? "Couldn't load this.";
  const [data, setDataState] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [revision, setRevision] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    loadRef
      .current(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setDataState(value);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(describeError(err, fallback));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps are supplied by the caller
  }, [enabled, revision, fallback, ...deps]);

  const reload = useCallback(() => setRevision((r) => r + 1), []);
  const setData = useCallback((update: T | ((current: T | undefined) => T)) => {
    setDataState((current) =>
      typeof update === "function" ? (update as (c: T | undefined) => T)(current) : update,
    );
  }, []);

  return { data, error, loading, reload, setData };
}
