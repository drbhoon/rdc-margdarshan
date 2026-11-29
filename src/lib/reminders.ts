// Monday reminders (Dr Bhoon, 2026-11-29: automatic, no button). Every Monday
// from 09:00 India time, each active pair that is behind, or whose current week
// is not completed yet, gets one e-mail each to mentor and mentee. One run per
// week: the run is recorded in AuditLog before any e-mail goes, under a lock,
// so two app instances or a restart can never send twice.
import { prisma } from "@/lib/db";
import { snapshot } from "@/lib/programme";
import { sendWeeklyReminderEmail } from "@/lib/email";
import { WEEKS } from "@/lib/schedule";

export const WEEK_THEMES: Record<number, string> = {
  1: "Agreement & expectations",
  2: "Communication & assertiveness",
  3: "Skills & strengths",
  4: "Career direction & planning",
  5: "Focus & resource responsibility",
  6: "Midpoint review & feedback",
  7: "Stakeholder relationships & trust",
  8: "Problem solving & asset care",
  9: "Difficult conversations",
  10: "Teamwork & delegation",
  11: "Sustaining progress & safety",
  12: "Growth review & next steps",
};

const IST = 5.5 * 3_600_000;

/** Monday 00:00 India time of the week containing `now`, as a UTC Date. */
export function istWeekStart(now: Date): Date {
  const ist = new Date(now.getTime() + IST);
  const day = (ist.getUTCDay() + 6) % 7; // Monday = 0
  const mondayIst = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - day);
  return new Date(mondayIst - IST);
}

/**
 * True on Mondays from 09:00 to midnight India time. Only Monday: a deploy on
 * a Wednesday must not send a surprise batch.
 */
export function reminderDue(now: Date): boolean {
  const sinceMonday = now.getTime() - istWeekStart(now).getTime();
  return sinceMonday >= 9 * 3_600_000 && sinceMonday < 24 * 3_600_000;
}

/** Who would be reminded now, and about which week. */
export async function reminderTargets(now = new Date()) {
  const snap = await snapshot(now);
  return snap.active
    .filter((p) => p.schedule.state !== "finished")
    .map((p) => {
      const s = p.schedule;
      const behind = s.missed.length > 0;
      const week = behind ? s.missed[0] : Math.min(s.currentWeek, WEEKS);
      const open = behind || !s.completed.includes(week);
      return { p, week, behind, open };
    })
    .filter((t) => t.open);
}

export async function runWeeklyReminders(now = new Date()): Promise<{ ran: boolean; pairs: number; mailed: number }> {
  // The run is keyed by the Monday it belongs to, not by when the row was
  // written, so it is once per week whatever the clock says.
  const weekKey = `week:${istWeekStart(now).toISOString().slice(0, 10)}`;
  const claimed = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(70140915)::text`;
    const done = await tx.auditLog.findFirst({
      where: { action: "WEEKLY_REMINDER_RUN", details: { contains: weekKey } },
    });
    if (done) return null;
    return tx.auditLog.create({
      data: { action: "WEEKLY_REMINDER_RUN", performedByCode: null, details: JSON.stringify({ week: weekKey, status: "sending" }) },
    });
  });
  if (!claimed) return { ran: false, pairs: 0, mailed: 0 };

  const targets = await reminderTargets(now);
  let mailed = 0;
  for (const { p, week, behind } of targets) {
    const label = behind
      ? `Behind schedule: Week ${week} is over and not completed (${p.schedule.behindBy} week${p.schedule.behindBy > 1 ? "s" : ""} behind)`
      : "Due this week";
    for (const [who, other, roleLabel] of [
      [p.mentor, p.mentee, "Mentor"],
      [p.mentee, p.mentor, "Mentee"],
    ] as const) {
      try {
        await sendWeeklyReminderEmail({
          to: who.email,
          name: who.name,
          roleLabel,
          counterpartName: other.name,
          pairId: p.id,
          employeeCode: who.employeeCode,
          weekNumber: week,
          weekTheme: WEEK_THEMES[week] || `Week ${week}`,
          sessionStatusLabel: label,
          scheduledTimeText: null,
          completedCount: p.schedule.completed.length,
        });
        mailed++;
      } catch (err) {
        console.error("[reminders] e-mail failed:", err instanceof Error ? err.message : err);
      }
    }
  }
  await prisma.auditLog.update({
    where: { id: claimed.id },
    data: { details: JSON.stringify({ week: weekKey, status: "done", pairs: targets.length, mailed }) },
  });
  console.log(`[reminders] Monday run: ${targets.length} pairs, ${mailed} e-mails`);
  return { ran: true, pairs: targets.length, mailed };
}

/** Called every few minutes by src/instrumentation.ts. */
export async function reminderTick(now = new Date()) {
  if (!reminderDue(now)) return;
  try {
    await runWeeklyReminders(now);
  } catch (err) {
    console.error("[reminders] run failed:", err instanceof Error ? err.message : err);
  }
}
