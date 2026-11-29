import { cookies, headers } from "next/headers";
import crypto from "node:crypto";
import { prisma } from "@/lib/db";
import { corporateEmail, effectiveRole } from "./auth-policy";
export const SESSION_COOKIE =
  process.env.NODE_ENV === "production"
    ? "__Host-margdarshan-session"
    : "margdarshan-session";
export const SESSION_SECONDS = 60 * 60 * 24 * 7;
export interface UserSession {
  employeeCode: string;
  email: string;
  role: "MENTEE" | "MENTOR" | "ADMIN";
  name: string;
}
export const tokenHash = (token: string) =>
  crypto.createHash("sha256").update(token).digest("hex");

/**
 * On hr.rdcc.ai the platform's nginx signs people in, not this app: it asks
 * the portal whether the caller is an active on-roll employee and passes the
 * verified address as X-Auth-Email. nginx clears any X-Auth-Email a browser
 * sends, and this container has no port of its own, so the header can only
 * come from that check. TRUST_PROXY_AUTH=1 is set only there (compose).
 *
 * Without it (local development, the Railway test bed) the old cookie
 * sessions apply.
 */
export const proxyAuth = () => process.env.TRUST_PROXY_AUTH === "1";

export async function getSession(): Promise<UserSession | null> {
  if (proxyAuth()) return proxySession();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const stored = await prisma.authSession.findUnique({
    where: { tokenHash: tokenHash(token) },
    include: { employee: true },
  });
  if (
    !stored ||
    stored.expiresAt <= new Date() ||
    !stored.employee.isActive ||
    !corporateEmail(stored.employee.email)
  )
    return null;
  return toSession(stored.employee);
}

function toSession(employee: {
  employeeCode: string;
  email: string;
  name: string;
  role: "ADMIN" | "MENTOR" | "MENTEE";
  googleSubject?: string | null;
}): UserSession {
  return {
    employeeCode: employee.employeeCode,
    email: employee.email,
    name: employee.name,
    role: effectiveRole(employee),
  };
}

async function proxySession(): Promise<UserSession | null> {
  const email = corporateEmail((await headers()).get("x-auth-email"));
  if (!email) return null;
  const employee =
    (await findByEmail(email)) || (await provisionFromMaster(email));
  if (!employee || !employee.isActive) return null;
  return toSession(employee);
}

const findByEmail = (email: string) =>
  prisma.employee.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
  });

interface MasterPerson {
  employee_code: string;
  employee_name: string;
  designation: string | null;
  location: string | null;
  official_email_id: string | null;
}

/** The person with this official e-mail in the portal's Employee Master. */
async function masterPerson(email: string): Promise<MasterPerson | null> {
  const url = (process.env.MASTER_API_URL || "").replace(/\/$/, "");
  const key = process.env.MASTER_API_KEY || "";
  if (!url || !key) throw new Error("MASTER_API_URL and MASTER_API_KEY must be set");
  const res = await fetch(
    `${url}/api/master/employees?fields=picker&email=${encodeURIComponent(email)}`,
    { headers: { "x-master-key": key }, cache: "no-store", signal: AbortSignal.timeout(10000) },
  );
  if (!res.ok) throw new Error(`Employee master answered ${res.status}`);
  const { employees } = (await res.json()) as { employees: MasterPerson[] };
  const matches = (employees || []).filter(
    (e) => corporateEmail(e.official_email_id) === email,
  );
  // Two master records on one address: not ours to guess between.
  return matches.length === 1 ? matches[0] : null;
}

/**
 * First visit of someone HR has not added yet: their Margdarshan record is
 * made from the Employee Master, with the master's employee code and name, so
 * nobody ends up under an invented code. If HR already added them under that
 * code with a different (mistyped) e-mail, the master's e-mail wins.
 */
async function provisionFromMaster(email: string) {
  let person: MasterPerson | null;
  try {
    person = await masterPerson(email);
  } catch (err) {
    console.error("[auth] employee master lookup failed:", err instanceof Error ? err.message : err);
    return null;
  }
  if (!person?.employee_code) return null;
  const code = String(person.employee_code).trim();
  try {
    const byCode = await prisma.employee.findUnique({ where: { employeeCode: code } });
    if (byCode)
      return await prisma.employee.update({ where: { employeeCode: code }, data: { email } });
    return await prisma.employee.create({
      data: {
        employeeCode: code,
        email,
        name: person.employee_name || email.split("@")[0],
        department: person.location || "RDC",
        designation: person.designation || "Employee",
        location: person.location,
        role: "MENTEE",
        joinDate: new Date(),
        topics: [],
        challenges: [],
      },
    });
  } catch {
    // The first few requests of a visit arrive together; one of them made it.
    return findByEmail(email);
  }
}

export async function isAuthorizedAdmin(
  session: UserSession | null,
): Promise<boolean> {
  return session?.role === "ADMIN";
}
export async function revokeSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token)
    await prisma.authSession.deleteMany({
      where: { tokenHash: tokenHash(token) },
    });
  jar.delete(SESSION_COOKIE);
  jar.delete("token");
}
