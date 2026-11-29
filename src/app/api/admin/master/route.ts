// Search the Employee Master for people HR can add: active, on-roll, with a
// company e-mail. Each result says whether the person is already enrolled.
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { protectedRoute } from "@/lib/access";
import { searchMaster, masterOptions } from "@/lib/master";
import { isAdminEmail } from "@/lib/auth-policy";

export const GET = protectedRoute(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  if (sp.get("options") === "1") return NextResponse.json(await masterOptions());

  const q = sp.get("q")?.trim() || "";
  const locations = sp.getAll("location").filter(Boolean);
  const designations = sp.getAll("designation").filter(Boolean);
  if (!q && !locations.length && !designations.length)
    return NextResponse.json({ results: [], hint: "Type a name or code, or choose a location or designation." });

  const found = await searchMaster({ q, locations, designations });
  const enrolled = await prisma.employee.findMany({
    where: { enrolledAt: { not: null } },
    select: { employeeCode: true, email: true, role: true },
  });
  const byCode = new Map(enrolled.map((e) => [e.employeeCode.toUpperCase(), e.role]));
  const byEmail = new Map(enrolled.map((e) => [e.email.toLowerCase(), e.role]));
  const results = found.slice(0, 300).map((m) => ({
    employeeCode: String(m.employee_code).trim(),
    name: m.employee_name,
    designation: m.designation,
    location: m.location,
    email: (m.official_email_id || "").toLowerCase(),
    // Programme administrators (ADMIN_EMAILS) always act as admin here, so
    // they cannot also be a mentor or mentee.
    enrolledAs: isAdminEmail(m.official_email_id || "")
      ? "ADMIN"
      : byCode.get(String(m.employee_code).trim().toUpperCase()) ||
      byEmail.get((m.official_email_id || "").toLowerCase()) ||
      null,
  }));
  return NextResponse.json({ results, total: found.length });
});
