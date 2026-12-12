"use client";

import Link from "next/link";
import type { ScheduledRoom } from "@/lib/api/rooms";
import { nightLabel } from "@/lib/format";
import { titleOf } from "@/lib/hooks/use-movies";
import type { MovieSummary } from "@/lib/types/domain";
import { usePeople } from "@/lib/people/people-context";
import { Art } from "@/components/ui/art";
import { AvatarStack } from "@/components/ui/avatar";
import { Icon } from "@/components/ui/icons";

/** Planned nights: big local time, film, who is invited; no ids anywhere. */
export function PlanList({
  rows,
  movies,
  home = false,
  onCancel,
}: {
  rows: ScheduledRoom[];
  movies: Map<string, MovieSummary>;
  home?: boolean;
  onCancel?: (row: ScheduledRoom) => void;
}) {
  const { person } = usePeople();
  return (
    <div className={`list${home ? " plans-home" : ""}`}>
      {rows.map((s) => {
        const title = titleOf(movies, s.movieId);
        const { time, day } = nightLabel(s.scheduledFor);
        const cancelled = s.status === "CANCELLED";
        const opened = s.status === "OPENED";
        return (
          <div key={s.scheduledRoomId} className={`plan${cancelled ? " cancelled" : ""}`}>
            <p className="tm tnum" style={{ margin: 0 }}>
              {time}
              <small>{day}</small>
            </p>
            {home ? null : <Art id={s.movieId} title={title} kind="still" card={false} />}
            <div>
              <Link className="nm" href={`/movies/${s.movieId}`}>
                {title}
              </Link>
              {cancelled ? (
                <div className="pill" style={{ marginTop: 4 }}>
                  <i />
                  Cancelled
                </div>
              ) : opened ? (
                <div style={{ marginTop: 6 }}>
                  <Link className="btn btn-primary btn-sm" href={`/rooms/${s.roomId}`}>
                    Join
                  </Link>
                </div>
              ) : s.inviteeIds.length ? (
                <div style={{ marginTop: 8 }}>
                  <AvatarStack people={s.inviteeIds.map((id) => person(id))} />
                </div>
              ) : (
                <div className="pill" style={{ marginTop: 4 }}>
                  <Icon name={s.visibility === "PUBLIC" ? "globe" : "lock"} />
                  {s.visibility === "PUBLIC" ? "Public" : "Private"}
                </div>
              )}
            </div>
            {cancelled || home || !onCancel || s.status !== "SCHEDULED" ? (
              <span />
            ) : (
              <button
                type="button"
                className="ibtn solid"
                aria-label={`Cancel ${title} night`}
                data-tip="Cancel"
                onClick={() => onCancel(s)}
              >
                <Icon name="close" />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
