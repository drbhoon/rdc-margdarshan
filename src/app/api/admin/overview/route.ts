// The admin dashboard: counts only, each one matching a report or page.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { protectedRoute } from "@/lib/access";
import { snapshot } from "@/lib/programme";

export const GET = protectedRoute(async () => {
  const snap = await snapshot();
  const lastReminder = await prisma.auditLog.findFirst({
    where: { action: "WEEKLY_REMINDER_RUN" },
    orderBy: { timestamp: "desc" },
  });
  let reminder: { at: string; mailed: number; pairs: number } | null = null;
  if (lastReminder) {
    try {
      const d = JSON.parse(lastReminder.details || "{}");
      reminder = { at: lastReminder.timestamp.toISOString(), mailed: d.mailed ?? 0, pairs: d.pairs ?? 0 };
    } catch {
      reminder = { at: lastReminder.timestamp.toISOString(), mailed: 0, pairs: 0 };
    }
  }
  return NextResponse.json({
    counts: {
      mentors: snap.mentors.length,
      mentees: snap.mentees.length,
      awaitingProfile: snap.awaitingProfile.length,
      readyToPair: snap.unpairedMentees.filter((m) => m.profileComplete).length,
      unmatched: snap.unpairedMentees.length + snap.mentorsWithRoom.length,
      awaitingAcceptance: snap.awaiting.length,
      active: snap.active.length,
      onSchedule: snap.onSchedule.length,
      behind: snap.behind.length,
      finished: snap.active.filter((p) => p.schedule.state === "finished").length,
    },
    reminder,
  });
});
