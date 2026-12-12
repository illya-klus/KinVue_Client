"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { acceptFriendRequest, rejectFriendRequest } from "@/lib/api/friends";
import { payloadField, type NotificationItem } from "@/lib/api/notifications";
import { describeError } from "@/lib/gateway/errors";
import { relativeTime } from "@/lib/format";
import { useNotifications } from "@/lib/notifications/notifications-context";
import { usePeople } from "@/lib/people/people-context";
import { Avatar } from "@/components/ui/avatar";
import { Icon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";

/** Bell popover body: in-app only, names instead of ids, inline actions. */
export function NotificationsPanel({ onNavigate }: { onNavigate: () => void }) {
  const { items, loading, error, reload, markRead } = useNotifications();
  const { person, known, incoming, refresh } = usePeople();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  async function act(id: string, work: () => Promise<unknown>, done: string) {
    setBusy(id);
    try {
      await work();
      toast(done);
    } catch (err) {
      toast(describeError(err, "That didn't work. Try again."), { error: true });
    } finally {
      setBusy(null);
    }
  }

  function row(item: NotificationItem) {
    const from = payloadField(item, "fromUserId");
    const who = known(from) ? person(from).name : null;
    let text: ReactNode = "Notification";
    let actions: ReactNode = null;
    if (item.type === "ROOM_INVITED") {
      const roomId = payloadField(item, "roomId");
      text = who ? (
        <>
          <b>{who}</b> saved you a seat
        </>
      ) : (
        <>
          <b>Room invite</b> · someone saved you a seat
        </>
      );
      if (roomId)
        actions = (
          <Link
            className="btn btn-primary btn-sm"
            href={`/rooms/${roomId}`}
            onClick={() => {
              if (!item.readAt) void markRead(item.id).catch(() => undefined);
              onNavigate();
            }}
          >
            Join
          </Link>
        );
    } else if (item.type === "FRIEND_REQUEST_CREATED") {
      text = who ? (
        <>
          <b>{who}</b> wants to be friends
        </>
      ) : (
        <>
          <b>Friend request</b> · someone wants to be friends
        </>
      );
      const request = incoming.find((r) => r.fromUserId === from);
      if (request)
        actions = (
          <>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy !== null}
              onClick={() =>
                void act(
                  item.id,
                  async () => {
                    await acceptFriendRequest(request.id);
                    await markRead(item.id).catch(() => undefined);
                    await refresh();
                  },
                  who ? `You and ${who} are friends` : "Request accepted",
                )
              }
            >
              Accept
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy !== null}
              onClick={() =>
                void act(
                  item.id,
                  async () => {
                    await rejectFriendRequest(request.id);
                    await markRead(item.id).catch(() => undefined);
                    await refresh();
                  },
                  "Declined",
                )
              }
            >
              Decline
            </button>
          </>
        );
    } else if (item.type === "FRIEND_REQUEST_ACCEPTED") {
      text = who ? (
        <>
          <b>{who}</b> accepted your request
        </>
      ) : (
        <>
          <b>Friend request accepted</b>
        </>
      );
    }
    const markButton = !item.readAt ? (
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        disabled={busy !== null}
        onClick={() => void act(item.id, () => markRead(item.id), "Marked read")}
      >
        Mark read
      </button>
    ) : null;
    return (
      <div key={item.id} className={`nt${item.readAt ? "" : " unread"}`}>
        {who && from ? (
          <Avatar person={person(from)} />
        ) : (
          <span className="ico" aria-hidden="true">
            <Icon name={item.type === "ROOM_INVITED" ? "rooms" : "people"} />
          </span>
        )}
        <p>
          {text}{" "}
          <span className="micro" style={{ color: "var(--text-3)" }}>
            {relativeTime(item.createdAt)}
          </span>
        </p>
        {actions || markButton ? (
          <div className="acts">
            {actions}
            {markButton}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <>
      <h2>Notifications</h2>
      <p className="micro" style={{ margin: "0 10px 8px", color: "var(--text-3)" }}>
        In KinVue only, no push.
      </p>
      {error ? (
        <div className="notice err" role="alert" style={{ margin: 6 }}>
          <Icon name="alert" />
          <div>
            <b>{error}</b>
            <div className="acts">
              <button type="button" className="btn btn-ghost btn-sm" onClick={reload}>
                <Icon name="retry" />
                Try again
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {!items.length && !error ? (
        <p className="meta" style={{ padding: "16px 10px" }}>
          {loading ? "Loading…" : "Nothing yet. Room invites and friend requests show up here."}
        </p>
      ) : null}
      {items.map(row)}
    </>
  );
}
