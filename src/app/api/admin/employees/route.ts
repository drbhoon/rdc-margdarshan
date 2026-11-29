// HR's programme roster. People are only ever added from the Employee Master:
// the browser sends employee codes and a role, and every name, e-mail,
// designation and location is taken from the master, never from the request.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { protectedRoute, AccessError, logChange } from "@/lib/access";
import { searchMaster } from "@/lib/master";
import { corporateEmail, isAdminEmail } from "@/lib/auth-policy";
import { snapshot } from "@/lib/programme";
import { sendCandidateInviteEmail } from "@/lib/email";

const ROLES = ["MENTOR", "MENTEE"] as const;
type Role = (typeof ROLES)[number];
const capacityOf = (v: unknown, role: Role) => {
  if (role !== "MENTOR") return 1;
  const n = Number(v ?? 2);
  if (!Number.isInteger(n) || n < 1 || n > 10)
    throw new AccessError(400, "A mentor can take 1 to 10 mentees.");
  return n;
};
const code = (v: unknown) => {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s || s.length > 100) throw new AccessError(400, "Choose an employee.");
  return s;
};

export const GET = protectedRoute(async () => {
  const snap = await snapshot();
  const rows = snap.members.map((m) => {
    const open = snap.openFor(m.employeeCode, m.role === "MENTOR" ? "mentor" : "mentee");
    return {
      ...m,
      openPairs: open.length,
      pairStatus: open.length
        ? open.some((p) => p.status === "ACTIVE")
          ? "Paired"
          : "Awaiting acceptance"
        : "Not paired",
    };
  });
  return NextResponse.json({ employees: rows });
});

export const POST = protectedRoute(async (req: NextRequest) => {
  const user = (await getSession())!;
  const body = await req.json();

  if (body.action === "ADD") {
    const people = Array.isArray(body.people) ? body.people : [];
    if (!people.length || people.length > 200)
      throw new AccessError(400, "Tick between 1 and 200 people to add.");
    const wanted = people.map((p: { employeeCode?: unknown; role?: unknown; mentorCapacity?: unknown }) => {
      const role = p.role as Role;
      if (!ROLES.includes(role)) throw new AccessError(400, "Set each person as Mentor or Mentee.");
      return { code: code(p.employeeCode), role, capacity: capacityOf(p.mentorCapacity, role) };
    });
    // The master is the only source of who these people are.
    const found = await searchMaster({ codes: wanted.map((w: { code: string }) => w.code) });
    const byCode = new Map(found.map((m) => [String(m.employee_code).trim().toUpperCase(), m]));
    const added: Array<{ email: string; name: string; role: Role; code: string }> = [];
    const skipped: string[] = [];
    for (const w of wanted) {
      const m = byCode.get(w.code.toUpperCase());
      const email = m ? corporateEmail(m.official_email_id) : null;
      if (!m || !email) {
        skipped.push(`${w.code}: not an active on-roll employee with a company e-mail`);
        continue;
      }
      if (isAdminEmail(email)) {
        skipped.push(`${m.employee_name}: a programme administrator`);
        continue;
      }
      const masterCode = String(m.employee_code).trim();
      const existing = await prisma.employee.findFirst({
        where: { OR: [{ employeeCode: masterCode }, { email: { equals: email, mode: "insensitive" } }] },
      });
      if (existing?.enrolledAt) {
        skipped.push(`${m.employee_name}: already in the programme`);
        continue;
      }
      const data = {
        name: m.employee_name,
        email,
        designation: m.designation || "Employee",
        location: m.location,
        department: existing?.department && existing.department !== "RDC" ? existing.department : m.location || "RDC",
        role: w.role,
        mentorCapacity: w.capacity,
        isActive: true,
        enrolledAt: new Date(),
      };
      await prisma.$transaction(async (tx) => {
        if (existing) await tx.employee.update({ where: { employeeCode: existing.employeeCode }, data });
        else
          await tx.employee.create({
            data: { ...data, employeeCode: masterCode, joinDate: new Date(), topics: [], challenges: [] },
          });
        await logChange(tx, user, "ENROL", { employeeCode: masterCode, role: w.role });
      });
      added.push({ email, name: m.employee_name, role: w.role, code: masterCode });
    }
    let mailed = 0;
    for (const a of added) {
      try {
        await sendCandidateInviteEmail({ to: a.email, name: a.name, role: a.role, employeeCode: a.code });
        mailed++;
      } catch (err) {
        console.error("[employees] invite e-mail failed:", err instanceof Error ? err.message : err);
      }
    }
    return NextResponse.json({
      added: added.length,
      mailed,
      skipped,
      message:
        `Added ${added.length} ${added.length === 1 ? "person" : "people"}` +
        (added.length ? `; ${mailed} e-mailed to complete their profile.` : ".") +
        (skipped.length ? ` Not added: ${skipped.join("; ")}.` : ""),
    });
  }

  if (body.action === "UPDATE") {
    const c = code(body.employeeCode);
    const emp = await prisma.employee.findUnique({ where: { employeeCode: c } });
    if (!emp?.enrolledAt) throw new AccessError(404, "Not in the programme.");
    const snap = await snapshot();
    const role = (body.role ?? emp.role) as Role;
    if (!ROLES.includes(role)) throw new AccessError(400, "Role must be Mentor or Mentee.");
    const openAsMentor = snap.openFor(c, "mentor").length;
    const openAsMentee = snap.openFor(c, "mentee").length;
    if (role !== emp.role && (openAsMentor || openAsMentee))
      throw new AccessError(409, "End this person's pair before changing their role.");
    const capacity = capacityOf(body.mentorCapacity ?? emp.mentorCapacity, role);
    if (role === "MENTOR" && capacity < openAsMentor)
      throw new AccessError(409, `This mentor already has ${openAsMentor} open pairs.`);
    await prisma.$transaction(async (tx) => {
      await tx.employee.update({ where: { employeeCode: c }, data: { role, mentorCapacity: capacity } });
      await logChange(tx, user, "UPDATE_MEMBER", { employeeCode: c, role, mentorCapacity: capacity });
    });
    return NextResponse.json({ message: "Saved." });
  }

  if (body.action === "REMOVE") {
    const c = code(body.employeeCode);
    const snap = await snapshot();
    if (snap.openFor(c, "mentor").length || snap.openFor(c, "mentee").length)
      throw new AccessError(409, "End this person's pair first. Their records are kept.");
    await prisma.$transaction(async (tx) => {
      await tx.employee.update({ where: { employeeCode: c }, data: { enrolledAt: null } });
      await logChange(tx, user, "UNENROL", { employeeCode: c });
    });
    return NextResponse.json({ message: "Removed from the programme. Past records are kept." });
  }

  if (body.action === "REMIND_INCOMPLETE") {
    const snap = await snapshot();
    let mailed = 0;
    for (const m of snap.awaitingProfile) {
      if (m.role === "ADMIN") continue;
      try {
        await sendCandidateInviteEmail({
          to: m.email, name: m.name, role: m.role, employeeCode: m.employeeCode, reminder: true,
        });
        mailed++;
      } catch (err) {
        console.error("[employees] reminder failed:", err instanceof Error ? err.message : err);
      }
    }
    await prisma.$transaction((tx) => logChange(tx, user, "REMIND_PROFILES", { mailed }));
    return NextResponse.json({ message: mailed ? `Reminder sent to ${mailed}.` : "Everyone has completed their profile." });
  }

  throw new AccessError(400, "Unknown action.");
});
