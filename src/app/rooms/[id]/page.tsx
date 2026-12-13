"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { RequireAuth } from "@/components/auth/require-auth";
import { HlsPlayer } from "@/components/media/hls-player";
import { InviteSheet, MembersSheet, ROLE, RoomMenuSheet } from "@/components/rooms/room-sheets";
import { roomPosition, useRoomSocket, type RoomSyncState } from "@/components/rooms/use-room-socket";
import { Art } from "@/components/ui/art";
import { Avatar } from "@/components/ui/avatar";
import { Icon, type IconName } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { getRoomMembers, type RoomMembersResponse } from "@/lib/api/rooms";
import { avatarColor, clock, initialsOf, toneFor } from "@/lib/format";
import { titleOf, useMovies } from "@/lib/hooks/use-movies";
import { usePeople } from "@/lib/people/people-context";

const RX: Record<string, string> = { like: "👍", laugh: "😂", wow: "😮", sad: "😢", fire: "🔥" };
const SEEK_STEP = 10;
const IDLE_MS = 2800;

export default function RoomPage() {
  return (
    <RequireAuth>
      <Room />
    </RequireAuth>
  );
}

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Room() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { person, meId: myId } = usePeople();
  const { state, sendChat, sendPlayback, sendReaction, leave, reconnect } = useRoomSocket(id);
  const [room, setRoom] = useState<RoomMembersResponse | null>(null);
  const [sheet, setSheet] = useState<null | "members" | "invite" | "menu">(null);
  const [chatOn, setChatOn] = useState(true);
  const [mobileChat, setMobileChat] = useState(false);
  const [idle, setIdle] = useState(false);
  const [duration, setDuration] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [snap, setSnap] = useState<{ text: string; key: number } | null>(null);
  const [membersRevision, setMembersRevision] = useState(0);
  const roomRef = useRef<HTMLDivElement>(null);

  const movieId = state.movieId || room?.movieId;
  const movies = useMovies([movieId]);
  const movie = movieId ? movies.get(movieId) : undefined;
  const title = movieId ? titleOf(movies, movieId, "Film") : "Room";
  const length = duration ?? movie?.durationSeconds ?? null;

  // Members (names come from the people directory; the API returns ids only).
  useEffect(() => {
    const controller = new AbortController();
    getRoomMembers(id, controller.signal)
      .then(setRoom)
      .catch(() => undefined);
    return () => controller.abort();
  }, [id, state.memberRevision, membersRevision]);

  const playing = state.synced && state.playbackStatus === "PLAYING";
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [playing]);

  // The server clock keeps running past the end of the film; never show or send a position beyond it.
  const clampToFilm = useCallback(
    (seconds: number | null | undefined) => Math.min(seconds ?? 0, length ?? Number.POSITIVE_INFINITY),
    [length],
  );
  const position = clampToFilm(roomPosition(state, playing ? now : Date.now()));
  const role = state.role;
  const canControl = state.synced && (role === "OWNER" || role === "CONTROLLER");
  const canTalk = state.synced && !state.ended;
  const waiting = state.synced && state.playbackStatus === "PAUSED" && (state.positionSeconds ?? 0) === 0;
  const started = state.version >= 0 && !(state.playbackStatus === "PAUSED" && (state.positionSeconds ?? 0) === 0);

  const flash = useCallback((text: string) => setSnap({ text, key: Date.now() }), []);
  useEffect(() => {
    if (!snap) return;
    const timer = setTimeout(() => setSnap(null), 2400);
    return () => clearTimeout(timer);
  }, [snap]);

  // F2 fix: play/pause carry the room's *current* position, not the last anchor.
  const toggle = useCallback(() => {
    if (!canControl) {
      if (state.synced && role === "VIEWER") toast("The host controls playback", { error: true });
      return;
    }
    const at = clampToFilm(roomPosition(state));
    if (state.playbackStatus === "PLAYING") {
      if (sendPlayback("room.pause", at)) flash("Paused for everyone");
    } else if (sendPlayback("room.play", at)) flash("Playing for everyone");
  }, [canControl, state, role, sendPlayback, toast, flash, clampToFilm]);

  // A seek sent but not yet acknowledged (same state version): relative moves build on it,
  // so Home then → lands on 10 s instead of "old position + 10".
  const pendingSeek = useRef<{ target: number; version: number } | null>(null);
  const seekBase = useCallback(() => {
    const pending = pendingSeek.current;
    if (pending && pending.version === state.version) return pending.target;
    return clampToFilm(roomPosition(state));
  }, [state, clampToFilm]);

  const seek = useCallback(
    (to: number) => {
      if (!canControl) return;
      const max = length ? Math.max(0, length - 1) : Number.POSITIVE_INFINITY;
      const target = Math.round(Math.max(0, Math.min(max, to)) * 10) / 10;
      if (sendPlayback("room.seek", target)) {
        pendingSeek.current = { target, version: state.version };
        flash(`Everyone → ${clock(target)}`);
      }
    },
    [canControl, length, sendPlayback, flash, state.version],
  );
  const seekBy = useCallback((delta: number) => seek(seekBase() + delta), [seek, seekBase]);

  // Resync feedback after a reconnect.
  const lastResyncAt = state.lastResync?.at;
  useEffect(() => {
    if (!state.lastResync) return;
    const s = Math.round(state.lastResync.seconds);
    toast(`Back in sync · jumped ${s > 0 ? "+" : ""}${s} s`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastResyncAt]);

  // Chrome auto-hide while playing; any pointer, touch or key brings it back.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => {
        const focusInChrome = document.activeElement?.closest?.(".chrome");
        if (!focusInChrome && !document.querySelector(".sheet")) setIdle(true);
      }, IDLE_MS);
    };
    const events = ["pointermove", "pointerdown", "keydown", "focusin"] as const;
    events.forEach((e) => document.addEventListener(e, wake));
    wake();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => document.removeEventListener(e, wake));
    };
  }, []);

  // Space/K play-pause, ←/→ ±10 s (not while typing or inside a dialog).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && /INPUT|TEXTAREA|SELECT/.test(el.tagName)) return;
      if (document.querySelector(".sheet")) return;
      if ((e.key === " " || e.key === "k") && !el?.closest("button,a,summary,[role=slider]")) {
        e.preventDefault();
        toggle();
      }
      if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && canControl && el?.getAttribute("role") !== "slider") {
        e.preventDefault();
        seekBy(e.key === "ArrowRight" ? SEEK_STEP : -SEEK_STEP);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [toggle, seekBy, canControl, state]);

  const lightsDown = playing && !state.ended;
  const showIdle = idle && lightsDown && !sheet;
  const roomClass = [
    "room",
    chatOn ? "" : "chat-off",
    lightsDown ? "lights-down" : "",
    started ? "started" : "",
    !state.synced && state.version >= 0 && !state.ended ? "dim" : "",
    showIdle ? "idle" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const meId = state.userId || myId || undefined;
  const members = (room?.members ?? []).filter((m) => m.presence !== "LEFT");
  const onlineCount = members.length;

  function toggleChat() {
    if (window.matchMedia("(max-width:820px)").matches) setMobileChat((v) => !v);
    else setChatOn((v) => !v);
  }

  return (
    // Next's router focuses the first node of a new page; a focusable skip
    // link there showed "Skip to chat" after opening a room (QA D10). This
    // wrapper takes that focus() as a no-op and does not change layout.
    <div className="contents">
      <a className="skip" href="#chat-input">
        Skip to chat
      </a>
      <div
        ref={roomRef}
        id="room"
        className={roomClass}
        style={movieId ? ({ "--film": toneFor(movieId) } as CSSProperties) : undefined}
      >
        <div className="stage">
          <div className="screenwrap">
            <div className="screen">
              <div className="frame">{movieId ? <Art id={movieId} title={title} kind="still" card={false} /> : null}</div>
              {state.movieId && state.playbackStatus && state.updatedAt ? (
                <HlsPlayer
                  movieId={state.movieId}
                  roomPlayback={{
                    status: state.playbackStatus,
                    position: state.positionSeconds ?? 0,
                    updatedAt: state.updatedAt,
                    version: state.version,
                  }}
                  roomSynced={state.synced}
                  onDuration={setDuration}
                />
              ) : null}
              <div className="bigtitle" aria-hidden="true">
                {movieId ? title : ""}
              </div>
              <div className="shade" />
              <div className="chrome">
                <div className="topline">
                  <Link className="ibtn" href={movieId ? `/movies/${movieId}` : "/rooms"} aria-label="Back to film" data-tip="Back">
                    <Icon name="back" />
                  </Link>
                  <h1 className="ttl">{title}</h1>
                  <span className="sp" />
                  <SyncPill state={state} waiting={waiting} />
                  <button
                    type="button"
                    className="ibtn"
                    aria-haspopup="dialog"
                    aria-label={`People, ${onlineCount} of 20`}
                    data-tip="People"
                    disabled={!room}
                    onClick={() => setSheet("members")}
                  >
                    <Icon name="people" />
                    <span className="count" aria-hidden="true">
                      {onlineCount || ""}
                    </span>
                  </button>
                  {room?.currentUserRole === "OWNER" && !state.ended ? (
                    <button
                      type="button"
                      className="ibtn"
                      aria-haspopup="dialog"
                      aria-label="Invite"
                      data-tip="Invite"
                      onClick={() => setSheet("invite")}
                    >
                      <Icon name="link" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="ibtn"
                    aria-pressed={chatOn}
                    aria-label="Chat"
                    data-tip="Chat"
                    onClick={toggleChat}
                  >
                    <Icon name="chat" />
                  </button>
                  <button
                    type="button"
                    className="ibtn"
                    aria-haspopup="dialog"
                    aria-label="Room menu"
                    data-tip="More"
                    disabled={Boolean(state.ended)}
                    onClick={() => setSheet("menu")}
                  >
                    <Icon name="dots" />
                  </button>
                </div>
                <div />
                <div className="bottomline">
                  <div>
                    {role === "VIEWER" ? (
                      <span className="lockpill" aria-label="Host controls playback">
                        <Icon name="lock" />
                        <span aria-hidden="true">Host</span>
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="play"
                        aria-label={
                          state.playbackStatus === "PLAYING"
                            ? "Pause for everyone"
                            : waiting
                              ? "Start for everyone"
                              : "Play for everyone"
                        }
                        disabled={!canControl}
                        onClick={toggle}
                      >
                        <Icon name={state.playbackStatus === "PLAYING" ? "pause" : "play"} />
                      </button>
                    )}
                  </div>
                  <Timeline
                    position={position}
                    length={length}
                    control={canControl}
                    viewer={role === "VIEWER"}
                    broken={!state.synced}
                    reactions={state.reactions}
                    snap={snap}
                    onSeek={seek}
                    onSeekBy={seekBy}
                    onBlocked={() => role === "VIEWER" && toast("The host controls playback", { error: true })}
                  />
                  <span className="time tnum">
                    {clock(position)}
                    {length ? ` / ${clock(length)}` : ""}
                  </span>
                </div>
              </div>
              <Overlay
                state={state}
                waiting={waiting}
                isHost={room?.currentUserRole === "OWNER" || role === "OWNER"}
                hostName={room ? (room.ownerId === meId ? "you" : person(room.ownerId).name) : "the host"}
                movieId={movieId}
                onStart={toggle}
                onInvite={() => setSheet("invite")}
                onReconnect={reconnect}
              />
            </div>
          </div>
          <section className="rowzone" aria-label="The row">
            <Seats
              room={room}
              meId={meId}
              reactions={state.reactions}
              onInvite={room?.currentUserRole === "OWNER" && !state.ended ? () => setSheet("invite") : undefined}
            />
          </section>
        </div>
        <Aisle
          open={mobileChat}
          chat={state.chat}
          meId={meId}
          canTalk={canTalk}
          reconnecting={state.reconnecting}
          error={state.error && !state.ended ? state.error : undefined}
          onSend={sendChat}
          onReact={sendReaction}
          onHide={() => {
            setMobileChat(false);
            setChatOn(false);
          }}
        />
      </div>
      <ReactionAnnouncer reactions={state.reactions} meId={meId} />
      {sheet === "members" && room ? (
        <MembersSheet
          room={room}
          meId={meId}
          onClose={() => setSheet(null)}
          onChanged={() => setMembersRevision((n) => n + 1)}
        />
      ) : null}
      {sheet === "invite" && room ? <InviteSheet room={room} onClose={() => setSheet(null)} /> : null}
      {sheet === "menu" ? (
        <RoomMenuSheet
          roomId={id}
          canClose={room?.currentUserRole === "OWNER"}
          privateRoom={room?.visibility !== "PUBLIC"}
          onLeave={() => {
            setSheet(null);
            leave();
          }}
          onClosed={() => {
            setSheet(null);
            router.push("/");
          }}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </div>
  );
}

function SyncPill({ state, waiting }: { state: RoomSyncState; waiting: boolean }) {
  let tone = "";
  let text = "";
  let sr = "";
  if (state.ended === "denied") {
    tone = "err";
    text = "No access";
  } else if (state.ended === "closed") {
    tone = "err";
    text = "Closed";
  } else if (state.ended === "left") {
    text = "Left";
  } else if (state.reconnecting && state.version >= 0) {
    tone = "warn";
    text = state.attempt > 0 ? `Reconnecting… attempt ${state.attempt}` : "Reconnecting…";
  } else if (!state.synced) {
    tone = "warn";
    text = "Connecting…";
  } else if (waiting) {
    sr = "Connected, waiting to start";
  } else {
    sr = state.playbackStatus === "PLAYING" ? "In sync with the room" : "Paused for everyone";
  }
  return (
    <span className={`sync ${tone}`} role="status" aria-live="polite" style={text ? undefined : { padding: "0 6px" }}>
      <i title={sr || undefined} />
      {text ? <span>{text}</span> : <span className="sr">{sr}</span>}
    </span>
  );
}

function Timeline({
  position,
  length,
  control,
  viewer,
  broken,
  reactions,
  snap,
  onSeek,
  onSeekBy,
  onBlocked,
}: {
  position: number;
  length: number | null;
  control: boolean;
  viewer: boolean;
  broken: boolean;
  reactions: RoomSyncState["reactions"];
  snap: { text: string; key: number } | null;
  onSeek: (to: number) => void;
  onSeekBy: (delta: number) => void;
  onBlocked: () => void;
}) {
  const pct = length ? Math.min(100, (position / length) * 100) : 0;
  function onClick(e: ReactMouseEvent<HTMLDivElement>) {
    if (!control || !length) return onBlocked();
    const rect = e.currentTarget.getBoundingClientRect();
    onSeek(((e.clientX - rect.left) / rect.width) * length);
  }
  function onKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (!control) return;
    const by: Record<string, number> = {
      ArrowRight: SEEK_STEP,
      ArrowUp: SEEK_STEP,
      ArrowLeft: -SEEK_STEP,
      ArrowDown: -SEEK_STEP,
      PageUp: 60,
      PageDown: -60,
    };
    if (e.key in by) {
      e.preventDefault();
      e.stopPropagation();
      onSeekBy(by[e.key]);
      return;
    }
    let to: number | null = null;
    if (e.key === "Home") to = 0;
    if (e.key === "End" && length) to = length - 1;
    if (to === null) return;
    e.preventDefault();
    e.stopPropagation();
    onSeek(to);
  }
  return (
    <div
      className={`timeline${broken ? " broken" : ""}`}
      role={viewer ? "progressbar" : "slider"}
      tabIndex={!viewer && control ? 0 : -1}
      aria-label="Position in film"
      aria-valuemin={0}
      aria-valuemax={length ? Math.round(length) : undefined}
      aria-valuenow={Math.round(position)}
      aria-valuetext={clock(position)}
      aria-disabled={!viewer && !control ? true : undefined}
      onClick={onClick}
      onKeyDown={onKeyDown}
    >
      <div className="track">
        <div className="fillbar" style={{ width: `${pct}%` }} />
        {length
          ? reactions
              .filter((r) => r.filmAt !== undefined)
              .slice(-40)
              .map((r) => (
                <i
                  key={r.reactionId}
                  className="tick"
                  aria-hidden="true"
                  style={{ left: `${Math.min(100, ((r.filmAt ?? 0) / length) * 100)}%` }}
                />
              ))
          : null}
      </div>
      <div className="head" style={{ left: `${pct}%` }} />
      {snap ? (
        <span key={snap.key} className="snap" role="status" style={{ left: `${Math.min(85, Math.max(10, pct))}%` }}>
          {snap.text}
        </span>
      ) : null}
    </div>
  );
}

function Overlay({
  state,
  waiting,
  isHost,
  hostName,
  movieId,
  onStart,
  onInvite,
  onReconnect,
}: {
  state: RoomSyncState;
  waiting: boolean;
  isHost: boolean;
  hostName: string;
  movieId?: string;
  onStart: () => void;
  onInvite: () => void;
  onReconnect: () => void;
}) {
  const box = (icon: IconName, heading: string, text: string | null, actions: ReactNode) => (
    <div className="centered">
      <div className="in">
        <Icon name={icon} />
        <h2>{heading}</h2>
        {text ? <p>{text}</p> : null}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>{actions}</div>
      </div>
    </div>
  );
  if (state.ended === "denied")
    return box(
      "door",
      "No access to this room",
      "Ask the host for a new link.",
      <Link className="btn btn-primary" href="/rooms">
        Live rooms
      </Link>,
    );
  if (state.ended === "closed")
    return box(
      "door",
      "The host closed the room",
      null,
      <>
        <Link className="btn btn-primary" href="/">
          Home
        </Link>
        {movieId ? (
          <Link className="btn btn-ghost" href={`/movies/${movieId}?start=1`}>
            Start your own
          </Link>
        ) : null}
      </>,
    );
  if (state.ended === "left")
    return box(
      "door",
      "You left the room",
      null,
      <Link className="btn btn-primary" href="/rooms">
        Back to rooms
      </Link>,
    );
  if (state.reconnecting && state.version >= 0)
    return box(
      "wifiOff",
      "Connection lost",
      "Paused on your side. You'll jump back to the room's frame.",
      <button type="button" className="btn btn-primary" onClick={onReconnect}>
        <Icon name="retry" />
        Reconnect now
      </button>,
    );
  if (!state.synced)
    return (
      <div className="centered" role="status" aria-label="Connecting to the room">
        <div className="in">
          <h2>Taking your seat…</h2>
        </div>
      </div>
    );
  if (waiting)
    return (
      <div className="waitbox">
        {isHost ? (
          <>
            <button type="button" className="btn btn-primary btn-lg" onClick={onStart}>
              <Icon name="play" />
              Start
            </button>
            <button type="button" className="btn btn-ghost btn-lg" onClick={onInvite}>
              <Icon name="link" />
              Invite
            </button>
          </>
        ) : (
          <p className="meta">Waiting for {hostName} to start</p>
        )}
      </div>
    );
  return null;
}

function Seats({
  room,
  meId,
  reactions,
  onInvite,
}: {
  room: RoomMembersResponse | null;
  meId?: string;
  reactions: RoomSyncState["reactions"];
  onInvite?: () => void;
}) {
  const { person } = usePeople();
  const [, force] = useState(0);
  // Re-render once bursts expire so floating reactions clear.
  const latest = reactions.at(-1)?.receivedAt ?? 0;
  useEffect(() => {
    if (!latest) return;
    const timer = setTimeout(() => force((n) => n + 1), 2100);
    return () => clearTimeout(timer);
  }, [latest]);
  const members = (room?.members ?? []).filter((m) => m.presence !== "LEFT");
  const empties = Math.max(0, Math.min(3, 20 - members.length));
  const nowMs = Date.now();
  const reduced = reducedMotion();
  return (
    <ul className="row">
      {members.map((m) => {
        const me = m.userId === meId;
        const p = person(m.userId);
        const name = me ? "You" : p.name;
        const recent = reactions.filter((r) => r.userId === m.userId && nowMs - r.receivedAt < 2000);
        const dc = m.presence !== "ONLINE";
        return (
          <li key={m.userId} className={`seat${me ? " me" : ""}${dc ? " dc" : ""}`}>
            <span
              className="chair"
              style={{ background: avatarColor(m.userId) }}
              tabIndex={0}
              role="img"
              aria-label={`${name}, ${ROLE[m.role]}${dc ? ", reconnecting" : ""}`}
            >
              {initialsOf(p.name)}
              {m.role === "OWNER" ? (
                <span className="crown">
                  <Icon name="crown" />
                </span>
              ) : null}
              <span className="pres" />
            </span>
            <span className="nm" aria-hidden="true">
              {name}
              {m.role !== "VIEWER" ? ` · ${ROLE[m.role]}` : ""}
            </span>
            {reduced
              ? recent.length
                ? <span className="rxs" aria-hidden="true">{RX[recent.at(-1)!.emoji]}</span>
                : null
              : recent.slice(-3).map((r) => (
                  <span key={r.reactionId} className="rx" aria-hidden="true">
                    {RX[r.emoji]}
                  </span>
                ))}
            {recent.length > 2 ? (
              <span className="rxn" aria-hidden="true">
                ×{recent.length}
              </span>
            ) : null}
          </li>
        );
      })}
      {onInvite ? (
        <li className="seat add">
          <button type="button" className="chair" aria-label="Invite to the row" onClick={onInvite}>
            <Icon name="plus" />
          </button>
        </li>
      ) : null}
      {Array.from({ length: empties }, (_, i) => (
        <li key={`v${i}`} className="seat vacant" aria-hidden="true">
          <span className="chair" />
        </li>
      ))}
    </ul>
  );
}

/** Polite, throttled announcements of other people's reactions (DESIGN §8). */
function ReactionAnnouncer({ reactions, meId }: { reactions: RoomSyncState["reactions"]; meId?: string }) {
  const { person } = usePeople();
  const [text, setText] = useState("");
  const lastAt = useRef(0);
  const latest = reactions.at(-1);
  useEffect(() => {
    if (!latest || latest.userId === meId) return;
    if (latest.receivedAt - lastAt.current < 3000) return;
    lastAt.current = latest.receivedAt;
    setText(`${person(latest.userId).name} reacted ${latest.emoji}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latest?.reactionId]);
  return (
    // role="log" may carry a name (axe aria-prohibited-attr on a plain div).
    <div className="sr" role="log" aria-live="polite" aria-label="Recent reactions">
      {text}
    </div>
  );
}

function Aisle({
  open,
  chat,
  meId,
  canTalk,
  reconnecting,
  error,
  onSend,
  onReact,
  onHide,
}: {
  open: boolean;
  chat: RoomSyncState["chat"];
  meId?: string;
  canTalk: boolean;
  reconnecting: boolean;
  error?: string;
  onSend: (text: string) => boolean;
  onReact: (emoji: string) => boolean;
  onHide: () => void;
}) {
  const { person } = usePeople();
  const [text, setText] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const count = chat.length;

  useEffect(() => {
    const el = box.current;
    if (el && (atBottom.current || count < 6)) el.scrollTop = el.scrollHeight;
  }, [count]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canTalk) return;
    if (onSend(text)) setText("");
  }

  const placeholder = canTalk ? "Message" : reconnecting ? "Reconnecting…" : "Chat closed";
  const items = useMemo(() => chat.slice(-200), [chat]);
  return (
    <aside className={`aisle${open ? " open" : ""}`} id="aisle" aria-label="Chat">
      <div className="ah">
        <h2>Chat</h2>
        <button type="button" className="ibtn" aria-label="Hide chat" data-tip="Hide" onClick={onHide}>
          <Icon name="close" />
        </button>
      </div>
      <div
        ref={box}
        className="msgs"
        tabIndex={0}
        aria-label="Messages"
        aria-live="polite"
        aria-relevant="additions"
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {items.length ? (
          items.map((m) => {
            const me = m.userId === meId;
            const p = person(m.userId);
            return (
              <div key={`${m.userId}:${m.messageId}`} className="msg">
                <Avatar person={p} size="sm" />
                <div>
                  <div className="who">
                    {me ? "You" : p.name}
                    {m.filmAt !== undefined ? (
                      <span className="tnum" style={{ fontWeight: 600, color: "var(--text-3)" }}>
                        {" "}
                        {clock(m.filmAt)}
                      </span>
                    ) : null}
                  </div>
                  <div className="tx">{m.text}</div>
                </div>
              </div>
            );
          })
        ) : (
          <p className="quiet">Say hi</p>
        )}
      </div>
      <div className="composer">
        <div className="reacts" role="group" aria-label="React">
          {Object.entries(RX).map(([name, emoji]) => (
            <button
              key={name}
              type="button"
              className="react"
              aria-label={`React ${name}`}
              disabled={!canTalk}
              onClick={() => onReact(name)}
            >
              {emoji}
            </button>
          ))}
        </div>
        <form onSubmit={submit}>
          <label htmlFor="chat-input" className="sr">
            Message
          </label>
          <input
            id="chat-input"
            className="input"
            maxLength={1000}
            placeholder={placeholder}
            autoComplete="off"
            disabled={!canTalk}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button
            type="submit"
            className="ibtn solid"
            style={{ width: 48, height: 48, flex: "none" }}
            aria-label="Send"
            disabled={!canTalk || !text.trim()}
          >
            <Icon name="send" />
          </button>
        </form>
        <div className={`counter${text.length >= 1000 ? " over" : ""}`} aria-live="polite">
          {text.length > 800 ? `${text.length} / 1000` : ""}
        </div>
        {error ? (
          <p className="error" role="alert">
            <Icon name="alert" />
            {error}
          </p>
        ) : null}
      </div>
    </aside>
  );
}
