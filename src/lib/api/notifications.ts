import { gatewayFetch } from "@/lib/gateway/client";

export type NotificationType =
  | "ROOM_INVITED"
  | "FRIEND_REQUEST_CREATED"
  | "FRIEND_REQUEST_ACCEPTED"
  | (string & {});

export type NotificationItem = {
  id: string;
  type: NotificationType;
  payload: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
};

export function listNotifications(signal?: AbortSignal) {
  return gatewayFetch<{ items: NotificationItem[] }>("/api/notifications", { signal }).then(
    (data) => data.items ?? [],
  );
}

export function markNotificationRead(id: string) {
  return gatewayFetch(`/api/notifications/${encodeURIComponent(id)}/read`, { method: "POST" });
}

/** Payload fields can sit at the top level or under `payload` (both seen in the API). */
export function payloadField(item: NotificationItem, key: string): string | undefined {
  const top = item.payload?.[key];
  if (typeof top === "string") return top;
  const nested = (item.payload?.payload as Record<string, unknown> | undefined)?.[key];
  return typeof nested === "string" ? nested : undefined;
}
