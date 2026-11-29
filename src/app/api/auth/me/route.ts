import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { getSession, proxyAuth } from "@/lib/auth";
import { prisma, ensureDatabaseSchema } from "@/lib/db";
export async function GET() {
  try {
    await ensureDatabaseSchema();
    const session = await getSession();
    // signIn tells the browser who handles signing in and out: the portal on
    // hr.rdcc.ai, this app's own login page elsewhere.
    const signIn = proxyAuth() ? "portal" : "app";
    if (!session) {
      // Signed in on the portal (nginx passed an address) but not someone this
      // app can place: not in the Employee Master, or switched off here. Not a
      // sign-in problem, so the browser must not be sent back to the portal,
      // which would only send it here again.
      if (proxyAuth() && (await headers()).get("x-auth-email"))
        return NextResponse.json(
          { user: null, signIn, reason: "not_registered" },
          { status: 403 },
        );
      return NextResponse.json({ user: null, signIn }, { status: 401 });
    }
    const employee = await prisma.employee.findUniqueOrThrow({
      where: { employeeCode: session.employeeCode },
    });
    const { googleSubject: _subject, ...profile } = employee;
    return NextResponse.json(
      { user: { ...profile, role: session.role }, signIn },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Sign-in service unavailable" },
      { status: 503 },
    );
  }
}
