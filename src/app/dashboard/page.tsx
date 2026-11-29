"use client";
// One screen, no scrolling through sections (Dr Bhoon, 2026-11-29).
// HR: the programme in numbers; each number opens its report or page.
// Mentor / mentee: what needs doing now, and nothing else.
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarCheck,
  CalendarX,
  Handshake,
  Hourglass,
  ListChecks,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";
import { BASE_PATH, navChanged } from "@/lib/base-path";
import { useAuth } from "@/context/AuthContext";
import { StatTile } from "@/components/admin-ui";
import { fmtDay } from "@/lib/schedule";

interface Overview {
  counts: Record<string, number>;
  reminder: { at: string; mailed: number; pairs: number } | null;
}

function AdminDashboard() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch(BASE_PATH + "/api/admin/overview", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not load the programme.");
        setData(j);
      })
      .catch((e) => setError(e.message));
  }, []);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  const c = data.counts;
  const empty = c.mentors + c.mentees === 0;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Margdarshan</h1>
          <p className="muted">
            {empty
              ? "Nobody is in the programme yet. Start with Employees in the menu: pick mentors and mentees from the Employee Master."
              : `${c.mentors} mentors and ${c.mentees} mentees in the programme.`}
          </p>
        </div>
      </div>
      <div className="dash-grid">
        <StatTile icon={Users} tone="blue" value={c.mentors + c.mentees} label="In the programme" href="/employees" />
        <StatTile icon={Hourglass} tone="amber" value={c.awaitingProfile} label="Profile not complete" href="/employees" />
        <StatTile icon={UserCheck} tone="teal" value={c.readyToPair} label="Mentees ready to pair" href="/pairing" />
        <StatTile icon={Handshake} tone="purple" value={c.awaitingAcceptance} label="Pairs awaiting acceptance" href="/pairing" />
        <StatTile icon={ListChecks} tone="blue" value={c.active} label="Active pairs" href="/reports/pairs" />
        <StatTile icon={CalendarCheck} tone="teal" value={c.onSchedule} label="On schedule" href="/reports/on-schedule" />
        <StatTile icon={CalendarX} tone="amber" value={c.behind} label="Behind schedule" href="/reports/behind" />
        <StatTile icon={UserX} tone="purple" value={c.unmatched} label="Unmatched" href="/reports/unmatched" />
      </div>
      <p className="muted" style={{ marginTop: "1rem" }}>
        Monday reminders:{" "}
        {data.reminder
          ? `last sent ${fmtDay(data.reminder.at)}, ${data.reminder.mailed} e-mails to ${data.reminder.pairs} pairs.`
          : "none sent yet. They go out automatically every Monday from 9 am to pairs whose week is not completed."}
      </p>
    </>
  );
}

interface MyPair {
  id: string;
  status: string;
  as: "mentor" | "mentee";
  counterpart: { name: string; designation: string; location: string | null };
  iAccepted: boolean;
  otherAccepted: boolean;
  endReason: string | null;
  schedule: {
    state: string;
    start: string | null;
    currentWeek: number;
    due: string | null;
    behindBy: number;
    missed: number[];
    completed: number;
    thisWeekScheduled: string | null;
    thisWeekDone: boolean;
  };
}
interface Mine {
  enrolled: boolean;
  profileComplete: boolean;
  pairs: MyPair[];
  actionItems: Array<{ id: string; title: string; dueDate: string; status: string; week: number | null }>;
}

const AWAITING = ["PROPOSED", "PENDING_ACCEPTANCE", "ACCEPTED"];

function PairCard({ p, onChanged }: { p: MyPair; onChanged: () => void }) {
  const router = useRouter();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const other = p.as === "mentor" ? "mentee" : "mentor";

  const respond = async (action: "ACCEPT" | "DECLINE") => {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(`${BASE_PATH}/api/pair/${p.id}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, declineReason: reason }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not save your answer.");
      onChanged();
      navChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save your answer.");
    } finally {
      setBusy(false);
    }
  };

  const who = (
    <>
      <strong>{p.counterpart.name}</strong>
      <span className="muted">
        {" "}
        · your {other} · {p.counterpart.designation}
        {p.counterpart.location ? `, ${p.counterpart.location}` : ""}
      </span>
    </>
  );

  if (AWAITING.includes(p.status)) {
    return (
      <section className="card">
        <p style={{ marginTop: 0 }}>{who}</p>
        {p.iAccepted ? (
          <p className="muted">You have accepted. Waiting for {p.counterpart.name} to accept; the 12 weeks start then.</p>
        ) : (
          <>
            <p>HR has paired you. Please accept, or decline with a reason. The 12 weeks start when you both accept.</p>
            {declining ? (
              <div className="form">
                <label>
                  Why are you declining?
                  <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={500} />
                </label>
                <div style={{ display: "flex", gap: "0.5rem" }}>
                  <button type="button" className="button danger" disabled={busy} onClick={() => void respond("DECLINE")}>
                    Decline
                  </button>
                  <button type="button" className="button secondary" disabled={busy} onClick={() => setDeclining(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <button type="button" className="button" disabled={busy} onClick={() => void respond("ACCEPT")}>
                  Accept
                </button>
                <button type="button" className="button secondary" disabled={busy} onClick={() => setDeclining(true)}>
                  Decline
                </button>
              </div>
            )}
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
    );
  }

  if (p.status === "TERMINATED") {
    return (
      <section className="card">
        <p style={{ marginTop: 0 }}>{who}</p>
        <p className="muted">This pair was ended by HR{p.endReason ? `: ${p.endReason}` : ""}. Its records stay readable.</p>
      </section>
    );
  }

  const s = p.schedule;
  const week = s.currentWeek;
  return (
    <section className="card">
      <p style={{ marginTop: 0 }}>{who}</p>
      {s.state === "finished" ? (
        <p className="state-on">All 12 weeks completed.</p>
      ) : (
        <>
          <p style={{ margin: "0.25rem 0" }}>
            <strong>Week {week} of 12</strong> · meeting due by {s.due ? fmtDay(new Date(new Date(s.due).getTime() - 86400000)) : "—"} ·{" "}
            {s.thisWeekDone ? (
              <span className="state-on">done</span>
            ) : s.thisWeekScheduled ? (
              <>meeting set for {fmtDay(s.thisWeekScheduled)}</>
            ) : (
              <span className="state-wait">no meeting date yet</span>
            )}
          </p>
          {s.state === "behind" ? (
            <p className="state-behind" style={{ margin: "0.25rem 0" }}>
              Behind schedule: week{s.missed.length > 1 ? "s" : ""} {s.missed.join(", ")} not completed.
            </p>
          ) : (
            <p className="state-on" style={{ margin: "0.25rem 0" }}>On schedule · {s.completed}/12 weeks completed</p>
          )}
          <button
            type="button"
            className="button"
            style={{ marginTop: "0.5rem" }}
            onClick={() => router.push(`/space/${p.id}?week=${s.state === "behind" ? s.missed[0] : week}`)}
          >
            {s.state === "behind" ? `Open week ${s.missed[0]}` : `Open week ${week}`}
          </button>
        </>
      )}
    </section>
  );
}

function MemberDashboard() {
  const router = useRouter();
  const { user } = useAuth();
  const [data, setData] = useState<Mine | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => {
    fetch(BASE_PATH + "/api/dashboard", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not load your dashboard.");
        setData(j);
      })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => load(), [load]);
  if (error) return <p className="error" role="alert">{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Hello, {user?.name.split(" ")[0]}</h1>
          <p className="muted">Margdarshan · 12-week mentoring, one meeting every week.</p>
        </div>
      </div>
      {!data.enrolled && !data.pairs.length ? (
        <section className="card">
          <p style={{ margin: 0 }}>
            You are not part of the Margdarshan programme yet. HR adds mentors and mentees; you will get an e-mail
            when you are added.
          </p>
        </section>
      ) : (
        <>
          {!data.profileComplete && (
            <section className="card">
              <h2 style={{ marginTop: 0 }}>Complete your profile</h2>
              <p>HR can pair you only after your profile and the short DISC questionnaire are done. It takes about 5 minutes.</p>
              <button type="button" className="button" onClick={() => router.push("/onboarding")}>
                Complete my profile
              </button>
            </section>
          )}
          {data.profileComplete && !data.pairs.length && (
            <section className="card">
              <p style={{ margin: 0 }}>Your profile is complete. HR will pair you; you will get an e-mail to accept.</p>
            </section>
          )}
          {data.pairs.map((p) => (
            <PairCard key={p.id} p={p} onChanged={load} />
          ))}
          {data.actionItems.length > 0 && (
            <section className="card">
              <h2 style={{ marginTop: 0 }}>My open actions</h2>
              <ul style={{ margin: 0, paddingLeft: "1.2rem" }}>
                {data.actionItems.map((a) => (
                  <li key={a.id}>
                    {a.title}
                    <span className="muted">
                      {" "}
                      · due {fmtDay(a.dueDate)}
                      {a.week ? ` · week ${a.week}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </>
  );
}

export default function Dashboard() {
  const { user, loading } = useAuth();
  if (loading || !user) return <main className="container">Checking sign-in…</main>;
  return <main className="container">{user.role === "ADMIN" ? <AdminDashboard /> : <MemberDashboard />}</main>;
}
