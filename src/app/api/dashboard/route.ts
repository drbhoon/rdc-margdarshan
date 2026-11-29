// A mentor's or mentee's dashboard: am I in the programme, is my profile
// done, my pairs (with what this week needs) and my open action items.
// Administrators use /api/admin/overview instead.
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { protectedRoute } from "@/lib/access";
import { schedule, WEEKS } from "@/lib/schedule";

export const GET = protectedRoute(async () => {
  const user = (await getSession())!;
  const me = await prisma.employee.findUniqueOrThrow({ where: { employeeCode: user.employeeCode } });

  const pairs = await prisma.mentoringPair.findMany({
    where: {
      OR: [{ menteeCode: user.employeeCode }, { mentorCode: user.employeeCode }],
      status: { not: "DECLINED" },
    },
    include: {
      mentor: { select: { name: true, designation: true, location: true } },
      mentee: { select: { name: true, designation: true, location: true } },
      sessions: { select: { weekNumber: true, status: true, scheduledTime: true, updatedAt: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  const actionItems = await prisma.actionItem.findMany({
    where: { employeeCode: user.employeeCode, status: { not: "COMPLETED" } },
    include: { session: { select: { pairId: true, weekNumber: true } } },
    orderBy: { dueDate: "asc" },
    take: 20,
  });

  return NextResponse.json({
    enrolled: Boolean(me.enrolledAt),
    profileComplete: Boolean(me.discStyle),
    role: user.role,
    pairs: pairs.map((p) => {
      const asMentor = p.mentorCode === user.employeeCode;
      const s = schedule(p);
      const thisWeek = Math.min(s.currentWeek, WEEKS);
      const thisSession = p.sessions.find((x) => x.weekNumber === thisWeek);
      return {
        id: p.id,
        status: p.status,
        as: asMentor ? "mentor" : "mentee",
        counterpart: asMentor ? p.mentee : p.mentor,
        iAccepted: Boolean(asMentor ? p.mentorAcceptedAt : p.menteeAcceptedAt),
        otherAccepted: Boolean(asMentor ? p.menteeAcceptedAt : p.mentorAcceptedAt),
        endReason: p.declineReason,
        schedule: {
          state: s.state,
          start: s.start,
          currentWeek: thisWeek,
          due: s.currentDue,
          behindBy: s.behindBy,
          missed: s.missed,
          completed: s.completed.length,
          thisWeekScheduled: thisSession?.scheduledTime ?? null,
          thisWeekDone: thisSession?.status === "COMPLETED",
        },
      };
    }),
    actionItems: actionItems.map((a) => ({
      id: a.id,
      title: a.title,
      dueDate: a.dueDate,
      status: a.status,
      pairId: a.session?.pairId ?? null,
      week: a.session?.weekNumber ?? null,
    })),
  });
});
