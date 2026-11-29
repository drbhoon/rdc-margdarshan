// What the Pairing page needs: every mentee without a pair (with the mentors
// HR could choose, best suggestion first) and the pairs still waiting for the
// mentor's or mentee's acceptance. Pairs are created and cancelled through
// /api/admin/pair.
import { NextResponse } from "next/server";
import { protectedRoute } from "@/lib/access";
import { snapshot, suggestions } from "@/lib/programme";

export const GET = protectedRoute(async () => {
  const snap = await snapshot();
  const mentees = snap.unpairedMentees.map((m) => ({
    employeeCode: m.employeeCode,
    name: m.name,
    designation: m.designation,
    location: m.location,
    profileComplete: m.profileComplete,
    mentors: m.profileComplete ? suggestions(snap, m.employeeCode) : [],
  }));
  const awaiting = snap.awaiting.map((p) => ({
    id: p.id,
    mentor: { name: p.mentor.name, employeeCode: p.mentor.employeeCode },
    mentee: { name: p.mentee.name, employeeCode: p.mentee.employeeCode },
    createdAt: p.createdAt,
    mentorAccepted: Boolean(p.mentorAcceptedAt),
    menteeAccepted: Boolean(p.menteeAcceptedAt),
  }));
  const mentorsWithoutProfile = snap.mentors.filter((m) => !m.profileComplete).length;
  return NextResponse.json({ mentees, awaiting, mentorsWithoutProfile });
});
