"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { useOnline } from "@/lib/hooks/use-online";
import { initialsOf } from "@/lib/format";
import { useNotifications } from "@/lib/notifications/notifications-context";
import { usePeople } from "@/lib/people/people-context";
import { Mark } from "@/components/brand/logo";
import { Avatar } from "@/components/ui/avatar";
import { Hall } from "@/components/ui/hall";
import { Icon, type IconName } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { NotificationsPanel } from "@/components/notifications/notifications-panel";
import { Popover } from "./popover";

const NAV: { href: string; label: string; icon: IconName; match: string[] }[] = [
  { href: "/", label: "Home", icon: "home", match: ["/"] },
  { href: "/movies/search", label: "Search", icon: "search", match: ["/movies"] },
  { href: "/rooms", label: "Rooms", icon: "rooms", match: ["/rooms"] },
  { href: "/watchlist", label: "Library", icon: "library", match: ["/watchlist", "/scheduled"] },
  { href: "/friends", label: "People", icon: "people", match: ["/friends", "/users"] },
];

const isActive = (pathname: string, match: string[]) =>
  match.some((m) => (m === "/" ? pathname === "/" : pathname === m || pathname.startsWith(m + "/")));

/** Routes that draw their own full-screen layout (no rail or tab bar). */
function isBare(pathname: string, signedIn: boolean) {
  if (pathname === "/login" || pathname === "/register") return true;
  if (pathname.startsWith("/invite/")) return true;
  if (/^\/rooms\/[^/]+$/.test(pathname)) return true;
  return pathname === "/" && !signedIn;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { accessToken, isReady } = useAuth();
  const signedIn = Boolean(accessToken);
  const inRoom = /^\/rooms\/[^/]+$/.test(pathname);

  useEffect(() => {
    document.body.classList.toggle("in-room", inRoom);
  }, [inRoom]);

  // Signed-out "/" is the landing: keep the bare layout until the session check finishes.
  if (isBare(pathname, signedIn) || (pathname === "/" && !isReady)) {
    return (
      <main id="main" tabIndex={-1}>
        {children}
      </main>
    );
  }
  return <Chrome pathname={pathname}>{children}</Chrome>;
}

function Chrome({ pathname, children }: { pathname: string; children: ReactNode }) {
  const online = useOnline();
  const { accessToken } = useAuth();
  return (
    <>
      <div className="glow" aria-hidden="true" />
      <a className="skip" href="#main">
        Skip to content
      </a>
      <div className="shell">
        <nav className="rail-nav" aria-label="Main">
          <Link className="mark" href="/" aria-label="KinVue home">
            <Mark />
          </Link>
          {NAV.map((item) => (
            <Link
              key={item.href}
              className="nav"
              href={item.href}
              aria-label={item.label}
              data-tip={item.label}
              aria-current={isActive(pathname, item.match) ? "page" : undefined}
            >
              <Icon name={item.icon} />
            </Link>
          ))}
          <div className="bottom">{accessToken ? <Tools /> : <SignInLink />}</div>
        </nav>
        <header className="mtop">
          <Link className="mark" href="/" aria-label="KinVue home">
            <Mark />
          </Link>
          <span className="sp" />
          {accessToken ? <Tools /> : <SignInLink />}
        </header>
        {!online ? (
          <div className="offline-bar" role="status">
            <Icon name="wifiOff" />
            <span>You&apos;re offline. Actions will work again when you reconnect.</span>
          </div>
        ) : null}
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <nav className="tabbar" aria-label="Main">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} aria-current={isActive(pathname, item.match) ? "page" : undefined}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
      </div>
    </>
  );
}

function SignInLink() {
  return (
    <Link className="btn btn-ghost btn-sm" href="/login">
      Sign in
    </Link>
  );
}

function Tools() {
  const [open, setOpen] = useState<null | "bell" | "me">(null);
  const anchor = useRef<HTMLElement | null>(null);
  const pathname = usePathname();
  const { unread, reload } = useNotifications();

  useEffect(() => setOpen(null), [pathname]);

  function toggle(kind: "bell" | "me", target: HTMLElement) {
    anchor.current = target;
    setOpen((current) => (current === kind ? null : kind));
    if (kind === "bell") reload();
  }

  return (
    <>
      <button
        type="button"
        className="ibtn"
        aria-haspopup="dialog"
        aria-expanded={open === "bell"}
        aria-label={unread ? `Notifications, ${unread} new` : "Notifications"}
        data-tip="Notifications"
        onClick={(e) => toggle("bell", e.currentTarget)}
      >
        <Icon name="bell" />
        {unread ? (
          <span className="n" aria-hidden="true">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </button>
      <MeButton expanded={open === "me"} onToggle={(el) => toggle("me", el)} />
      {open === "bell" ? (
        <Popover anchor={anchor} onClose={() => setOpen(null)} label="Notifications">
          <NotificationsPanel onNavigate={() => setOpen(null)} />
        </Popover>
      ) : null}
      {open === "me" ? <AccountMenu anchor={anchor} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function MeButton({ expanded, onToggle }: { expanded: boolean; onToggle: (el: HTMLElement) => void }) {
  const { me, meId } = usePeople();
  const name = me?.displayName || me?.username || "You";
  return (
    <button
      type="button"
      className="avbtn"
      aria-haspopup="menu"
      aria-expanded={expanded}
      // WCAG 2.5.3: the name contains the visible initials.
      aria-label={`Account, ${initialsOf(name)}`}
      data-tip="Account"
      onClick={(e) => onToggle(e.currentTarget)}
    >
      <Avatar person={{ id: meId ?? "me", name, avatarUrl: me?.avatarUrl }} size="sm" />
    </button>
  );
}

function AccountMenu({ anchor, onClose }: { anchor: RefObject<HTMLElement | null>; onClose: () => void }) {
  const { isAdmin, logout } = useAuth();
  const { me, meId } = usePeople();
  const toast = useToast();
  const name = me?.displayName || me?.username || "You";
  return (
    <Popover anchor={anchor} onClose={onClose} label="Account" role="menu" className="menu">
      <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "8px 10px 12px" }}>
        <Avatar person={{ id: meId ?? "me", name, avatarUrl: me?.avatarUrl }} />
        <div style={{ minWidth: 0 }}>
          <b>{name}</b>
          {me?.username ? <div className="micro">@{me.username}</div> : null}
        </div>
      </div>
      <Link role="menuitem" href="/profile" onClick={onClose}>
        <Icon name="user" />
        Profile
      </Link>
      <Link role="menuitem" href="/scheduled" onClick={onClose}>
        <Icon name="cal" />
        Planned nights
      </Link>
      {isAdmin ? (
        <Link role="menuitem" href="/admin/movies" onClick={onClose}>
          <Icon name="shield" />
          Admin: films
        </Link>
      ) : null}
      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onClose();
          // Protected pages send a signed-out person Home (RequireAuth); others re-render signed out.
          void logout().finally(() => toast("Signed out"));
        }}
      >
        <Icon name="logout" />
        Sign out
      </button>
    </Popover>
  );
}

/** Full-viewport «Зал» used by bare pages (landing, auth, invite). */
export function HallPage({ children }: { children: ReactNode }) {
  return (
    <>
      <Hall kind="full" />
      {children}
    </>
  );
}
