"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Mark } from "@/components/brand/logo";
import { Hall } from "@/components/ui/hall";
import { EmptyState, Notice } from "@/components/ui/states";
import { acceptRoomInvite } from "@/lib/api/rooms";
import { useAuth } from "@/lib/auth/auth-context";
import { describeError, GatewayError } from "@/lib/gateway/errors";

/**
 * Invite link `/invite/:roomId#token=…`. The token stays in the fragment (never
 * sent to a server log); it is redeemed only when the person taps Take your seat.
 * No invite preview endpoint exists (DESIGN.md §10.3 item 7), so the film and
 * host are not named before redemption.
 */
export default function InvitePage() {
  const { roomId } = useParams<{ roomId: string }>();
  const router = useRouter();
  const { accessToken, isReady } = useAuth();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [expired, setExpired] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.hash.slice(1)).get("token"));
  }, []);

  if (token === undefined || !isReady) return <div className="page" role="status" aria-label="Loading invite" />;

  if (!token || expired) {
    return (
      <div className="page">
        <EmptyState
          title={token ? "This invite link has expired" : "This invite link is incomplete"}
          action={
            <Link className="btn btn-ghost" href="/">
              Home
            </Link>
          }
        >
          Ask the host for a new one.
        </EmptyState>
      </div>
    );
  }

  const returnTo = `/invite/${encodeURIComponent(roomId)}#token=${encodeURIComponent(token)}`;

  async function take() {
    setBusy(true);
    setError(null);
    try {
      await acceptRoomInvite(roomId, token!);
      router.replace(`/rooms/${roomId}`);
    } catch (err) {
      if (err instanceof GatewayError && (err.status === 403 || err.status === 404)) setExpired(true);
      else if (err instanceof GatewayError && err.status === 409) setError("This room is full. 20 of 20 seats are taken.");
      else setError(describeError(err, "Couldn't join the room."));
      setBusy(false);
    }
  }

  return (
    <section className="lhero invite">
      <Hall kind="full" />
      <div className="copy">
        <Link className="mark" href="/" aria-label="KinVue" style={{ width: 36, marginBottom: 8 }}>
          <Mark />
        </Link>
        <p className="meta">Someone saved you a seat</p>
        <h1 className="display">Watch together</h1>
        <ul className="row" aria-label="Your seat">
          <li className="seat yours">
            <span className="chair">You</span>
          </li>
        </ul>
        {error ? <Notice tone="err" title={error} /> : null}
        <div className="acts">
          {accessToken ? (
            <button
              type="button"
              className={`btn btn-primary btn-lg${busy ? " is-busy" : ""}`}
              disabled={busy}
              onClick={() => void take()}
            >
              Take your seat
            </button>
          ) : (
            <>
              <Link className="btn btn-primary btn-lg" href={`/login?returnTo=${encodeURIComponent(returnTo)}`}>
                Sign in to join
              </Link>
              <Link className="btn btn-ghost btn-lg" href={`/register?returnTo=${encodeURIComponent(returnTo)}`}>
                Create account
              </Link>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
