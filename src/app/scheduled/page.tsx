"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { PageTabs } from "@/components/layout/page-tabs";
import { PlanList } from "@/components/rooms/plan-list";
import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { EmptyState, Notice, RowSkeletons } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";
import { cancelScheduledRoom, listScheduledRooms, type ScheduledRoom } from "@/lib/api/rooms";
import { describeError } from "@/lib/gateway/errors";
import { nightLabel } from "@/lib/format";
import { useLoad } from "@/lib/hooks/use-load";
import { titleOf, useMovies } from "@/lib/hooks/use-movies";

export default function ScheduledPage() {
  return (
    <RequireAuth>
      <Planned />
    </RequireAuth>
  );
}

const ORDER = { SCHEDULED: 0, OPENED: 1, CANCELLED: 2 } as const;

function Planned() {
  const toast = useToast();
  const plans = useLoad((signal) => listScheduledRooms(signal), [], { fallbackError: "Couldn't load planned nights." });
  const rows = useMemo(
    () =>
      [...(plans.data ?? [])].sort(
        (a, b) => ORDER[a.status] - ORDER[b.status] || Date.parse(a.scheduledFor) - Date.parse(b.scheduledFor),
      ),
    [plans.data],
  );
  const movies = useMovies(rows.map((r) => r.movieId));
  const [confirm, setConfirm] = useState<ScheduledRoom | null>(null);
  const [busy, setBusy] = useState(false);

  async function cancel(row: ScheduledRoom) {
    setBusy(true);
    try {
      await cancelScheduledRoom(row.scheduledRoomId);
      plans.setData((list) =>
        (list ?? []).map((r) => (r.scheduledRoomId === row.scheduledRoomId ? { ...r, status: "CANCELLED" } : r)),
      );
      setConfirm(null);
      toast("Night cancelled");
    } catch (err) {
      toast(describeError(err, "Couldn't cancel it."), { error: true });
    } finally {
      setBusy(false);
    }
  }

  const upcoming = rows.filter((r) => r.status === "SCHEDULED").length;
  return (
    <div className="page">
      <h1 className="h1" style={{ marginBottom: 20 }}>
        Library
      </h1>
      <PageTabs
        label="Library"
        current="/scheduled"
        tabs={[
          { href: "/watchlist", label: "Saved" },
          { href: "/scheduled", label: "Planned", count: plans.data ? upcoming : undefined },
        ]}
      />
      {plans.error ? (
        <Notice
          tone="err"
          title={plans.error}
          actions={
            <button type="button" className="btn btn-ghost btn-sm" onClick={plans.reload}>
              <Icon name="retry" />
              Try again
            </button>
          }
        />
      ) : plans.loading && !plans.data ? (
        <RowSkeletons label="Loading planned nights" />
      ) : rows.length ? (
        <PlanList rows={rows} movies={movies} onCancel={setConfirm} />
      ) : (
        <EmptyState
          title="No nights planned"
          action={
            <Link className="btn btn-primary" href="/movies/search">
              Find a film
            </Link>
          }
        >
          Pick a film and choose Later.
        </EmptyState>
      )}
      {confirm ? (
        <Sheet title="Cancel this night?" onClose={() => setConfirm(null)}>
          <p className="meta">
            {titleOf(movies, confirm.movieId)} · {nightLabel(confirm.scheduledFor).day}{" "}
            {nightLabel(confirm.scheduledFor).time}
          </p>
          <div style={{ display: "flex", gap: 10 }}>
            <button
              type="button"
              className={`btn btn-danger${busy ? " is-busy" : ""}`}
              disabled={busy}
              onClick={() => void cancel(confirm)}
            >
              Cancel night
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirm(null)}>
              Keep
            </button>
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}
