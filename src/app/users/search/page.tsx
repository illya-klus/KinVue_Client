"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { PageTabs } from "@/components/layout/page-tabs";
import { PersonRow } from "@/components/people/person-row";
import { Icon } from "@/components/ui/icons";
import { LoadMore } from "@/components/ui/load-more";
import { EmptyState, Notice, RowSkeletons } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { acceptFriendRequest, sendFriendRequest } from "@/lib/api/friends";
import { searchUsers } from "@/lib/api/users";
import { describeError } from "@/lib/gateway/errors";
import { usePeople } from "@/lib/people/people-context";
import type { UserSearchHit } from "@/lib/types/domain";

export default function UserSearchPage() {
  return (
    <RequireAuth>
      <Find />
    </RequireAuth>
  );
}

function Find() {
  const toast = useToast();
  const people = usePeople();
  const [input, setInput] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [hits, setHits] = useState<UserSearchHit[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [sent, setSent] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  useEffect(() => inputRef.current?.focus(), []);

  async function load(query: string, from?: string) {
    const mine = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const data = await searchUsers(query, from);
      if (mine !== seq.current) return;
      setHits((current) => (from ? [...(current ?? []), ...data.items] : data.items));
      setCursor(data.nextCursor ?? null);
    } catch (err) {
      if (mine === seq.current) setError(describeError(err, "People search isn't responding."));
    } finally {
      if (mine === seq.current) setLoading(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const query = input.trim();
    if (query.length < 2) {
      setFieldError("At least 2 characters");
      inputRef.current?.focus();
      return;
    }
    setFieldError(null);
    setSubmitted(query);
    setHits(null);
    void load(query);
  }

  async function add(hit: UserSearchHit) {
    setBusy(hit.userId);
    try {
      await sendFriendRequest(hit.userId);
      setSent((s) => new Set(s).add(hit.userId));
      toast(`Request sent to ${hit.displayName || hit.username}`);
      void people.refresh();
    } catch (err) {
      toast(describeError(err, "Couldn't send the request."), { error: true });
    } finally {
      setBusy(null);
    }
  }

  async function accept(requestId: string, name: string) {
    setBusy(requestId);
    try {
      await acceptFriendRequest(requestId);
      toast(`You and ${name} are friends`);
      await people.refresh();
    } catch (err) {
      toast(describeError(err, "That didn't work. Try again."), { error: true });
    } finally {
      setBusy(null);
    }
  }

  function action(hit: UserSearchHit) {
    const name = hit.displayName || hit.username;
    if (hit.userId === people.meId) return <span className="pill"><i />You</span>;
    if (people.friends.some((f) => f.userId === hit.userId))
      return (
        <span className="pill ok">
          <i />
          Friend
        </span>
      );
    const incoming = people.incoming.find((r) => r.fromUserId === hit.userId);
    if (incoming)
      return (
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={busy !== null}
          onClick={() => void accept(incoming.id, name)}
        >
          Accept
        </button>
      );
    if (sent.has(hit.userId) || people.outgoing.some((r) => r.toUserId === hit.userId))
      return (
        <span className="pill warn">
          <i />
          Sent
        </span>
      );
    return (
      <button
        type="button"
        className="ibtn solid"
        aria-label={`Add ${name}`}
        data-tip="Add friend"
        disabled={busy !== null}
        onClick={() => void add(hit)}
      >
        <Icon name="plus" />
      </button>
    );
  }

  return (
    <div className="page" style={{ maxWidth: 820 }}>
      <h1 className="h1" style={{ marginBottom: 20 }}>
        People
      </h1>
      <PageTabs
        label="People"
        current="/users/search"
        tabs={[
          { href: "/friends", label: "Friends" },
          { href: "/friends?tab=requests", label: "Requests" },
          { href: "/users/search", label: "Find" },
        ]}
      />
      <form role="search" onSubmit={onSubmit} noValidate style={{ display: "flex", gap: 8, marginBottom: 6 }}>
        <label htmlFor="uq" className="sr">
          Name or username
        </label>
        <input
          ref={inputRef}
          id="uq"
          className="input"
          placeholder="Name or username"
          autoComplete="off"
          maxLength={100}
          aria-invalid={fieldError ? true : undefined}
          aria-describedby={fieldError ? "uq-err" : undefined}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button type="submit" className="ibtn solid" style={{ width: 52, height: 52, flex: "none" }} aria-label="Search people">
          <Icon name="search" />
        </button>
      </form>
      {fieldError ? (
        <p className="error" id="uq-err" role="alert">
          <Icon name="alert" />
          {fieldError}
        </p>
      ) : null}
      <div aria-live="polite" style={{ marginTop: 12 }}>
        {error && !hits ? (
          <Notice
            tone="err"
            title={error}
            actions={
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => void load(submitted)}>
                <Icon name="retry" />
                Try again
              </button>
            }
          />
        ) : loading && !hits ? (
          <RowSkeletons label="Searching" />
        ) : hits && !hits.length ? (
          <EmptyState title={`No one called “${submitted}”`} />
        ) : hits ? (
          <>
            <ul className="list">
              {hits.map((hit) => (
                <PersonRow key={hit.userId} id={hit.userId} name={hit.displayName || hit.username} username={hit.username}>
                  {action(hit)}
                </PersonRow>
              ))}
            </ul>
            <LoadMore
              page={{
                hasMore: Boolean(cursor),
                loading,
                error: hits.length ? error : null,
                more: () => cursor && load(submitted, cursor),
              }}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}
