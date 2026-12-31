import type { Sql } from "@/lib/db";

/**
 * What was done with accounts, roles, centres and catalogues. It is only added to. Never the name
 * of a patient nor anything of theirs: who saw them is in `clinic_access`.
 */
export type Activity = {
  orgId?: string | null;
  actorId?: string | null;
  actorName: string;
  area: string;
  message: string;
  outcome?: "ok" | "denied";
  ip?: string;
};
const clip = (text: string, most: number) => text.replace(/\s+/g, " ").trim().slice(0, most);

export async function logActivity(sql: Sql, one: Activity): Promise<void> {
  await sql`
    insert into audit_event (org_id, actor_id, actor_name, area, outcome, message, ip)
    values (${one.orgId ?? null}, ${one.actorId ?? null}, ${clip(one.actorName, 120)},
      ${clip(one.area, 40)}, ${one.outcome ?? "ok"}, ${clip(one.message, 500)},
      ${clip(one.ip ?? "", 80)})`;
}

/** The last hop, which the gateway writes: the first one is whatever the client says. */
export function requestIp(request: Request): string {
  const last = (request.headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .pop();
  return (last || request.headers.get("x-real-ip") || "").slice(0, 80);
}

/** Says when something was done more than `most` times in a minute, by whatever it is counted by. */
export function counter(most: number): (key: string) => boolean {
  const seen = new Map<string, { since: number; count: number }>();
  return (key) => {
    const now = Date.now();
    const id = key.trim().toLowerCase().slice(0, 200);
    const had = seen.get(id);
    if (!had || now - had.since > 60_000) {
      if (seen.size > 5_000)
        for (const [old, { since }] of seen) if (now - since > 60_000) seen.delete(old);
      seen.set(id, { since: now, count: 1 });
      return false;
    }
    had.count += 1;
    return had.count > most;
  };
}
/** Refusals written by address: a flood of them must not fill the table. */
export const refusedTooOften = counter(30);
