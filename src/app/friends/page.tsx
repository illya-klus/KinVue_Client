"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { PageTabs } from "@/components/layout/page-tabs";
import { PersonRow } from "@/components/people/person-row";
import { Icon } from "@/components/ui/icons";
import { LoadMore } from "@/components/ui/load-more";
import { EmptyState, Notice, RowSkeletons } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import {
  acceptFriendRequest,
  fetchFriends,
  fetchIncomingRequests,
  fetchOutgoingRequests,
  rejectFriendRequest,
} from "@/lib/api/friends";
import { describeError } from "@/lib/gateway/errors";
import { usePaged } from "@/lib/hooks/use-paged";
import { usePeople } from "@/lib/people/people-context";
import type { FriendRequestRow } from "@/lib/types/domain";

export default function FriendsPage() {
  return (
    <RequireAuth>
      <Suspense>
        <People />
      </Suspense>
    </RequireAuth>
  );
}

function People() {
  const tab = useSearchParams().get("tab") === "requests" ? "requests" : "friends";
  const { incoming, outgoing, friends } = usePeople();
  return (
    <div className="page" style={{ maxWidth: 820 }}>
      <h1 className="h1" style={{ marginBottom: 20 }}>
        People
      </h1>
      <PageTabs
        label="People"
        current={tab === "requests" ? "/friends?tab=requests" : "/friends"}
        tabs={[
          { href: "/friends", label: "Friends", count: friends.length || undefined },
          { href: "/friends?tab=requests", label: "Requests", count: incoming.length + outgoing.length || undefined },
          { href: "/users/search", label: "Find" },
        ]}
      />
      {tab === "requests" ? <Requests /> : <Friends />}
    </div>
  );
}

function Friends() {
  const page = usePaged(fetchFriends, "Couldn't load your friends.");
  if (page.error && !page.items) return <Retry message={page.error} onRetry={page.reset} />;
  if (!page.items) return <RowSkeletons label="Loading friends" />;
  if (!page.items.length) {
    return (
      <EmptyState
        title="No friends yet"
        action={
          <Link className="btn btn-primary" href="/users/search">
            Find people
          </Link>
        }
      />
    );
  }
  return (
    <>
      <ul className="list">
        {page.items.map((f) => {
          const name = f.displayName || f.username || "Friend";
          return (
            <PersonRow key={f.userId} id={f.userId} name={name} username={f.username}>
              <Link
                className="ibtn solid"
                href="/movies/search"
                aria-label={`Pick a film with ${name}`}
                data-tip="Watch together"
              >
                <Icon name="rooms" />
              </Link>
            </PersonRow>
          );
        })}
      </ul>
      <LoadMore page={page} />
    </>
  );
}

function Requests() {
  const toast = useToast();
  const people = usePeople();
  const incoming = usePaged(fetchIncomingRequests, "Couldn't load requests.");
  const outgoing = usePaged(fetchOutgoingRequests, "Couldn't load sent requests.");
  const [busy, setBusy] = useState<string | null>(null);

  async function resolve(request: FriendRequestRow, accept: boolean) {
    const name = request.otherUser?.displayName || request.otherUser?.username || "them";
    setBusy(request.id);
    try {
      await (accept ? acceptFriendRequest(request.id) : rejectFriendRequest(request.id));
      incoming.remove((r) => r.id !== request.id);
      toast(accept ? `You and ${name} are friends` : "Declined");
      void people.refresh();
    } catch (err) {
      toast(describeError(err, "That didn't work. Try again."), { error: true });
    } finally {
      setBusy(null);
    }
  }

  if ((incoming.error && !incoming.items) || (outgoing.error && !outgoing.items)) {
    return (
      <Retry
        message={incoming.error ?? outgoing.error ?? ""}
        onRetry={() => {
          incoming.reset();
          outgoing.reset();
        }}
      />
    );
  }
  if (!incoming.items || !outgoing.items) return <RowSkeletons label="Loading requests" />;
  if (!incoming.items.length && !outgoing.items.length) {
    return (
      <EmptyState title="No requests">
        Requests you send and receive show up here.
      </EmptyState>
    );
  }
  const nameOf = (r: FriendRequestRow) => r.otherUser?.displayName || r.otherUser?.username || "Someone";
  return (
    <>
      {incoming.items.length ? (
        <section aria-labelledby="in-h">
          <h2 id="in-h" className="h3" style={{ margin: "8px 0" }}>
            Received
          </h2>
          <ul className="list">
            {incoming.items.map((r) => (
              <PersonRow key={r.id} id={r.fromUserId} name={nameOf(r)} username={r.otherUser?.username}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy !== null}
                  onClick={() => void resolve(r, true)}
                >
                  Accept
                </button>
                <button
                  type="button"
                  className="ibtn solid"
                  aria-label={`Decline ${nameOf(r)}`}
                  data-tip="Decline"
                  disabled={busy !== null}
                  onClick={() => void resolve(r, false)}
                >
                  <Icon name="close" />
                </button>
              </PersonRow>
            ))}
          </ul>
          <LoadMore page={incoming} />
        </section>
      ) : null}
      {outgoing.items.length ? (
        <section aria-labelledby="out-h" style={{ marginTop: 24 }}>
          <h2 id="out-h" className="h3" style={{ margin: "8px 0" }}>
            Sent
          </h2>
          <ul className="list">
            {outgoing.items.map((r) => (
              <PersonRow key={r.id} id={r.toUserId} name={nameOf(r)} username={r.otherUser?.username}>
                <span className="pill warn">
                  <i />
                  Sent
                </span>
              </PersonRow>
            ))}
          </ul>
          <LoadMore page={outgoing} />
        </section>
      ) : null}
    </>
  );
}


function Retry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Notice
      tone="err"
      title={message}
      actions={
        <button type="button" className="btn btn-ghost btn-sm" onClick={onRetry}>
          <Icon name="retry" />
          Try again
        </button>
      }
    />
  );
}
