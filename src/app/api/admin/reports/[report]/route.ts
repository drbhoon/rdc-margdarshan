// The five reports in the admin menu. Each answers JSON for the page and, with
// ?format=xlsx, the very same rows as an Excel file, so what HR downloads is
// what HR saw.
import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/db";
import { protectedRoute, AccessError } from "@/lib/access";
import { snapshot, type PairRow } from "@/lib/programme";
import { stillActive } from "@/lib/master";
import { fmtDay, WEEKS } from "@/lib/schedule";

type Column = { key: string; label: string; width?: number };
type Row = Record<string, string | number | null> & { pairId?: string | null };
interface Report {
  title: string;
  description: string;
  columns: Column[];
  rows: Row[];
  pairs?: Array<{ id: string; label: string }>;
}

const STATUS: Record<string, string> = {
  PROPOSED: "Awaiting acceptance",
  PENDING_ACCEPTANCE: "Awaiting acceptance",
  ACCEPTED: "Awaiting acceptance",
  ACTIVE: "Active",
  TERMINATED: "Ended by HR",
  DECLINED: "Declined",
};

const scheduleText = (p: PairRow) =>
  p.status !== "ACTIVE"
    ? ""
    : p.schedule.state === "finished"
      ? "Finished"
      : p.schedule.state === "behind"
        ? `Behind by ${p.schedule.behindBy} week${p.schedule.behindBy > 1 ? "s" : ""}`
        : "On schedule";

const lastDay = (to: Date) => new Date(to.getTime() - 86_400_000);

async function build(name: string, req: NextRequest): Promise<Report> {
  const snap = await snapshot();

  if (name === "pairs") {
    const codes = [...new Set(snap.open.flatMap((p) => [p.mentor.employeeCode, p.mentee.employeeCode]))];
    const active = await stillActive(codes);
    const left = (code: string) => active !== null && !active.has(code.toUpperCase());
    return {
      title: "Pairs",
      description: "Every mentor and mentee pair, newest first, with where each stands.",
      columns: [
        { key: "mentorShown", label: "Mentor", width: 34 },
        { key: "menteeShown", label: "Mentee", width: 34 },
        { key: "status", label: "Status", width: 18 },
        { key: "started", label: "Started", width: 14 },
        { key: "completed", label: "Weeks completed", width: 10 },
        { key: "schedule", label: "Schedule", width: 18 },
        { key: "lastMeeting", label: "Last meeting", width: 14 },
        { key: "note", label: "Note", width: 40 },
      ],
      rows: snap.pairs.map((p) => {
        const leavers = [p.mentor, p.mentee]
          .filter((x) => (["ACTIVE", ...["PROPOSED", "PENDING_ACCEPTANCE", "ACCEPTED"]].includes(p.status)) && left(x.employeeCode))
          .map((x) => `${x.name} is no longer active in the Employee Master`);
        const waitingOn = ["PROPOSED", "PENDING_ACCEPTANCE", "ACCEPTED"].includes(p.status)
          ? [!p.mentorAcceptedAt && "mentor", !p.menteeAcceptedAt && "mentee"].filter(Boolean).join(" and ")
          : "";
        return {
          pairId: p.id,
          mentor: p.mentor.name,
          mentee: p.mentee.name,
          mentorShown: p.mentor.location ? `${p.mentor.name} (${p.mentor.location})` : p.mentor.name,
          menteeShown: p.mentee.location ? `${p.mentee.name} (${p.mentee.location})` : p.mentee.name,
          status: STATUS[p.status] || p.status,
          started: fmtDay(p.schedule.start),
          completed: p.status === "ACTIVE" || p.status === "TERMINATED" ? `${p.schedule.completed.length}/${WEEKS}` : "",
          schedule: scheduleText(p),
          lastMeeting: fmtDay(p.lastMeeting),
          note: [
            waitingOn && `Waiting for the ${waitingOn} to accept`,
            ["TERMINATED", "DECLINED"].includes(p.status) && p.endReason ? `Reason: ${p.endReason}` : "",
            ...leavers,
          ]
            .filter(Boolean)
            .join(". "),
        };
      }),
    };
  }

  if (name === "unmatched") {
    return {
      title: "Unmatched",
      description: "Mentees without a mentor, and mentors with a free place.",
      columns: [
        { key: "name", label: "Name", width: 24 },
        { key: "code", label: "Code", width: 12 },
        { key: "role", label: "Role", width: 10 },
        { key: "designation", label: "Designation", width: 24 },
        { key: "location", label: "Location", width: 18 },
        { key: "profile", label: "Profile", width: 14 },
        { key: "situation", label: "Situation", width: 28 },
        { key: "added", label: "Added", width: 14 },
      ],
      rows: [
        ...snap.unpairedMentees.map((m) => ({
          name: m.name,
          code: m.employeeCode,
          role: "Mentee",
          designation: m.designation,
          location: m.location || "",
          profile: m.profileComplete ? "Complete" : "Not yet",
          situation: m.profileComplete ? "Ready to be paired" : "Waiting for profile",
          added: fmtDay(m.enrolledAt),
        })),
        ...snap.mentorsWithRoom.map((m) => ({
          name: m.name,
          code: m.employeeCode,
          role: "Mentor",
          designation: m.designation,
          location: m.location || "",
          profile: m.profileComplete ? "Complete" : "Not yet",
          situation: `${m.mentorCapacity - m.openPairs} of ${m.mentorCapacity} places free`,
          added: fmtDay(m.enrolledAt),
        })),
      ],
    };
  }

  if (name === "on-schedule") {
    return {
      title: "On schedule",
      description: "Active pairs with a completed meeting for every week that is over.",
      columns: [
        { key: "mentor", label: "Mentor", width: 24 },
        { key: "mentee", label: "Mentee", width: 24 },
        { key: "started", label: "Started", width: 14 },
        { key: "week", label: "This week", width: 10 },
        { key: "due", label: "This week's meeting due by", width: 18 },
        { key: "completed", label: "Weeks completed", width: 10 },
        { key: "lastMeeting", label: "Last meeting", width: 14 },
      ],
      rows: snap.onSchedule.map((p) => ({
        pairId: p.id,
        mentor: p.mentor.name,
        mentee: p.mentee.name,
        started: fmtDay(p.schedule.start),
        week: p.schedule.state === "finished" ? "Finished" : `Week ${Math.min(p.schedule.currentWeek, WEEKS)}`,
        due: p.schedule.currentDue ? fmtDay(lastDay(p.schedule.currentDue)) : "",
        completed: `${p.schedule.completed.length}/${WEEKS}`,
        lastMeeting: fmtDay(p.lastMeeting),
      })),
    };
  }

  if (name === "behind") {
    return {
      title: "Behind schedule",
      description:
        "Active pairs with at least one week over and not completed. One meeting a week is compulsory.",
      columns: [
        { key: "mentor", label: "Mentor", width: 24 },
        { key: "mentee", label: "Mentee", width: 24 },
        { key: "started", label: "Started", width: 14 },
        { key: "behind", label: "Weeks behind", width: 10 },
        { key: "missed", label: "Weeks not completed", width: 22 },
        { key: "completed", label: "Weeks completed", width: 10 },
        { key: "lastMeeting", label: "Last meeting", width: 14 },
      ],
      rows: snap.behind.map((p) => ({
        pairId: p.id,
        mentor: p.mentor.name,
        mentee: p.mentee.name,
        started: fmtDay(p.schedule.start),
        behind: p.schedule.behindBy,
        missed: p.schedule.missed.map((w) => `Week ${w}`).join(", "),
        completed: `${p.schedule.completed.length}/${WEEKS}`,
        lastMeeting: fmtDay(p.lastMeeting) || "None yet",
      })),
    };
  }

  if (name === "history") {
    // Per week: date, status, the mentee's Q&A, the mentor's comments and the
    // minutes. Never the word-for-word transcripts, private journals or Ask
    // Coach (Dr Bhoon, 2026-11-29).
    const started = snap.pairs.filter((p) => p.status === "ACTIVE" || p.status === "TERMINATED");
    const pairId = req.nextUrl.searchParams.get("pairId") || "";
    const chosen = pairId ? started.filter((p) => p.id === pairId) : started;
    const sessions = await prisma.session.findMany({
      where: { pairId: { in: chosen.map((p) => p.id) } },
      select: {
        pairId: true, weekNumber: true, status: true, scheduledTime: true,
        agenda: true, discussionPoints: true, insights: true, commitments: true, supportNeeded: true,
        mentorComments: true, meetingNotes: true,
      },
      orderBy: [{ pairId: "asc" }, { weekNumber: "asc" }],
    });
    const byId = new Map(chosen.map((p) => [p.id, p]));
    const rows: Row[] = sessions
      .filter((s) => s.status === "COMPLETED" || s.status === "MISSED" || s.mentorComments || s.meetingNotes || s.discussionPoints)
      .map((s) => {
        const p = byId.get(s.pairId)!;
        const qa = [
          s.agenda && `Agenda: ${s.agenda}`,
          s.discussionPoints && `Discussed: ${s.discussionPoints}`,
          s.insights && `Insights: ${s.insights}`,
          s.commitments && `Commitments: ${s.commitments}`,
          s.supportNeeded && `Support needed: ${s.supportNeeded}`,
        ].filter(Boolean).join("\n");
        return {
          pairId: s.pairId,
          pair: `${p.mentor.name} & ${p.mentee.name}`,
          week: s.weekNumber,
          meeting: fmtDay(s.scheduledTime),
          status: s.status === "COMPLETED" ? "Completed" : s.status === "MISSED" ? "Missed" : "Open",
          qa,
          mentorComments: s.mentorComments || "",
          minutes: s.meetingNotes || "",
        };
      });
    return {
      title: "Conversation history",
      description: "What each pair recorded week by week: Q&A, mentor's comments and meeting minutes.",
      columns: [
        { key: "pair", label: "Pair", width: 30 },
        { key: "week", label: "Week", width: 7 },
        { key: "meeting", label: "Meeting", width: 14 },
        { key: "status", label: "Status", width: 11 },
        { key: "qa", label: "Mentee's Q&A", width: 50 },
        { key: "mentorComments", label: "Mentor's comments", width: 40 },
        { key: "minutes", label: "Meeting minutes", width: 60 },
      ],
      rows,
      pairs: started.map((p) => ({ id: p.id, label: `${p.mentor.name} & ${p.mentee.name}` })),
    };
  }

  throw new AccessError(404, "No such report.");
}

async function xlsx(report: Report) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(report.title.slice(0, 31));
  ws.columns = report.columns.map((c) => ({ header: c.label, key: c.key, width: c.width ?? 18 }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  for (const r of report.rows) {
    const row = ws.addRow(Object.fromEntries(report.columns.map((c) => [c.key, r[c.key] ?? ""])));
    row.alignment = { vertical: "top", wrapText: true };
  }
  return wb.xlsx.writeBuffer();
}

export const GET = protectedRoute(
  async (req: NextRequest, { params }: { params: Promise<{ report: string }> }) => {
    const { report: name } = await params;
    const report = await build(name, req);
    if (req.nextUrl.searchParams.get("format") === "xlsx") {
      const buf = await xlsx(report);
      const stamp = new Date().toISOString().slice(0, 10);
      return new NextResponse(new Uint8Array(buf as ArrayBuffer), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="margdarshan-${name}-${stamp}.xlsx"`,
        },
      });
    }
    return NextResponse.json(report);
  },
);
