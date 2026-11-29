"use client";
// Every report in the admin menu: Pairs, Unmatched, On schedule, Behind
// schedule, Conversation history. Same rows on screen and in the Excel file.
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Download } from "lucide-react";
import { BASE_PATH } from "@/lib/base-path";
import { useAuth } from "@/context/AuthContext";

interface Report {
  title: string;
  description: string;
  columns: Array<{ key: string; label: string }>;
  rows: Array<Record<string, string | number | null> & { pairId?: string | null }>;
  pairs?: Array<{ id: string; label: string }>;
}

const ENDABLE = ["Active", "Awaiting acceptance"];

export default function ReportPage() {
  const { report } = useParams<{ report: string }>();
  const { user, loading } = useAuth();
  const [data, setData] = useState<Report | null>(null);
  const [pairId, setPairId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const query = report === "history" && pairId ? `?pairId=${encodeURIComponent(pairId)}` : "";
  const load = useCallback(() => {
    fetch(`${BASE_PATH}/api/admin/reports/${report}${query}`, { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Could not load the report.");
        setData(j);
      })
      .catch((e) => setError(e.message));
  }, [report, query]);
  useEffect(() => {
    if (user?.role === "ADMIN") load();
  }, [user, load]);

  const endPair = async (row: Report["rows"][number]) => {
    const reason = prompt(`End the pair ${row.mentor} & ${row.mentee}? Their records are kept. Reason:`);
    if (reason === null) return;
    setBusy(true);
    setMessage("");
    try {
      const r = await fetch(`${BASE_PATH}/api/admin/pair`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TERMINATE_PAIR", pairId: row.pairId, reason: reason || "Ended by HR" }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not end the pair.");
      setMessage(`Ended. ${row.mentor} and ${row.mentee} are back on the Pairing page.`);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not end the pair.");
    } finally {
      setBusy(false);
    }
  };

  if (loading || !user) return <main className="container">Checking sign-in…</main>;
  if (user.role !== "ADMIN") return <main className="container"><p>Reports are for programme administrators.</p></main>;

  const showEnd = report === "pairs";
  return (
    <main className="container">
      <div className="page-head">
        <div>
          <h1>{data?.title ?? "Report"}</h1>
          {data && <p className="muted">{data.description}</p>}
        </div>
        <div className="actions">
          {report === "history" && data?.pairs && (
            <label className="visually-hidden" htmlFor="history-pair">Pair</label>
          )}
          {report === "history" && data?.pairs && (
            <select id="history-pair" value={pairId} onChange={(e) => { setError(""); setPairId(e.target.value); }}>
              <option value="">All pairs</option>
              {data.pairs.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          )}
          <a
            className="button secondary"
            href={`${BASE_PATH}/api/admin/reports/${report}${query}${query ? "&" : "?"}format=xlsx`}
          >
            <Download size={16} aria-hidden="true" /> Download Excel
          </a>
        </div>
      </div>
      {message && <p className="success" role="status">{message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {!data ? (
        !error && <p className="muted">Loading…</p>
      ) : !data.rows.length ? (
        <section className="card"><p className="muted" style={{ margin: 0 }}>Nothing to show.</p></section>
      ) : report === "history" ? (
        // Long notes read better as a page per pair than as a wide table; the
        // Excel download keeps the table.
        [...new Set(data.rows.map((r) => String(r.pair)))].map((pair) => (
          <section className="card" key={pair}>
            <h2 style={{ marginTop: 0 }}>{pair}</h2>
            {data.rows
              .filter((r) => r.pair === pair)
              .map((r) => (
                <div className="record" key={`${pair}-${r.week}`} style={{ marginBottom: "0.75rem" }}>
                  <h3 style={{ margin: "0 0 0.4rem" }}>
                    Week {r.week}
                    <span className="muted" style={{ fontWeight: 400 }}>
                      {" "}· {r.status}{r.meeting ? ` · met ${r.meeting}` : ""}
                    </span>
                  </h3>
                  {[
                    ["Mentee's Q&A", r.qa],
                    ["Mentor's comments", r.mentorComments],
                    ["Meeting minutes", r.minutes],
                  ]
                    .filter(([, v]) => v)
                    .map(([label, v]) => (
                      <div key={String(label)} style={{ marginTop: "0.4rem" }}>
                        <strong style={{ fontSize: "0.85rem" }}>{label}</strong>
                        <div style={{ whiteSpace: "pre-wrap" }}>{String(v)}</div>
                      </div>
                    ))}
                </div>
              ))}
          </section>
        ))
      ) : (
        <section className="card">
          <p className="muted" style={{ marginTop: 0 }}>{data.rows.length} row{data.rows.length > 1 ? "s" : ""}</p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {data.columns.map((c) => <th key={c.key}>{c.label}</th>)}
                  {showEnd && <th></th>}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r, i) => (
                  <tr key={`${r.pairId ?? ""}-${i}`}>
                    {data.columns.map((c) => {
                      const v = r[c.key] ?? "";
                      const cls =
                        c.key === "schedule" || c.key === "behind"
                          ? String(v).startsWith("Behind") || c.key === "behind"
                            ? "state-behind"
                            : String(v) === "On schedule"
                              ? "state-on"
                              : undefined
                          : undefined;
                      return (
                        <td key={c.key} className={cls} style={["qa", "mentorComments", "minutes", "note"].includes(c.key) ? { whiteSpace: "pre-wrap", minWidth: "16rem" } : undefined}>
                          {String(v)}
                        </td>
                      );
                    })}
                    {showEnd && (
                      <td>
                        {ENDABLE.includes(String(r.status)) && (
                          <button type="button" className="button secondary" disabled={busy} onClick={() => void endPair(r)}>
                            End pair
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}
