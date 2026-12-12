import { gatewayFetch } from "@/lib/gateway/client";
import type { FriendRequestRow, FriendRow } from "@/lib/types/domain";

export type Page<T> = { items: T[]; nextCursor: string | null };

function fetchPage<T>(path: string, cursor?: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ limit: "20" });
  if (cursor) params.set("cursor", cursor);
  return gatewayFetch<Page<T>>(`${path}?${params}`, { signal });
}

export function fetchFriends(cursor?: string, signal?: AbortSignal) {
  return fetchPage<FriendRow>("/api/friends", cursor, signal);
}

export function fetchIncomingRequests(cursor?: string, signal?: AbortSignal) {
  return fetchPage<FriendRequestRow>("/api/friend-requests/incoming", cursor, signal);
}

export function fetchOutgoingRequests(cursor?: string, signal?: AbortSignal) {
  return fetchPage<FriendRequestRow>("/api/friend-requests/outgoing", cursor, signal);
}

export function sendFriendRequest(targetUserId: string) {
  return gatewayFetch("/api/friend-requests", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ targetUserId }),
  });
}

export function acceptFriendRequest(id: string) {
  return gatewayFetch(`/api/friend-requests/${id}/accept`, { method: "POST" });
}

export function rejectFriendRequest(id: string) {
  return gatewayFetch(`/api/friend-requests/${id}/reject`, { method: "POST" });
}
