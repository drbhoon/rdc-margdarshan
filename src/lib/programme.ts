// One read of the whole programme, judged by lib/schedule.ts. The dashboard,
// every report, the Pairing page and the Monday reminders all start here, so a
// pair is "behind" in exactly the same sense everywhere.
import { prisma } from "@/lib/db";
import { schedule, lastMeeting, type Schedule } from "@/lib/schedule";
import { calculateMatchScore } from "@/lib/competencies";

export const OPEN = ["PROPOSED", "PENDING_ACCEPTANCE", "ACCEPTED", "ACTIVE"] as const;
export const AWAITING = ["PROPOSED", "PENDING_ACCEPTANCE", "ACCEPTED"] as const;

export const profileComplete = (e: { discStyle: string | null }) => Boolean(e.discStyle);

export interface Person {
  employeeCode: string;
  name: string;
  email: string;
  designation: string;
  location: string | null;
  role: "MENTOR" | "MENTEE" | "ADMIN";
  mentorCapacity: number;
  profileComplete: boolean;
  enrolledAt: Date | null;
}

export interface PairRow {
  id: string;
  status: string;
  mentor: Person;
  mentee: Person;
  createdAt: Date;
  mentorAcceptedAt: Date | null;
  menteeAcceptedAt: Date | null;
  endReason: string | null;
  updatedAt: Date;
  schedule: Schedule;
  lastMeeting: Date | null;
  matchScore: number;
}

const person = (e: {
  employeeCode: string; name: string; email: string; designation: string; location: string | null;
  role: "MENTOR" | "MENTEE" | "ADMIN"; mentorCapacity: number; discStyle: string | null; enrolledAt: Date | null;
}): Person => ({
  employeeCode: e.employeeCode,
  name: e.name,
  email: e.email,
  designation: e.designation,
  location: e.location,
  role: e.role,
  mentorCapacity: e.mentorCapacity,
  profileComplete: profileComplete(e),
  enrolledAt: e.enrolledAt,
});

export async function snapshot(now = new Date()) {
  const [employees, pairs] = await Promise.all([
    prisma.employee.findMany({
      where: { enrolledAt: { not: null }, isActive: true },
      orderBy: { name: "asc" },
    }),
    prisma.mentoringPair.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        mentor: true,
        mentee: true,
        sessions: {
          select: { weekNumber: true, status: true, scheduledTime: true, updatedAt: true },
        },
      },
    }),
  ]);

  const pairRows: PairRow[] = pairs.map((p) => ({
    id: p.id,
    status: p.status,
    mentor: person(p.mentor),
    mentee: person(p.mentee),
    createdAt: p.createdAt,
    mentorAcceptedAt: p.mentorAcceptedAt,
    menteeAcceptedAt: p.menteeAcceptedAt,
    endReason: p.declineReason,
    updatedAt: p.updatedAt,
    schedule: schedule(p, now),
    lastMeeting: lastMeeting(p),
    matchScore: p.matchScore,
  }));

  const open = pairRows.filter((p) => (OPEN as readonly string[]).includes(p.status));
  const active = pairRows.filter((p) => p.status === "ACTIVE");
  const awaiting = pairRows.filter((p) => (AWAITING as readonly string[]).includes(p.status));

  const members = employees.map(person);
  const mentors = members.filter((m) => m.role === "MENTOR");
  const mentees = members.filter((m) => m.role === "MENTEE");
  const openFor = (code: string, side: "mentor" | "mentee") =>
    open.filter((p) => p[side].employeeCode === code);

  const unpairedMentees = mentees.filter((m) => openFor(m.employeeCode, "mentee").length === 0);
  const mentorsWithRoom = mentors
    .map((m) => ({ ...m, openPairs: openFor(m.employeeCode, "mentor").length }))
    .filter((m) => m.openPairs < m.mentorCapacity);

  return {
    now,
    employees,
    members,
    mentors,
    mentees,
    pairs: pairRows,
    open,
    active,
    awaiting,
    unpairedMentees,
    mentorsWithRoom,
    openFor,
    onSchedule: active.filter((p) => p.schedule.state === "on_schedule" || p.schedule.state === "finished"),
    behind: active
      .filter((p) => p.schedule.state === "behind")
      .sort((a, b) => b.schedule.behindBy - a.schedule.behindBy),
    awaitingProfile: members.filter((m) => !m.profileComplete),
  };
}

export type Snapshot = Awaited<ReturnType<typeof snapshot>>;

/**
 * Mentors HR could give this mentee, best suggestion first: only mentors with
 * a completed profile and a free place. The score is the existing
 * DISC / department / competency match.
 */
export function suggestions(snap: Snapshot, menteeCode: string) {
  const mentee = snap.employees.find((e) => e.employeeCode === menteeCode);
  if (!mentee) return [];
  return snap.mentorsWithRoom
    .filter((m) => m.profileComplete && m.employeeCode !== menteeCode)
    .map((m) => {
      const full = snap.employees.find((e) => e.employeeCode === m.employeeCode)!;
      return {
        employeeCode: m.employeeCode,
        name: m.name,
        designation: m.designation,
        location: m.location,
        freePlaces: m.mentorCapacity - m.openPairs,
        score: profileComplete(mentee) ? calculateMatchScore(full, mentee) : null,
      };
    })
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.name.localeCompare(b.name));
}
