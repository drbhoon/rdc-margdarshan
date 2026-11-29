"use client";
// HR pairs each mentee with a mentor. Mentors are listed best suggestion
// first (only those with a completed profile and a free place); HR decides.
// Both then accept from their dashboard; the 12 weeks start when both have.
import { useCallback, useEffect, useState } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { useAuth } from "@/context/AuthContext";
import { fmtDay } from "@/lib/schedule";

interface Mentor {
  employeeCode: string;
  name: string;
  designation: string;
  location: string | null;
  freePlaces: number;
  score: number | null;
}
interface Mentee {
  employeeCode: string;
  name: string;
  designation: string;
  location: string | null;
  profileComplete: boolean;
  mentors: Mentor[];
}
interface Awaiting {
  id: string;
  mentor: { name: string };
  mentee: { name: string };
  createdAt: string;
  mentorAccepted: boolean;
  menteeAccepted: boolean;
}

async function call(path: string, body?: unknown) {
  const r = await fetch(BASE_PATH + path, body === undefined
    ? { cache: "no-store" }
    : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Request failed.");
  return j;
}

export default function PairingPage() {
  const { user, loading } = useAuth();
  const [data, setData] = useState<{ mentees: Mentee[]; awaiting: Awaiting[]; mentorsWithoutProfile: number } | null>(null);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    call("/api/admin/pairing")
      .then((j) => {
        setData(j);
        // Pre-select the best suggestion for each mentee.
        setChoice(Object.fromEntries((j.mentees as Mentee[]).filter((m) => m.mentors[0]).map((m) => [m.employeeCode, m.mentors[0].employeeCode])));
      })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (user?.role === "ADMIN") load();
  }, [user, load]);

  const run = async (work: () => Promise<{ message?: string }>) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const j = await work();
      setMessage(j.message || "Saved.");
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  if (loading || !user) return <main className="container">Checking sign-in…</main>;
  if (user.role !== "ADMIN") return <main className="container"><p>This page is for programme administrators.</p></main>;

  const ready = data?.mentees.filter((m) => m.profileComplete) ?? [];
  const waitingProfile = data?.mentees.filter((m) => !m.profileComplete) ?? [];

  return (
    <main className="container">
      <div className="page-head">
        <div>
          <h1>Pairing</h1>
          <p className="muted">
            Choose a mentor for each mentee. Best suggestions come first. Both get an e-mail and must accept; the 12 weeks start when they have.
          </p>
        </div>
      </div>
      {message && <p className="success" role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {!data ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <section className="card">
            <h2 style={{ marginTop: 0 }}>Mentees ready to pair ({ready.length})</h2>
            {data.mentorsWithoutProfile > 0 && (
              <p className="muted">
                {data.mentorsWithoutProfile} mentor{data.mentorsWithoutProfile > 1 ? "s have" : " has"} not completed their profile yet and cannot be offered.
              </p>
            )}
            {!ready.length ? (
              <p className="muted">Nobody is waiting. Mentees appear here once HR has added them and they have completed their profile.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Mentee</th>
                      <th>Location</th>
                      <th>Mentor</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {ready.map((m) => (
                      <tr key={m.employeeCode}>
                        <td>
                          {m.name}
                          <div className="muted" style={{ fontSize: "0.8rem" }}>{m.designation}</div>
                        </td>
                        <td>{m.location}</td>
                        <td>
                          {m.mentors.length ? (
                            <select
                              aria-label={`Mentor for ${m.name}`}
                              value={choice[m.employeeCode] || ""}
                              onChange={(e) => setChoice((c) => ({ ...c, [m.employeeCode]: e.target.value }))}
                            >
                              {m.mentors.map((x, i) => (
                                <option key={x.employeeCode} value={x.employeeCode}>
                                  {x.name}
                                  {x.score !== null ? ` · ${Math.round(x.score * 100)}% match` : ""}
                                  {` · ${x.freePlaces} place${x.freePlaces > 1 ? "s" : ""} free`}
                                  {x.location ? ` · ${x.location}` : ""}
                                  {i === 0 ? " (suggested)" : ""}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="state-wait">No mentor with a free place and a complete profile</span>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="button"
                            disabled={busy || !choice[m.employeeCode]}
                            onClick={() =>
                              void run(() =>
                                call("/api/admin/pair", { action: "CREATE_PAIR", mentorCode: choice[m.employeeCode], menteeCode: m.employeeCode }),
                              )
                            }
                          >
                            Pair
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {waitingProfile.length > 0 && (
              <p className="muted" style={{ marginTop: "0.75rem" }}>
                Waiting for their profile before they can be paired: {waitingProfile.map((m) => m.name).join(", ")}.
              </p>
            )}
          </section>

          <section className="card">
            <h2 style={{ marginTop: 0 }}>Waiting for acceptance ({data.awaiting.length})</h2>
            {!data.awaiting.length ? (
              <p className="muted">No pair is waiting.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Mentor</th>
                      <th>Mentee</th>
                      <th>Paired on</th>
                      <th>Mentor</th>
                      <th>Mentee</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.awaiting.map((p) => (
                      <tr key={p.id}>
                        <td>{p.mentor.name}</td>
                        <td>{p.mentee.name}</td>
                        <td>{fmtDay(p.createdAt)}</td>
                        <td className={p.mentorAccepted ? "state-on" : "state-wait"}>{p.mentorAccepted ? "Accepted" : "Not yet"}</td>
                        <td className={p.menteeAccepted ? "state-on" : "state-wait"}>{p.menteeAccepted ? "Accepted" : "Not yet"}</td>
                        <td>
                          <button
                            type="button"
                            className="button secondary"
                            disabled={busy}
                            onClick={() => {
                              const reason = prompt(`Cancel the pairing of ${p.mentor.name} and ${p.mentee.name}? Reason:`);
                              if (reason !== null)
                                void run(() => call("/api/admin/pair", { action: "REJECT_PAIR", pairId: p.id, reason: reason || "Cancelled by HR" }));
                            }}
                          >
                            Cancel
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
