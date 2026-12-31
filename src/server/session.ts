import type { Sql } from "@/lib/db";
import { UnauthorizedError } from "@/lib/auth/verify.server";
import { isRole, type RoleId } from "@/domain/permissions";

/** Who asks, read from the database every time: an account that is turned off is out at once. */
export type Person = {
  id: string;
  name: string;
  login: string;
  /** Runs the installation: accounts, centres and parts, and never patients. */
  admin: boolean;
  mustChange: boolean;
  /** What they do in each centre. What waits to be confirmed is not here. */
  roles: ReadonlyMap<string, readonly RoleId[]>;
};

const SEEN_EVERY_MS = 60_000;
const seenAt = new Map<string, number>();

export async function readPerson(sql: Sql, userId: string): Promise<Person> {
  const [[row], roles] = await Promise.all([
    sql<{ name: string; login: string; must: boolean; admin: boolean }>`
      select u.name, p.login, p.must_change as must,
        exists (select 1 from app_admin a where a.user_id = p.user_id) as admin
      from app_person p join "user" u on u.id = p.user_id
      where p.user_id = ${userId} and p.active and exists (
        select 1 from "session" s where s."userId" = p.user_id and s."expiresAt" > now())`,
    sql<{ org: string; role: string }>`
      select org_id as org, role_id as role from app_org_member
      where user_id = ${userId} and held_at is null`,
  ]);
  if (!row) throw new UnauthorizedError();
  const now = Date.now();
  if (now - (seenAt.get(userId) ?? 0) > SEEN_EVERY_MS) {
    seenAt.set(userId, now);
    await sql`update app_person set last_seen_at = now() where user_id = ${userId}`;
  }
  const byOrg = new Map<string, RoleId[]>();
  // The database keeps them apart too (app_apart).
  if (!row.admin)
    for (const { org, role } of roles)
      if (isRole(role)) byOrg.set(org, [...(byOrg.get(org) ?? []), role]);
  return {
    id: userId,
    name: row.name,
    login: row.login,
    admin: row.admin,
    mustChange: row.must,
    roles: byOrg,
  };
}

/** The same, for everything but choosing a password. */
export async function requirePerson(userId: string): Promise<{ sql: Sql; person: Person }> {
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const person = await readPerson(sql, userId);
  if (person.mustChange) throw new UnauthorizedError();
  return { sql, person };
}

/** Out of everywhere, now. */
export async function endSessions(sql: Sql, userId: string): Promise<void> {
  await sql`delete from "session" where "userId" = ${userId}`;
}
