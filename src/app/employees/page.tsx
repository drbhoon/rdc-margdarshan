"use client";
// HR picks mentors and mentees from the Employee Master (active on-roll staff
// with a company e-mail) and manages who is in the programme. Adding someone
// e-mails them to complete their profile.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Mail, Search, Trash2, UserPlus } from "lucide-react";
import { BASE_PATH } from "@/lib/base-path";
import { useAuth } from "@/context/AuthContext";
import { fmtDay } from "@/lib/schedule";

interface Found {
  employeeCode: string;
  name: string;
  designation: string | null;
  location: string | null;
  email: string;
  enrolledAs: string | null;
}
interface Member {
  employeeCode: string;
  name: string;
  email: string;
  designation: string;
  location: string | null;
  role: "MENTOR" | "MENTEE";
  mentorCapacity: number;
  profileComplete: boolean;
  enrolledAt: string;
  openPairs: number;
  pairStatus: string;
}
type Pick = { role: "MENTEE" | "MENTOR"; capacity: number };

async function call(path: string, body?: unknown) {
  const r = await fetch(BASE_PATH + path, body === undefined
    ? { cache: "no-store" }
    : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Request failed.");
  return j;
}

export default function EmployeesPage() {
  const { user, loading } = useAuth();
  const [members, setMembers] = useState<Member[] | null>(null);
  const [options, setOptions] = useState<{ locations: string[]; designations: string[] }>({ locations: [], designations: [] });
  const [q, setQ] = useState("");
  const [location, setLocation] = useState("");
  const [designation, setDesignation] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [hint, setHint] = useState("");
  // Ticked rows, and the role / capacity chosen on rows not (yet) ticked.
  const [picked, setPicked] = useState<Record<string, Pick>>({});
  const [draft, setDraft] = useState<Record<string, Pick>>({});
  const [filter, setFilter] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    call("/api/admin/employees").then((j) => setMembers(j.employees)).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (user?.role !== "ADMIN") return;
    load();
    call("/api/admin/master?options=1").then(setOptions).catch(() => {});
  }, [user, load]);

  const run = async (work: () => Promise<{ message?: string } | void>) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const r = await work();
      if (r && r.message) setMessage(r.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const search = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const sp = new URLSearchParams();
      if (q.trim()) sp.set("q", q.trim());
      if (location) sp.set("location", location);
      if (designation) sp.set("designation", designation);
      const j = await call(`/api/admin/master?${sp}`);
      setFound(j.results);
      setDraft({});
      setHint(j.hint || (j.total > j.results.length ? `Showing the first ${j.results.length} of ${j.total}. Narrow the search.` : ""));
      setPicked({});
    });
  };

  const add = () =>
    run(async () => {
      const people = Object.entries(picked).map(([employeeCode, p]) => ({
        employeeCode,
        role: p.role,
        mentorCapacity: p.capacity,
      }));
      const j = await call("/api/admin/employees", { action: "ADD", people });
      setPicked({});
      setDraft({});
      setFound((f) => (f ? f.map((x) => (people.some((p) => p.employeeCode === x.employeeCode) ? { ...x, enrolledAs: "added" } : x)) : f));
      load();
      return j;
    });

  const update = (m: Member, patch: Partial<Pick>) =>
    run(async () => {
      const j = await call("/api/admin/employees", {
        action: "UPDATE",
        employeeCode: m.employeeCode,
        role: patch.role ?? m.role,
        mentorCapacity: patch.capacity ?? m.mentorCapacity,
      });
      load();
      return j;
    });

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (members || []).filter(
      (m) => !f || [m.name, m.employeeCode, m.location, m.designation, m.role].join(" ").toLowerCase().includes(f),
    );
  }, [members, filter]);

  if (loading || !user) return <main className="container">Checking sign-in…</main>;
  if (user.role !== "ADMIN") return <main className="container"><p>This page is for programme administrators.</p></main>;

  const pickedCount = Object.keys(picked).length;
  const rowOf = (code: string): Pick => picked[code] ?? draft[code] ?? { role: "MENTEE", capacity: 2 };
  const tick = (code: string, on: boolean) => {
    if (on) {
      const row = rowOf(code);
      setPicked((all) => ({ ...all, [code]: row }));
      return;
    }
    const current = picked[code];
    if (current) setDraft((d) => ({ ...d, [code]: current }));
    setPicked((all) => {
      const next = { ...all };
      delete next[code];
      return next;
    });
  };
  // Choosing a role or capacity ticks the row: that is what the person meant.
  const setRow = (code: string, row: Pick) => setPicked((all) => ({ ...all, [code]: row }));
  const addable = (found || []).filter((f) => !f.enrolledAs);
  const allTicked = addable.length > 0 && addable.every((f) => picked[f.employeeCode]);
  const incomplete = (members || []).filter((m) => !m.profileComplete).length;

  return (
    <main className="container">
      <div className="page-head">
        <div>
          <h1>Employees</h1>
          <p className="muted">Pick mentors and mentees from the Employee Master. Each person added gets an e-mail to complete their profile.</p>
        </div>
      </div>

      {message && <p className="success" role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <section className="card">
        <h2 style={{ marginTop: 0 }}>Add from the Employee Master</h2>
        <form className="filters" onSubmit={search}>
          <label>
            Name or employee code
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Sharma or RDC1234" />
          </label>
          <label>
            Location
            <select value={location} onChange={(e) => setLocation(e.target.value)}>
              <option value="">Any</option>
              {options.locations.map((l) => <option key={l}>{l}</option>)}
            </select>
          </label>
          <label>
            Designation
            <select value={designation} onChange={(e) => setDesignation(e.target.value)}>
              <option value="">Any</option>
              {options.designations.map((d) => <option key={d}>{d}</option>)}
            </select>
          </label>
          <button className="button" disabled={busy}>
            <Search size={16} aria-hidden="true" /> Search
          </button>
        </form>
        {hint && <p className="muted">{hint}</p>}
        {found && found.length === 0 && <p className="muted">No active on-roll employee with a company e-mail matches.</p>}
        {found && found.length > 0 && (
          <>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>
                      <input
                        type="checkbox"
                        aria-label="Tick everyone in this list"
                        title="Tick everyone in this list"
                        checked={allTicked}
                        disabled={!addable.length}
                        onChange={(e) => addable.forEach((f) => tick(f.employeeCode, e.target.checked))}
                      />
                    </th>
                    <th>Name</th>
                    <th>Code</th>
                    <th>Designation</th>
                    <th>Location</th>
                    <th>As</th>
                    <th>Mentees (mentor)</th>
                  </tr>
                </thead>
                <tbody>
                  {found.map((f) => {
                    const row = rowOf(f.employeeCode);
                    const enrolled = Boolean(f.enrolledAs);
                    return (
                      <tr key={f.employeeCode}>
                        <td>
                          {enrolled ? (
                            <span className="muted">{f.enrolledAs === "ADMIN" ? "Administrator" : "In programme"}</span>
                          ) : (
                            <input
                              type="checkbox"
                              aria-label={`Add ${f.name}`}
                              checked={Boolean(picked[f.employeeCode])}
                              onChange={(e) => tick(f.employeeCode, e.target.checked)}
                            />
                          )}
                        </td>
                        <td>{f.name}</td>
                        <td>{f.employeeCode}</td>
                        <td>{f.designation}</td>
                        <td>{f.location}</td>
                        <td>
                          {!enrolled && (
                            <select
                              className="compact"
                              aria-label={`Role for ${f.name}`}
                              value={row.role}
                              onChange={(e) => setRow(f.employeeCode, { ...row, role: e.target.value as Pick["role"] })}
                            >
                              <option value="MENTEE">Mentee</option>
                              <option value="MENTOR">Mentor</option>
                            </select>
                          )}
                        </td>
                        <td>
                          {!enrolled && (
                            <input
                              className="compact"
                              type="number"
                              min={1}
                              max={10}
                              aria-label={`How many mentees ${f.name} can take`}
                              value={row.role === "MENTOR" ? row.capacity : ""}
                              placeholder="—"
                              disabled={row.role !== "MENTOR"}
                              style={{ width: "4.5rem" }}
                              onChange={(e) => setRow(f.employeeCode, { ...row, capacity: Number(e.target.value) || 1 })}
                            />
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <button type="button" className="button" disabled={busy || !pickedCount} onClick={() => void add()} style={{ marginTop: "0.75rem" }}>
              <UserPlus size={16} aria-hidden="true" /> Add {pickedCount || ""} to the programme
            </button>
          </>
        )}
      </section>

      <section className="card">
        <div className="page-head" style={{ margin: "0 0 0.75rem" }}>
          <h2 style={{ margin: 0 }}>In the programme ({members?.length ?? 0})</h2>
          <div className="actions">
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter this list" aria-label="Filter the programme list" />
            <button type="button" className="button secondary" disabled={busy || !incomplete} onClick={() => void run(() => call("/api/admin/employees", { action: "REMIND_INCOMPLETE" }))}>
              <Mail size={16} aria-hidden="true" /> Remind {incomplete} with incomplete profile
            </button>
          </div>
        </div>
        {!members ? (
          <p className="muted">Loading…</p>
        ) : !members.length ? (
          <p className="muted">Nobody yet. Search the Employee Master above and add mentors and mentees.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Code</th>
                  <th>Role</th>
                  <th>Mentees (mentor)</th>
                  <th>Location</th>
                  <th>Profile</th>
                  <th>Pair</th>
                  <th>Added</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((m) => (
                  <tr key={m.employeeCode}>
                    <td>
                      {m.name}
                      <div className="muted" style={{ fontSize: "0.8rem" }}>{m.designation}</div>
                    </td>
                    <td>{m.employeeCode}</td>
                    <td>
                      <select
                        aria-label={`Role of ${m.name}`}
                        value={m.role}
                        disabled={busy || m.openPairs > 0}
                        title={m.openPairs ? "End this person's pair before changing their role" : undefined}
                        onChange={(e) => void update(m, { role: e.target.value as Pick["role"] })}
                      >
                        <option value="MENTEE">Mentee</option>
                        <option value="MENTOR">Mentor</option>
                      </select>
                    </td>
                    <td>
                      {m.role === "MENTOR" ? (
                        <input
                          type="number"
                          min={1}
                          max={10}
                          defaultValue={m.mentorCapacity}
                          aria-label={`How many mentees ${m.name} can take`}
                          style={{ width: "5rem" }}
                          onBlur={(e) => {
                            const v = Number(e.target.value);
                            if (v && v !== m.mentorCapacity) void update(m, { capacity: v });
                          }}
                        />
                      ) : (
                        ""
                      )}
                      {m.role === "MENTOR" && <span className="muted"> ({m.openPairs} paired)</span>}
                    </td>
                    <td>{m.location}</td>
                    <td className={m.profileComplete ? "state-on" : "state-wait"}>{m.profileComplete ? "Complete" : "Not yet"}</td>
                    <td>{m.pairStatus}</td>
                    <td>{fmtDay(m.enrolledAt)}</td>
                    <td>
                      <button
                        type="button"
                        className="icon-button"
                        disabled={busy || m.openPairs > 0}
                        title={m.openPairs ? "End this person's pair first" : `Remove ${m.name} from the programme`}
                        aria-label={`Remove ${m.name} from the programme`}
                        onClick={() => {
                          if (confirm(`Remove ${m.name} from the programme? Past records are kept.`))
                            void run(async () => {
                              const j = await call("/api/admin/employees", { action: "REMOVE", employeeCode: m.employeeCode });
                              load();
                              return j;
                            });
                        }}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
