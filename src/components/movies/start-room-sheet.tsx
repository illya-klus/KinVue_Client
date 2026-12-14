"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { createRoom, createScheduledRoom } from "@/lib/api/rooms";
import { describeError } from "@/lib/gateway/errors";
import { localDateTimeValue, runtime } from "@/lib/format";
import { usePeople } from "@/lib/people/people-context";
import { Art } from "@/components/ui/art";
import { Avatar } from "@/components/ui/avatar";
import { Field } from "@/components/ui/field";
import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Notice } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";

/** «Watch together»: private/public, now/later, friends picked by name (never by UUID). */
export function StartRoomSheet({
  movie,
  onClose,
}: {
  movie: { id: string; title: string; durationSeconds?: number | null };
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const { friends } = usePeople();
  const [visibility, setVisibility] = useState<"PRIVATE" | "PUBLIC">("PRIVATE");
  const [when, setWhen] = useState<"now" | "later">("now");
  const [at, setAt] = useState("");
  const [invitees, setInvitees] = useState<string[]>([]);
  const [timeError, setTimeError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const atRef = useRef<HTMLInputElement>(null);

  async function go() {
    setError(null);
    setTimeError(null);
    if (when === "later" && (!at || new Date(at).getTime() <= Date.now())) {
      setTimeError("Choose a time in the future.");
      atRef.current?.focus();
      return;
    }
    setBusy(true);
    try {
      if (when === "now") {
        const room = await createRoom({ movieId: movie.id, visibility });
        router.push(`/rooms/${room.id}`);
        return;
      }
      await createScheduledRoom({
        movieId: movie.id,
        visibility,
        scheduledFor: new Date(at).toISOString(),
        inviteeIds: invitees,
      });
      toast("Scheduled");
      onClose();
      router.push("/scheduled");
    } catch (err) {
      setError(describeError(err, when === "now" ? "Couldn't open the room." : "Couldn't schedule the night."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet title="Watch together" onClose={onClose}>
      <div style={{ display: "grid", gridTemplateColumns: "64px 1fr", gap: 14, alignItems: "center" }}>
        <Art id={movie.id} title={movie.title} card={false} />
        <div>
          <b>{movie.title}</b>
          {runtime(movie.durationSeconds) ? <div className="micro">{runtime(movie.durationSeconds)}</div> : null}
        </div>
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="sr">Who can join</legend>
        <div className="choice">
          <label>
            <input
              type="radio"
              name="vis"
              value="PRIVATE"
              checked={visibility === "PRIVATE"}
              onChange={() => setVisibility("PRIVATE")}
            />
            <Icon name="lock" />
            Private
          </label>
          <label>
            <input
              type="radio"
              name="vis"
              value="PUBLIC"
              checked={visibility === "PUBLIC"}
              onChange={() => setVisibility("PUBLIC")}
            />
            <Icon name="globe" />
            Public
          </label>
        </div>
      </fieldset>
      <div className="seg" role="group" aria-label="When">
        <button type="button" aria-pressed={when === "now"} onClick={() => setWhen("now")}>
          Now
        </button>
        <button type="button" aria-pressed={when === "later"} onClick={() => setWhen("later")}>
          Later
        </button>
      </div>
      {when === "later" ? (
        <div style={{ display: "grid", gap: 16 }}>
          <Field label="Date and time" error={timeError}>
            {(p) => (
              <input
                {...p}
                ref={atRef}
                className="input"
                type="datetime-local"
                min={localDateTimeValue(new Date(Date.now() + 60_000))}
                value={at}
                onChange={(e) => setAt(e.target.value)}
              />
            )}
          </Field>
          <div className="field">
            <span className="label" id="inv-l">
              Invite
            </span>
            {friends.length ? (
              <div className="pick" role="group" aria-labelledby="inv-l">
                {friends.map((f) => {
                  const name = f.displayName || f.username || "Friend";
                  return (
                    <label key={f.userId}>
                      <input
                        type="checkbox"
                        checked={invitees.includes(f.userId)}
                        onChange={(e) =>
                          setInvitees((list) =>
                            e.target.checked ? [...list, f.userId] : list.filter((id) => id !== f.userId),
                          )
                        }
                      />
                      <Avatar person={{ id: f.userId, name }} size="sm" />
                      <span>{name}</span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <p className="micro">Add friends in People to invite them here.</p>
            )}
          </div>
        </div>
      ) : null}
      {error ? <Notice tone="err" title={error} /> : null}
      <button
        type="button"
        className={`btn btn-primary btn-lg${busy ? " is-busy" : ""}`}
        disabled={busy}
        onClick={() => void go()}
      >
        {when === "now" ? "Open the room" : "Schedule"}
      </button>
    </Sheet>
  );
}
