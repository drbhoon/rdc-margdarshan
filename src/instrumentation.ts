// Runs once when the server starts. Margdarshan's only background job: the
// Monday reminder check (lib/reminders.ts), every 10 minutes. Node only; never
// during a build. Only where REMINDERS_ENABLED=1 (hr.rdcc.ai's compose), so a
// test copy never e-mails anyone.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.REMINDERS_ENABLED !== "1") return;
  const { reminderTick } = await import("./lib/reminders");
  const { ensureDatabaseSchema } = await import("./lib/db");
  const tick = async () => {
    try {
      await ensureDatabaseSchema();
      await reminderTick();
    } catch (err) {
      console.error("[reminders] tick failed:", err instanceof Error ? err.message : err);
    }
  };
  setTimeout(() => void tick(), 60_000);
  setInterval(() => void tick(), 10 * 60_000);
}
