"use client";
import { BASE_PATH, NAV_CHANGED } from "@/lib/base-path";

// Navigation lives here and only here (Dr Bhoon's standard design,
// 2026-11-29): the left menu on a laptop, a bottom bar plus a sheet on a
// phone, and inside a pair a top bar with the weeks. Page bodies hold content
// and buttons, never tabs.
import {
  BookOpen,
  CalendarCheck,
  CalendarX,
  ChevronsLeft,
  ChevronsRight,
  Handshake,
  LayoutDashboard,
  ListChecks,
  MessagesSquare,
  MoreHorizontal,
  User,
  UserCircle,
  UserX,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/context/AuthContext";
import { initialsOf } from "@/components/admin-ui";

type Item = { href: string; label: string; icon: LucideIcon };
type Group = { title?: string; items: Item[] };

interface NavPair { id: string; status: string; as: "mentor" | "mentee"; name: string }
interface Workspace {
  id: string;
  status: string;
  title: string;
  currentWeek: number;
  /** Where the workspace opens without ?week=: the first week not yet done. */
  focusWeek: number;
  /** focusWeek is a past week: the pair is catching up. */
  catchUp: boolean;
  weeks: Array<{ week: number; state: "done" | "missed" | "current" | "open" }>;
}

const MARK: Record<string, string> = { done: "✓", missed: "!", current: "•", open: "" };

function useNavData(pathname: string) {
  const pairId = pathname.match(/^\/space\/([^/]+)/)?.[1] ?? null;
  const [data, setData] = useState<{ pairs: NavPair[]; workspace: Workspace | null } | null>(null);
  useEffect(() => {
    let live = true;
    const load = () =>
      fetch(`${BASE_PATH}/api/nav${pairId ? `?pair=${encodeURIComponent(pairId)}` : ""}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => live && d && setData(d))
        .catch(() => {});
    void load();
    // Ticks change when a week is marked completed inside the page.
    const t = setInterval(load, 20000);
    // ...and at once when a page reports a change (accept, decline, a week done).
    window.addEventListener(NAV_CHANGED, load);
    return () => {
      live = false;
      clearInterval(t);
      window.removeEventListener(NAV_CHANGED, load);
    };
  }, [pairId]);
  return { pairs: data?.pairs ?? [], workspace: data?.workspace ?? null };
}

function groupsFor(role: string, pairs: NavPair[]): Group[] {
  if (role === "ADMIN") {
    return [
      {
        items: [
          { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
          { href: "/employees", label: "Employees", icon: Users },
          { href: "/pairing", label: "Pairing", icon: Handshake },
        ],
      },
      {
        title: "Reports",
        items: [
          { href: "/reports/pairs", label: "Pairs", icon: ListChecks },
          { href: "/reports/unmatched", label: "Unmatched", icon: UserX },
          { href: "/reports/on-schedule", label: "On schedule", icon: CalendarCheck },
          { href: "/reports/behind", label: "Behind schedule", icon: CalendarX },
          { href: "/reports/history", label: "Conversation history", icon: MessagesSquare },
        ],
      },
      ...(pairs.length
        ? [{ title: "My pairs", items: pairs.map((p) => ({ href: `/space/${p.id}`, label: p.name, icon: User })) }]
        : []),
      { items: [{ href: "/resources", label: "Resource hub", icon: BookOpen }] },
    ];
  }
  const asMentor = pairs.filter((p) => p.as === "mentor");
  const asMentee = pairs.filter((p) => p.as === "mentee");
  return [
    { items: [{ href: "/dashboard", label: "Dashboard", icon: LayoutDashboard }] },
    ...(asMentor.length
      ? [{ title: asMentor.length > 1 ? "My mentees" : "My mentee", items: asMentor.map((p) => ({ href: `/space/${p.id}`, label: p.name, icon: User })) }]
      : []),
    ...(asMentee.length
      ? [{ title: "My mentor", items: asMentee.map((p) => ({ href: `/space/${p.id}`, label: p.name, icon: User })) }]
      : []),
    {
      items: [
        { href: "/onboarding", label: "My profile", icon: UserCircle },
        { href: "/resources", label: "Resource hub", icon: BookOpen },
      ],
    },
  ];
}

/** Inside a pair: This week, Weeks 1-12, Actions, Journey. Desktop menu. */
function WorkspaceMenu({ ws }: { ws: Workspace }) {
  const sp = useSearchParams();
  const view = sp.get("view");
  const week = Number(sp.get("week")) || null;
  const base = `/space/${ws.id}`;
  const focus = ws.focusWeek;
  return (
    <div className="ws-nav" aria-label="This pair">
      <Link href={`${base}?week=${focus}`} className={!view && (week === focus || week === null) ? "active" : undefined}>
        {ws.catchUp ? `Catch up: Week ${focus}` : `This week (Week ${focus})`}
      </Link>
      <div className="ws-weeks">
        {ws.weeks.map((w) => (
          <Link
            key={w.week}
            href={`${base}?week=${w.week}`}
            className={`ws-week ws-${w.state}${!view && week === w.week ? " active" : ""}`}
            title={`Week ${w.week}${w.state === "done" ? ": completed" : w.state === "missed" ? ": over, not completed" : w.state === "current" ? ": this week" : ""}`}
          >
            {w.week}
            {MARK[w.state] && <span aria-hidden="true">{MARK[w.state]}</span>}
          </Link>
        ))}
      </div>
      <Link href={`${base}?view=actions`} className={view === "actions" ? "active" : undefined}>
        Actions
      </Link>
      <Link href={`${base}?view=journey`} className={view === "journey" ? "active" : undefined}>
        Journey
      </Link>
    </div>
  );
}

/** Inside a pair on a phone: one drop-down at the top. */
function WorkspaceBar({ ws }: { ws: Workspace }) {
  const sp = useSearchParams();
  const router = useRouter();
  const view = sp.get("view");
  const week = Number(sp.get("week")) || ws.focusWeek;
  const value = view ? `view=${view}` : `week=${week}`;
  const label = (w: Workspace["weeks"][number]) =>
    `Week ${w.week}${
      w.week === ws.focusWeek && ws.catchUp
        ? " · catch up first"
        : w.state === "done"
          ? " ✓ done"
          : w.state === "missed"
            ? " · overdue"
            : w.state === "current"
              ? " · this week"
              : ""
    }`;
  return (
    <div className="ws-bar">
      <label className="visually-hidden" htmlFor="ws-select">Go to</label>
      <select
        id="ws-select"
        value={value}
        onChange={(e) => router.push(`/space/${ws.id}?${e.target.value}`, { scroll: false })}
      >
        {ws.weeks.map((w) => (
          <option key={w.week} value={`week=${w.week}`}>{label(w)}</option>
        ))}
        <option value="view=actions">Actions</option>
        <option value="view=journey">Journey</option>
      </select>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname() || "/";
  const [openAt, setOpenAt] = useState<string | null>(null);
  const sheetOpen = openAt === pathname;
  const { pairs, workspace } = useNavData(pathname);

  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    let saved = false;
    try {
      saved = localStorage.getItem("lms-sidebar") === "collapsed";
    } catch {
      /* storage blocked */
    }
    if (saved) {
      document.documentElement.dataset.sidebar = "collapsed";
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCollapsed(true);
    }
  }, []);

  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    if (next) document.documentElement.dataset.sidebar = "collapsed";
    else delete document.documentElement.dataset.sidebar;
    try {
      localStorage.setItem("lms-sidebar", next ? "collapsed" : "expanded");
    } catch {
      /* ignore */
    }
  }

  const showNav = Boolean(user) && pathname !== "/login";
  if (!showNav || !user) {
    return (
      <div className="shell">
        <div className="app-main">{children}</div>
      </div>
    );
  }

  const groups = groupsFor(user.role, pairs);
  const all = groups.flatMap((g) => g.items);
  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const wsHref = workspace ? `/space/${workspace.id}` : null;

  // Phone: three items in the bottom bar, the rest in the sheet behind "More"
  // (admins see it as "Reports", which is most of what is in it).
  const tabs = all.slice(0, 3);
  const moreLabel = user.role === "ADMIN" ? "Reports" : "More";

  const brand = (
    <Link className="brand" href="/dashboard">
      <Image src={BASE_PATH + "/brand/rdc-logo.jpeg"} alt="RDC logo" width={72} height={44} />
      <span>RDC Margdarshan</span>
    </Link>
  );

  const signOutButton = (
    <button type="button" className="signout" onClick={() => void logout()}>
      Sign out
    </button>
  );

  return (
    <div className="shell has-nav">
      <aside className="sidebar" aria-label="Main navigation">
        <div className="sidebar-top">
          {brand}
          <button
            type="button"
            className="sidebar-toggle"
            onClick={toggleSidebar}
            aria-label={collapsed ? "Expand menu" : "Collapse menu"}
            title={collapsed ? "Expand menu" : "Collapse menu"}
          >
            {collapsed ? <ChevronsRight size={18} aria-hidden="true" /> : <ChevronsLeft size={18} aria-hidden="true" />}
          </button>
        </div>
        <nav className="side-nav">
          {groups.map((g, gi) => (
            <div className="nav-group" key={g.title ?? `g${gi}`}>
              {g.title && <div className="nav-heading">{g.title}</div>}
              {g.items.map((item) => {
                const Icon = item.icon;
                const active = isActive(item.href);
                return (
                  <div key={item.href}>
                    <Link
                      href={item.href}
                      className={active ? "active" : undefined}
                      aria-current={active ? "page" : undefined}
                      title={item.label}
                    >
                      <Icon size={20} aria-hidden="true" />
                      <span className="nav-label">{item.label}</span>
                    </Link>
                    {workspace && item.href === wsHref && (
                      <Suspense fallback={null}>
                        <WorkspaceMenu ws={workspace} />
                      </Suspense>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
          {/* An admin reading a pair they are not in: its menu still appears. */}
          {workspace && !all.some((i) => i.href === wsHref) && (
            <div className="nav-group">
              <div className="nav-heading">{workspace.title}</div>
              <Suspense fallback={null}>
                <WorkspaceMenu ws={workspace} />
              </Suspense>
            </div>
          )}
        </nav>
        <div className="side-user">
          <div className="avatar" aria-hidden="true">{initialsOf(user.name)}</div>
          <div className="side-user-text">
            <strong>{user.name}</strong>
            <span>
              {user.role === "ADMIN" ? "Administrator" : user.role === "MENTOR" ? "Mentor" : "Mentee"}
              {user.email ? ` · ${user.email}` : ""}
            </span>
          </div>
          {signOutButton}
        </div>
      </aside>

      <header className="mobile-bar">{brand}</header>
      {workspace && (
        <Suspense fallback={null}>
          <WorkspaceBar ws={workspace} />
        </Suspense>
      )}

      <nav className="tabbar" aria-label="Main navigation">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link key={item.href} href={item.href} className={active ? "active" : undefined} aria-current={active ? "page" : undefined}>
              <Icon size={22} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className={`tab-more${sheetOpen || all.slice(3).some((i) => isActive(i.href)) ? " active" : ""}`}
          aria-expanded={sheetOpen}
          onClick={() => setOpenAt(pathname)}
        >
          <MoreHorizontal size={22} aria-hidden="true" />
          <span>{moreLabel}</span>
        </button>
      </nav>

      {sheetOpen && (
        <div className="sheet-backdrop" onClick={() => setOpenAt(null)}>
          <div className="sheet" role="dialog" aria-label={moreLabel} onClick={(event) => event.stopPropagation()}>
            <div className="sheet-head">
              <div className="avatar" aria-hidden="true">{initialsOf(user.name)}</div>
              <div className="side-user-text">
                <strong>{user.name}</strong>
                <span>{user.email || user.role}</span>
              </div>
              <button type="button" className="icon-button" aria-label="Close" onClick={() => setOpenAt(null)}>
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <nav className="sheet-links">
              {groups.map((g, gi) => {
                const rest = g.items.filter((i) => !tabs.includes(i));
                if (!rest.length) return null;
                return (
                  <div key={g.title ?? `s${gi}`}>
                    {g.title && <div className="nav-heading">{g.title}</div>}
                    {rest.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          className={isActive(item.href) ? "active" : undefined}
                          onClick={() => setOpenAt(null)}
                        >
                          <Icon size={20} aria-hidden="true" />
                          {item.label}
                        </Link>
                      );
                    })}
                  </div>
                );
              })}
            </nav>
            <div className="sheet-signout">{signOutButton}</div>
          </div>
        </div>
      )}

      <div className="app-main">{children}</div>
    </div>
  );
}
