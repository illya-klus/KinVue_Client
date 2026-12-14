"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { listNotifications, markNotificationRead, type NotificationItem } from "@/lib/api/notifications";
import { useAuth } from "@/lib/auth/auth-context";
import { describeError } from "@/lib/gateway/errors";

type NotificationsValue = {
  items: NotificationItem[];
  unread: number;
  loading: boolean;
  error: string | null;
  reload: () => void;
  markRead: (id: string) => Promise<void>;
};

const NotificationsContext = createContext<NotificationsValue | null>(null);
const POLL_MS = 10_000;
const MAX_BACKOFF_MS = 60_000;
/** Focus/visibility within this gap after a fetch does not fetch again. */
const MIN_GAP_MS = 2_000;
const REFRESH_EVENT = "kinvue:notifications-refresh";
/** People (friends, requests, names) changed: PeopleProvider refetches once. */
export const PEOPLE_CHANGED_EVENT = "kinvue:people-changed";
/** Server notification types that mean the friends/requests lists changed. */
const PEOPLE_TYPES = new Set(["FRIEND_REQUEST_CREATED", "FRIEND_REQUEST_ACCEPTED", "ROOM_INVITED"]);

/**
 * Ask the bell to refetch now, e.g. after a friend action. Providers higher in
 * the tree (People) cannot use the notifications context, so this is an event.
 */
export function requestNotificationsRefresh() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(REFRESH_EVENT));
}

/**
 * In-app notifications only (no device push). Polls every 10 s while the tab is
 * visible and online, never while hidden; refetches on return, focus and after
 * actions. One request at a time; failures back off up to 60 s.
 */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { accessToken } = useAuth();
  const signedIn = Boolean(accessToken);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadTotal, setUnreadTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef<AbortController | null>(null);
  const again = useRef(false);
  const lastStart = useRef(0);
  const failures = useRef(0);
  const seen = useRef<Set<string> | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const reload = useCallback(() => {
    if (inFlight.current) {
      // Coalesce: one follow-up fetch after the current one, never a pile-up.
      again.current = true;
      return;
    }
    const controller = new AbortController();
    inFlight.current = controller;
    again.current = false;
    lastStart.current = Date.now();
    setLoading(true);
    listNotifications(controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        // N1: a request or invite that arrives by polling needs fresh
        // incoming/friends (Accept buttons, sender names). The first page is
        // covered by PeopleProvider's own initial load.
        const known = seen.current;
        if (known && page.items.some((n) => !known.has(n.id) && PEOPLE_TYPES.has(n.type)))
          window.dispatchEvent(new Event(PEOPLE_CHANGED_EVENT));
        seen.current = new Set(page.items.map((n) => n.id));
        setItems(page.items);
        setUnreadTotal(page.unreadCount);
        setError(null);
        failures.current = 0;
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        failures.current += 1;
        setError(describeError(err, "Couldn't load notifications."));
      })
      .finally(() => {
        if (controller.signal.aborted) return;
        inFlight.current = null;
        setLoading(false);
        if (again.current) reload();
      });
  }, []);

  useEffect(() => {
    const stop = () => {
      inFlight.current?.abort();
      inFlight.current = null;
      again.current = false;
    };
    if (!signedIn) {
      stop();
      seen.current = null;
      setItems([]);
      setUnreadTotal(null);
      setError(null);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const active = () => document.visibilityState === "visible" && navigator.onLine;
    const schedule = () => {
      clearTimeout(timer);
      if (!active()) return; // hidden or offline: no polling until it comes back
      const delay = Math.min(POLL_MS * 2 ** failures.current, MAX_BACKOFF_MS);
      timer = setTimeout(() => {
        reload();
        schedule();
      }, delay);
    };
    const wake = () => {
      if (active() && Date.now() - lastStart.current >= MIN_GAP_MS) reload();
      schedule();
    };
    const onAction = () => {
      reload();
      schedule();
    };
    reload();
    schedule();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);
    window.addEventListener(REFRESH_EVENT, onAction);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      window.removeEventListener(REFRESH_EVENT, onAction);
      stop();
    };
  }, [signedIn, reload]);

  const markRead = useCallback(async (id: string) => {
    await markNotificationRead(id);
    const wasUnread = itemsRef.current.some((n) => n.id === id && !n.readAt);
    setItems((list) => list.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)));
    if (wasUnread) setUnreadTotal((total) => (total === null ? null : Math.max(0, total - 1)));
  }, []);

  const value = useMemo(
    () => ({
      items,
      unread: unreadTotal ?? items.filter((n) => !n.readAt).length,
      loading,
      error,
      reload,
      markRead,
    }),
    [items, unreadTotal, loading, error, reload, markRead],
  );
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications(): NotificationsValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error("useNotifications must be used within NotificationsProvider");
  return ctx;
}
