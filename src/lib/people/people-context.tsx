"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { fetchFriends, fetchIncomingRequests, fetchOutgoingRequests } from "@/lib/api/friends";
import { fetchProfile } from "@/lib/api/users";
import { useAuth } from "@/lib/auth/auth-context";
import { PEOPLE_CHANGED_EVENT, requestNotificationsRefresh } from "@/lib/notifications/notifications-context";
import type { FriendRequestRow, FriendRow, UserProfile } from "@/lib/types/domain";
import type { Person } from "@/components/ui/avatar";

/**
 * Names for user ids. The API has no public profile lookup (DESIGN.md §10.3
 * item 1), so names come from what the caller may already see: their own
 * profile, friends and pending requests. Anyone else is shown as "Guest";
 * ids are never shown.
 */
type PeopleValue = {
  me: UserProfile | null;
  meId: string | null;
  friends: FriendRow[];
  incoming: FriendRequestRow[];
  outgoing: FriendRequestRow[];
  ready: boolean;
  person: (userId: string | undefined | null) => Person;
  known: (userId: string | undefined | null) => boolean;
  refresh: () => Promise<void>;
  setMe: (profile: UserProfile) => void;
};

const PeopleContext = createContext<PeopleValue | null>(null);

const MAX_PAGES = 5;

async function allPages<T>(
  fetchPage: (cursor?: string, signal?: AbortSignal) => Promise<{ items: T[]; nextCursor: string | null }>,
  signal?: AbortSignal,
): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await fetchPage(cursor, signal);
    items.push(...page.items);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return items;
}

export function PeopleProvider({ children }: { children: ReactNode }) {
  const { accessToken } = useAuth();
  const signedIn = Boolean(accessToken);
  const [me, setMe] = useState<UserProfile | null>(null);
  const [friends, setFriends] = useState<FriendRow[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestRow[]>([]);
  const [outgoing, setOutgoing] = useState<FriendRequestRow[]>([]);
  const [ready, setReady] = useState(false);

  const load = useCallback(async (signal?: AbortSignal) => {
    const [profile, friendRows, inc, out] = await Promise.allSettled([
      fetchProfile(signal),
      allPages(fetchFriends, signal),
      allPages(fetchIncomingRequests, signal),
      allPages(fetchOutgoingRequests, signal),
    ]);
    if (signal?.aborted) return;
    if (profile.status === "fulfilled") setMe(profile.value);
    if (friendRows.status === "fulfilled") setFriends(friendRows.value);
    if (inc.status === "fulfilled") setIncoming(inc.value);
    if (out.status === "fulfilled") setOutgoing(out.value);
    setReady(true);
  }, []);

  useEffect(() => {
    if (!signedIn) {
      setMe(null);
      setFriends([]);
      setIncoming([]);
      setOutgoing([]);
      setReady(false);
      return;
    }
    const controller = new AbortController();
    // One load at a time; changes announced meanwhile cause one more load.
    let running: Promise<void> | null = null;
    let again = false;
    const run = () => {
      if (running) {
        again = true;
        return;
      }
      running = load(controller.signal)
        .catch(() => undefined)
        .finally(() => {
          running = null;
          if (again && !controller.signal.aborted) {
            again = false;
            run();
          }
        });
    };
    run();
    window.addEventListener(PEOPLE_CHANGED_EVENT, run);
    return () => {
      window.removeEventListener(PEOPLE_CHANGED_EVENT, run);
      controller.abort();
    };
  }, [signedIn, load]);

  const directory = useMemo(() => {
    const map = new Map<string, { name: string; avatarUrl?: string | null }>();
    for (const f of friends) map.set(f.userId, { name: f.displayName || f.username || "Friend" });
    for (const r of [...incoming, ...outgoing]) {
      const otherId = r.otherUser?.userId ?? (incoming.includes(r) ? r.fromUserId : r.toUserId);
      const name = r.otherUser?.displayName || r.otherUser?.username;
      if (otherId && name && !map.has(otherId)) map.set(otherId, { name });
    }
    const myId = me?.userId ?? me?.id;
    if (myId && me) map.set(myId, { name: me.displayName || me.username, avatarUrl: me.avatarUrl });
    return map;
  }, [friends, incoming, outgoing, me]);

  const value = useMemo<PeopleValue>(() => {
    const meId = me?.userId ?? me?.id ?? null;
    return {
      me,
      meId,
      friends,
      incoming,
      outgoing,
      ready,
      known: (userId) => Boolean(userId && directory.has(userId)),
      person: (userId) => {
        const hit = userId ? directory.get(userId) : undefined;
        return { id: userId ?? "unknown", name: hit?.name ?? "Guest", avatarUrl: hit?.avatarUrl };
      },
      // Friend actions change notifications too (request handled / accepted).
      refresh: () => {
        requestNotificationsRefresh();
        return load();
      },
      setMe,
    };
  }, [me, friends, incoming, outgoing, ready, directory, load]);

  return <PeopleContext.Provider value={value}>{children}</PeopleContext.Provider>;
}

export function usePeople(): PeopleValue {
  const ctx = useContext(PeopleContext);
  if (!ctx) throw new Error("usePeople must be used within PeopleProvider");
  return ctx;
}
