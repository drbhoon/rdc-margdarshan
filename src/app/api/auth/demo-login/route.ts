import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { randomToken } from "@/lib/google-oauth";
import { SESSION_COOKIE, SESSION_SECONDS, proxyAuth, tokenHash } from "@/lib/auth";
import { ensureDemoData, DEMO_ACCOUNTS } from "@/lib/demo-data";
import { corporateEmail, effectiveRole } from "@/lib/auth-policy";

export async function POST(req: NextRequest) {
  // hr.rdcc.ai signs people in through the portal (see lib/auth.ts); this
  // app's own sign-in would let anyone in under any name, so it is not there.
  if (proxyAuth()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  try {
    const { employeeCode } = await req.json();
    if (!employeeCode || typeof employeeCode !== "string") {
      return NextResponse.json({ error: "Employee code required." }, { status: 400 });
    }

    const cleanCode = employeeCode.trim();
    const isSyntheticDemo = DEMO_ACCOUNTS.some((a) => a.employeeCode === cleanCode);
    if (isSyntheticDemo && process.env.DEMO_MODE === "false") {
      return NextResponse.json({ error: "Demo access is disabled." }, { status: 404 });
    }
    let employee = await prisma.employee.findFirst({
      where: {
        OR: [
          { employeeCode: { equals: cleanCode, mode: "insensitive" } },
          { email: { equals: cleanCode, mode: "insensitive" } },
        ],
      },
    });

    if (!employee) {
      const target = DEMO_ACCOUNTS.find((a) => a.employeeCode === cleanCode);
      if (target) {
        await ensureDemoData();
        employee = await prisma.employee.findUnique({
          where: { employeeCode: target.employeeCode },
        });
      }
    }

    if (!employee || !employee.isActive || !corporateEmail(employee.email)) {
      return NextResponse.json(
        { error: "Employee account could not be found." },
        { status: 404 }
      );
    }

    const rawToken = randomToken();
    await prisma.authSession.create({
      data: {
        tokenHash: tokenHash(rawToken),
        employeeCode: employee.employeeCode,
        expiresAt: new Date(Date.now() + SESSION_SECONDS * 1000),
      },
    });

    const role = effectiveRole(employee);
    const response = NextResponse.json({
      success: true,
      message: `Signed in as ${employee.name} (${role})`,
      user: {
        employeeCode: employee.employeeCode,
        name: employee.name,
        email: employee.email,
        role,
      },
    });

    response.cookies.set(SESSION_COOKIE, rawToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_SECONDS,
    });
    response.cookies.delete("token");

    return response;
  } catch (err: unknown) {
    console.error("[Demo Login Error]:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Demo sign-in failed." },
      { status: 500 }
    );
  }
}
