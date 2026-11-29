// The portal's Employee Master, read over the private Docker network with
// MASTER_API_KEY. Margdarshan keeps no employee list of its own: HR picks
// people from here, and records are made from what the master says, never from
// what a browser sent.
import { corporateEmail } from "@/lib/auth-policy";

export interface MasterPerson {
  employee_code: string;
  employee_name: string;
  designation: string | null;
  location: string | null;
  plant_code?: string | null;
  role?: string | null;
  official_email_id: string | null;
}

function config() {
  const url = (process.env.MASTER_API_URL || "").replace(/\/$/, "");
  const key = process.env.MASTER_API_KEY || "";
  if (!url || !key) throw new Error("MASTER_API_URL and MASTER_API_KEY must be set");
  return { url, key };
}

async function get<T>(path: string, params: URLSearchParams): Promise<T> {
  const { url, key } = config();
  const res = await fetch(`${url}${path}?${params}`, {
    headers: { "x-master-key": key },
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Employee master answered ${res.status}`);
  return (await res.json()) as T;
}

/**
 * Who HR may pick: active, on-roll, with an official company e-mail (it is how
 * they sign in and receive invites).
 */
export function eligible(p: MasterPerson): boolean {
  return Boolean(p.employee_code && corporateEmail(p.official_email_id));
}

export async function searchMaster(filter: {
  q?: string;
  locations?: string[];
  designations?: string[];
  codes?: string[];
  emails?: string[];
}): Promise<MasterPerson[]> {
  const params = new URLSearchParams({ fields: "picker", source: "onroll" });
  if (filter.q?.trim()) params.set("q", filter.q.trim());
  for (const l of filter.locations || []) params.append("location", l);
  for (const d of filter.designations || []) params.append("designation", d);
  for (const c of filter.codes || []) params.append("code", c);
  for (const e of filter.emails || []) params.append("email", e);
  const { employees } = await get<{ employees: MasterPerson[] }>("/api/master/employees", params);
  return (employees || []).filter(eligible);
}

export async function masterOptions(): Promise<{ locations: string[]; designations: string[] }> {
  const o = await get<{ locations?: string[]; designations?: string[] }>(
    "/api/master/filter-options",
    new URLSearchParams(),
  );
  return { locations: o.locations || [], designations: o.designations || [] };
}

/** The one master record with this e-mail, or null (none, or more than one). */
export async function masterByEmail(email: string): Promise<MasterPerson | null> {
  const params = new URLSearchParams({ fields: "picker", email });
  const { employees } = await get<{ employees: MasterPerson[] }>("/api/master/employees", params);
  const matches = (employees || []).filter(
    (e) => corporateEmail(e.official_email_id) === email,
  );
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Which of these employee codes are still active in the master, to flag
 * programme members who have left. null when the master cannot be reached:
 * the caller then flags nobody rather than everybody.
 */
export async function stillActive(codes: string[]): Promise<Set<string> | null> {
  if (!codes.length) return new Set();
  try {
    const params = new URLSearchParams({ fields: "picker" });
    for (const c of codes) params.append("code", c);
    const { employees } = await get<{ employees: MasterPerson[] }>("/api/master/employees", params);
    return new Set((employees || []).map((e) => String(e.employee_code).trim().toUpperCase()));
  } catch (err) {
    console.error("[master] leaver check failed:", err instanceof Error ? err.message : err);
    return null;
  }
}
