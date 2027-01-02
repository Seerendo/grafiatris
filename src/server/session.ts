import type { Sql } from "@/lib/db";
import { UnauthorizedError } from "@/lib/auth/verify.server";
import { rolesWith, type PermissionKey } from "@/domain/permissions";

/** Who asks, read from the database every time: an account that is turned off is out at once. */
export type Person = {
  id: string;
  name: string;
  login: string;
  /** Runs the installation: accounts, centres and parts, and never patients. */
  admin: boolean;
  mustChange: boolean;
  /** What they do in each centre. What waits to be confirmed, or ended, is not here. */
  roles: ReadonlyMap<string, readonly string[]>;
  /** And what that lets them do there, as each centre has its roles. */
  keys: ReadonlyMap<string, readonly PermissionKey[]>;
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
    sql<{ org: string; role: string; name: string | null; keys: string | null }>`
      select m.org_id as org, m.role_id as role, r.name, r.keys from app_org_member m
      left join app_role r on r.org_id = m.org_id and r.id = m.role_id
      where m.user_id = ${userId} and m.held_at is null
        and (m.ends_at is null or m.ends_at > now())`,
  ]);
  if (!row) throw new UnauthorizedError();
  const now = Date.now();
  if (now - (seenAt.get(userId) ?? 0) > SEEN_EVERY_MS) {
    seenAt.set(userId, now);
    await sql`update app_person set last_seen_at = now() where user_id = ${userId}`;
  }
  const byOrg = new Map<string, string[]>();
  const keys = new Map<string, PermissionKey[]>();
  // The database keeps them apart too (app_apart).
  if (!row.admin)
    for (const { org, role, name, keys: own } of roles) {
      const row = own === null ? [] : [{ id: role, name, about: "", keys: own, version: 1 }];
      const held = rolesWith(row).find((one) => one.id === role)?.keys ?? [];
      byOrg.set(org, [...(byOrg.get(org) ?? []), role]);
      keys.set(org, [...new Set([...(keys.get(org) ?? []), ...held])]);
    }
  return {
    id: userId,
    name: row.name,
    login: row.login,
    admin: row.admin,
    mustChange: row.must,
    roles: byOrg,
    keys,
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
