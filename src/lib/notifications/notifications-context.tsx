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
const POLL_MS = 60_000;

/** In-app notifications only (no device push). Polls while the tab is visible. */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { accessToken } = useAuth();
  const signedIn = Boolean(accessToken);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  const reload = useCallback(() => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;
    setLoading(true);
    listNotifications(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setItems(list);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(describeError(err, "Couldn't load notifications."));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!signedIn) {
      inFlight.current?.abort();
      setItems([]);
      setError(null);
      return;
    }
    reload();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && navigator.onLine) reload();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      inFlight.current?.abort();
    };
  }, [signedIn, reload]);

  const markRead = useCallback(async (id: string) => {
    await markNotificationRead(id);
    setItems((list) => list.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n)));
  }, []);

  const value = useMemo(
    () => ({ items, unread: items.filter((n) => !n.readAt).length, loading, error, reload, markRead }),
    [items, loading, error, reload, markRead],
  );
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications(): NotificationsValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error("useNotifications must be used within NotificationsProvider");
  return ctx;
}
