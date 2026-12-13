"use client";

import { useState } from "react";
import {
  changeRoomMemberRole,
  closeRoom,
  createRoomInviteLink,
  inviteToRoom,
  type RoomMember,
  type RoomMembersResponse,
} from "@/lib/api/rooms";
import { describeError } from "@/lib/gateway/errors";
import { usePeople } from "@/lib/people/people-context";
import { Avatar } from "@/components/ui/avatar";
import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Notice } from "@/components/ui/states";
import { useToast } from "@/components/ui/toast";

export const ROLE: Record<RoomMember["role"], string> = { OWNER: "Host", CONTROLLER: "Co-host", VIEWER: "Guest" };

export function MembersSheet({
  room,
  meId,
  onClose,
  onChanged,
}: {
  room: RoomMembersResponse;
  meId?: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { person } = usePeople();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const own = room.currentUserRole === "OWNER";
  const list = room.members.filter((m) => m.presence !== "LEFT");

  async function setRole(member: RoomMember, role: "CONTROLLER" | "VIEWER") {
    setBusy(member.userId);
    try {
      await changeRoomMemberRole(room.roomId, member.userId, role);
      toast(`${person(member.userId).name}: ${ROLE[role]}`);
      onChanged();
    } catch (err) {
      toast(describeError(err, "Couldn't change the role."), { error: true });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Sheet title={`${list.length} of 20`} onClose={onClose}>
      <ul className="list">
        {list.map((m) => {
          const me = m.userId === meId;
          const name = me ? "You" : person(m.userId).name;
          const online = m.presence === "ONLINE";
          return (
            <li key={m.userId} className="li">
              <Avatar person={person(m.userId)} />
              <div>
                <div className="nm">{name}</div>
                <div className="sub">
                  <span className={`pill ${online ? "ok" : "warn"}`}>
                    <i />
                    {ROLE[m.role]}
                    {online ? "" : " · reconnecting"}
                  </span>
                </div>
              </div>
              {own && m.role !== "OWNER" ? (
                <label>
                  <span className="sr">Role for {name}</span>
                  <select
                    className="input"
                    style={{ minHeight: 44, width: "auto" }}
                    value={m.role}
                    disabled={busy !== null}
                    onChange={(e) => void setRole(m, e.target.value as "CONTROLLER" | "VIEWER")}
                  >
                    <option value="VIEWER">Guest</option>
                    <option value="CONTROLLER">Co-host</option>
                  </select>
                </label>
              ) : (
                <span />
              )}
            </li>
          );
        })}
      </ul>
      <p className="micro">Host and co-hosts control playback for everyone.</p>
    </Sheet>
  );
}

export function InviteSheet({ room, onClose }: { room: RoomMembersResponse; onClose: () => void }) {
  const { friends } = usePeople();
  const toast = useToast();
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inRoom = new Set(room.members.filter((m) => m.presence !== "LEFT").map((m) => m.userId));
  const isPrivate = room.visibility === "PRIVATE";

  async function makeLink() {
    setBusy("link");
    setError(null);
    try {
      const invite = await createRoomInviteLink(room.roomId);
      const url = `${window.location.origin}/invite/${invite.roomId}#token=${encodeURIComponent(invite.inviteToken)}`;
      setLink(url);
      await copy(url);
    } catch (err) {
      setError(describeError(err, "Couldn't create the link."));
    } finally {
      setBusy(null);
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast("Link copied");
    } catch {
      setCopied(false);
      toast("Copy didn't work. Select the link and copy it.", { error: true });
    }
  }

  async function invite(userId: string, name: string) {
    setBusy(userId);
    try {
      await inviteToRoom(room.roomId, userId);
      setInvited((s) => new Set(s).add(userId));
      toast(`${name} invited`);
    } catch (err) {
      toast(describeError(err, "Couldn't invite."), { error: true });
    } finally {
      setBusy(null);
    }
  }

  const publicUrl = typeof window === "undefined" ? "" : `${window.location.origin}/rooms/${room.roomId}`;

  return (
    <Sheet title="Invite" onClose={onClose}>
      {isPrivate ? (
        link ? (
          <div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 6px 6px 16px", borderRadius: 999, background: "var(--s2)" }}>
              <input
                className="link-out"
                readOnly
                aria-label="Invite link"
                value={link}
                onFocus={(e) => e.currentTarget.select()}
                style={{ flex: 1, minWidth: 0, background: "transparent", border: 0, color: "var(--text)", font: "inherit", fontSize: 14 }}
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void copy(link)}>
                <Icon name={copied ? "check" : "copy"} />
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="micro" style={{ marginTop: 8 }}>
              Shown once. Anyone with this link can take a seat.
            </p>
          </div>
        ) : (
          <button
            type="button"
            className={`btn btn-primary btn-lg${busy === "link" ? " is-busy" : ""}`}
            style={{ width: "100%" }}
            disabled={busy !== null}
            onClick={() => void makeLink()}
          >
            <Icon name="link" />
            Create and copy invite link
          </button>
        )
      ) : (
        <div>
          <p className="meta">
            <Icon name="globe" /> Public room. Anyone can join from Rooms.
          </p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copy(publicUrl)}>
            <Icon name="copy" />
            Copy room link
          </button>
        </div>
      )}
      {error ? <Notice tone="err" title={error} /> : null}
      {friends.length ? (
        <ul className="list" aria-label="Friends">
          {friends.map((f) => {
            const name = f.displayName || f.username || "Friend";
            const here = inRoom.has(f.userId);
            return (
              <li key={f.userId} className="li">
                <Avatar person={{ id: f.userId, name }} />
                <div className="nm">{name}</div>
                {here ? (
                  <span className="pill ok">
                    <i />
                    Here
                  </span>
                ) : invited.has(f.userId) ? (
                  <span className="pill warn">
                    <i />
                    Invited
                  </span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy !== null}
                    aria-label={`Invite ${name}`}
                    onClick={() => void invite(f.userId, name)}
                  >
                    Invite
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="micro">Friends you add in People show up here.</p>
      )}
    </Sheet>
  );
}

export function RoomMenuSheet({
  roomId,
  canClose,
  privateRoom,
  onLeave,
  onClosed,
  onClose,
}: {
  roomId: string;
  canClose: boolean;
  /** Leaving a private room cannot be undone without a new invite (D5). */
  privateRoom: boolean;
  onLeave: () => void;
  onClosed: () => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function close() {
    setBusy(true);
    setError(null);
    try {
      await closeRoom(roomId);
      toast("Room closed");
      onClosed();
    } catch (err) {
      setError(describeError(err, "Couldn't close the room."));
      setBusy(false);
    }
  }

  return (
    <Sheet title="Room" onClose={onClose}>
      {confirm ? (
        <>
          <p className="meta">Everyone leaves, and the chat goes with the room.</p>
          {error ? <Notice tone="err" title={error} /> : null}
          <div style={{ display: "flex", gap: 10 }}>
            <button type="button" className={`btn btn-danger${busy ? " is-busy" : ""}`} disabled={busy} onClick={() => void close()}>
              Close room
            </button>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Keep open
            </button>
          </div>
        </>
      ) : confirmLeave ? (
        <>
          <p className="meta">
            This room is private. To come back, you&apos;ll need the invite link again or a new invite from the host.
          </p>
          <div style={{ display: "flex", gap: 10 }}>
            <button type="button" className="btn btn-danger" onClick={onLeave}>
              Leave anyway
            </button>
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Stay
            </button>
          </div>
        </>
      ) : (
        <div className="menu-list">
          <button type="button" onClick={privateRoom ? () => setConfirmLeave(true) : onLeave}>
            <Icon name="logout" />
            Leave room
          </button>
          {canClose ? (
            <button type="button" style={{ color: "var(--err)" }} onClick={() => setConfirm(true)}>
              <Icon name="door" />
              Close for everyone
            </button>
          ) : null}
        </div>
      )}
    </Sheet>
  );
}
