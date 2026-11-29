// What the left menu (and the phone bars) show for the signed-in person: their
// pairs by name and, when a pair is open (?pair=), its twelve weeks with ticks
// and missed marks. Pair membership is checked here exactly as in
// lib/access.ts.
import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureDatabaseSchema } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { canReadPair } from "@/lib/access";
import { schedule } from "@/lib/schedule";

export async function GET(req: NextRequest) {
  await ensureDatabaseSchema();
  const user = await getSession();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const me = await prisma.employee.findUnique({ where: { employeeCode: user.employeeCode } });
  const mine = await prisma.mentoringPair.findMany({
    where: {
      OR: [{ mentorCode: user.employeeCode }, { menteeCode: user.employeeCode }],
      status: { not: "DECLINED" },
    },
    include: { mentor: { select: { name: true } }, mentee: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  const pairs = mine.map((p) => {
    const asMentor = p.mentorCode === user.employeeCode;
    return {
      id: p.id,
      status: p.status,
      as: asMentor ? "mentor" : "mentee",
      name: asMentor ? p.mentee.name : p.mentor.name,
    };
  });

  let workspace = null;
  const pairId = req.nextUrl.searchParams.get("pair");
  if (pairId) {
    const p = await prisma.mentoringPair.findUnique({
      where: { id: pairId },
      include: {
        mentor: { select: { name: true } },
        mentee: { select: { name: true } },
        sessions: { select: { weekNumber: true, status: true, scheduledTime: true, updatedAt: true } },
      },
    });
    if (p && canReadPair(user, p)) {
      const s = schedule(p);
      // The week the page opens on: the first not yet done, as the workspace
      // itself does. Behind schedule, that is a past week to catch up on.
      const focusWeek =
        p.sessions
          .filter((x) => x.status !== "COMPLETED" && x.status !== "MISSED")
          .map((x) => x.weekNumber)
          .sort((a, b) => a - b)[0] ?? 12;
      workspace = {
        focusWeek,
        catchUp: Boolean(s.start) && focusWeek < Math.min(s.currentWeek, 12),
        id: p.id,
        status: p.status,
        title: `${p.mentor.name} & ${p.mentee.name}`,
        currentWeek: s.currentWeek,
        weeks: Array.from({ length: 12 }, (_, i) => {
          const w = i + 1;
          const session = p.sessions.find((x) => x.weekNumber === w);
          return {
            week: w,
            state:
              session?.status === "COMPLETED"
                ? "done"
                : s.missed.includes(w) || session?.status === "MISSED"
                  ? "missed"
                  : w === s.currentWeek && s.start
                    ? "current"
                    : "open",
          };
        }),
      };
    }
  }

  return NextResponse.json(
    { enrolled: Boolean(me?.enrolledAt), pairs, workspace },
    { headers: { "Cache-Control": "no-store" } },
  );
}
