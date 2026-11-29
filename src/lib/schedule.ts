// The one-meeting-a-week rule (Dr Bhoon, 2026-11-29):
//  - a pair's 12-week clock starts the day the pair became active, i.e. when
//    the second of mentor and mentee accepted;
//  - week N is the 7 days from start + 7(N-1) days;
//  - a week counts only once the mentor has marked it Completed;
//  - a pair is behind as soon as any week whose 7 days are over is not
//    completed. No grace.
// Everything that judges a pair (dashboard, reports, reminders, workspace)
// goes through these functions so they can never disagree.

export const WEEKS = 12;
const DAY = 86_400_000;
const WEEK = 7 * DAY;

export interface ScheduleInput {
  status: string;
  mentorAcceptedAt?: Date | string | null;
  menteeAcceptedAt?: Date | string | null;
  sessions: Array<{ weekNumber: number; status: string; scheduledTime?: Date | string | null; updatedAt?: Date | string | null }>;
}

export interface Schedule {
  /** When week 1 began; null until both have accepted. */
  start: Date | null;
  /** The week running today, 1-12; 13 once all twelve windows are over. */
  currentWeek: number;
  /** Weeks whose 7 days are over. */
  weeksDue: number;
  completed: number[];
  /** Weeks that are over but not completed: the reason a pair is behind. */
  missed: number[];
  behindBy: number;
  /** "not_started" | "on_schedule" | "behind" | "finished" */
  state: "not_started" | "on_schedule" | "behind" | "finished";
  /** Start and end (exclusive) of each week, for display. */
  window: (week: number) => { from: Date; to: Date } | null;
  /** End of the current week, when the current week's meeting is due by. */
  currentDue: Date | null;
}

const asDate = (v: Date | string | null | undefined) =>
  v ? (v instanceof Date ? v : new Date(v)) : null;

export function pairStart(p: Pick<ScheduleInput, "status" | "mentorAcceptedAt" | "menteeAcceptedAt">): Date | null {
  const a = asDate(p.mentorAcceptedAt), b = asDate(p.menteeAcceptedAt);
  if (!a || !b) return null;
  if (!["ACTIVE", "TERMINATED"].includes(p.status)) return null;
  return a > b ? a : b;
}

export function schedule(p: ScheduleInput, now: Date = new Date()): Schedule {
  const start = pairStart(p);
  const completed = p.sessions
    .filter((s) => s.status === "COMPLETED")
    .map((s) => s.weekNumber)
    .sort((x, y) => x - y);
  const window = (week: number) =>
    start && week >= 1 && week <= WEEKS
      ? { from: new Date(start.getTime() + (week - 1) * WEEK), to: new Date(start.getTime() + week * WEEK) }
      : null;
  if (!start) {
    return { start, currentWeek: 1, weeksDue: 0, completed, missed: [], behindBy: 0, state: "not_started", window, currentDue: null };
  }
  const elapsed = Math.max(0, now.getTime() - start.getTime());
  const weeksDue = Math.min(WEEKS, Math.floor(elapsed / WEEK));
  const currentWeek = Math.min(WEEKS + 1, weeksDue + 1);
  const missed: number[] = [];
  for (let w = 1; w <= weeksDue; w++) if (!completed.includes(w)) missed.push(w);
  const state =
    completed.length >= WEEKS ? "finished" : missed.length ? "behind" : "on_schedule";
  return {
    start,
    currentWeek,
    weeksDue,
    completed,
    missed,
    behindBy: missed.length,
    state,
    window,
    currentDue: currentWeek <= WEEKS ? window(currentWeek)!.to : null,
  };
}

/** Latest meeting the mentor has marked completed, if any. */
export function lastMeeting(p: ScheduleInput): Date | null {
  let last: Date | null = null;
  for (const s of p.sessions) {
    if (s.status !== "COMPLETED") continue;
    const d = asDate(s.scheduledTime) || asDate(s.updatedAt);
    if (d && (!last || d > last)) last = d;
  }
  return last;
}

export const fmtDay = (d: Date | string | null | undefined) =>
  d
    ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })
    : "";
