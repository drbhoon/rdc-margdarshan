import { NextRequest, NextResponse } from "next/server";
import { prisma, ensureDatabaseSchema } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { protectedRoute } from "@/lib/access";
import { effectiveRole } from "@/lib/auth-policy";
import { ensureDemoData } from "@/lib/demo-data";

export const GET = protectedRoute(async (_req: NextRequest) => {
  await ensureDatabaseSchema();
  const user = (await getSession())!;

  let pairs = await prisma.mentoringPair.findMany({
    where:
      user.role === "ADMIN"
        ? {}
        : {
            OR: [
              { menteeCode: user.employeeCode },
              { mentorCode: user.employeeCode },
            ],
          },
    include: {
      mentor: { omit: { googleSubject: true } },
      mentee: { omit: { googleSubject: true } },
      cohort: true,
      sessions: {
        orderBy: { weekNumber: "asc" },
        include: { actionItems: true },
      },
      surveys: true,
    },
    orderBy: { createdAt: "desc" },
  });

  if (user.role === "ADMIN") {
    let [cohorts, employees, allSurveys, legacyNotes] = await Promise.all([
      prisma.cohort.findMany({ orderBy: { startDate: "desc" } }),
      prisma.employee.findMany({ orderBy: { name: "asc" } }),
      prisma.surveyFeedback.findMany(),
      prisma.privateNote.findMany({
        where: { pairId: null },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    // If the database is completely empty or missing seed records, self-heal immediately
    // Sample people only where asked for (DEMO_MODE=true). On hr.rdcc.ai the
    // first administrator to open a new, empty programme must see it empty,
    // not ten invented employees.
    if (process.env.DEMO_MODE === "true" && (employees.length === 0 || pairs.length === 0)) {
      try {
        await ensureDemoData();
        [cohorts, employees, allSurveys, legacyNotes] = await Promise.all([
          prisma.cohort.findMany({ orderBy: { startDate: "desc" } }),
          prisma.employee.findMany({ orderBy: { name: "asc" } }),
          prisma.surveyFeedback.findMany(),
          prisma.privateNote.findMany({
            where: { pairId: null },
            orderBy: { createdAt: "desc" },
          }),
        ]);
        pairs = await prisma.mentoringPair.findMany({
          include: {
            mentor: { omit: { googleSubject: true } },
            mentee: { omit: { googleSubject: true } },
            cohort: true,
            sessions: {
              orderBy: { weekNumber: "asc" },
              include: { actionItems: true },
            },
            surveys: true,
          },
          orderBy: { createdAt: "desc" },
        });
      } catch (seedErr) {
        console.warn("Auto seed notice:", seedErr);
      }
    }

    const allEmployees = employees.map(
      ({ googleSubject: _googleSubject, ...e }) => ({
        ...e,
        role: effectiveRole({ ...e, googleSubject: _googleSubject }),
      }),
    );

    return NextResponse.json({
      pairs,
      cohorts,
      allEmployees,
      allSurveys,
      legacyNotes,
      totalMentees: allEmployees.filter((e) => e.role === "MENTEE").length,
      totalMentors: allEmployees.filter((e) => e.role === "MENTOR").length,
    });
  }

  const actionItems = await prisma.actionItem.findMany({
    where: { employeeCode: user.employeeCode, status: { not: "COMPLETED" } },
    orderBy: { dueDate: "asc" },
  });

  return NextResponse.json({ pair: pairs[0] ?? null, pairs, actionItems });
});
