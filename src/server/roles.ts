import { randomUUID } from "node:crypto";
import {
  isRole,
  MODULES,
  PERMISSION,
  roleKeys,
  rolesWith,
  type Role,
  type RoleRow,
} from "@/domain/permissions";
import type { Sql } from "@/lib/db";
import { AccountError } from "@/server/account-error";
import { logActivity } from "@/server/audit";
import type { Person } from "@/server/session";

/**
 * What each role may do in a centre, said by its direction (docs/ACCESS.md). The direction itself
 * is always the same, and nobody changes a role they have: it would be to give it to themselves.
 */
type In = { sql: Sql; person: Person };
export const MOST_ROLES = 60;

export const rolesIn = async (sql: Sql, orgId: string): Promise<Role[]> =>
  rolesWith(
    await sql<RoleRow>`
      select id, name, about, keys, version from app_role where org_id = ${orgId}`,
  );

/** With who has each one, the parts that are off, and whether whoever asks has it. */
export async function listRoles({ sql, person }: In, { orgId }: { orgId: string }) {
  const [roles, members, off] = await Promise.all([
    rolesIn(sql, orgId),
    sql<{ role: string; userId: string; name: string }>`
      select m.role_id as role, m.user_id as "userId", u.name from app_org_member m
      join "user" u on u.id = m.user_id where m.org_id = ${orgId}
        and (m.ends_at is null or m.ends_at > now()) order by lower(u.name)`,
    sql<{ id: string }>`select id from app_part where not enabled`,
  ]);
  return {
    off: off.map(({ id }) => id),
    roles: roles.map((role) => {
      const who = members.filter((one) => one.role === role.id);
      return {
        ...role,
        people: who.map(({ name }) => name),
        mine: who.some(({ userId }) => userId === person.id),
      };
    }),
  };
}

const NAMES = new Map<string, string>(
  MODULES.flatMap(({ name: module, abilities }) =>
    abilities.map(({ key, name }) => [key, `${module}: ${name}`] as const),
  ),
);
const said = (keys: readonly string[]) => keys.map((key) => NAMES.get(key)).join("; ");
const told = (sql: Sql, { id, name, login }: Person, orgId: string, message: string) =>
  logActivity(sql, { orgId, actorId: id, actorName: name || login, area: "Roles", message });

/** One of the centre, taken so that nobody else changes it meanwhile. */
async function roleFor(tx: Sql, person: Person, orgId: string, id: string): Promise<Role> {
  await tx`select 1 from app_org where id = ${orgId} for update`;
  const role = (await rolesIn(tx, orgId)).find((one) => one.id === id);
  if (!role) throw new AccountError("Ese rol ya no está.");
  if (id === "director") throw new AccountError("El rol de Dirección no se cambia.");
  const [mine] = await tx`select 1 from app_org_member
    where org_id = ${orgId} and role_id = ${id} and user_id = ${person.id}
      and (ends_at is null or ends_at > now())`;
  if (mine) throw new AccountError("Tienes ese rol: lo cambia otra persona de Dirección.");
  return role;
}

export async function saveRole(
  { sql, person }: In,
  given: {
    orgId: string;
    id?: string;
    version: number;
    name: string;
    about: string;
    keys: readonly string[];
  },
) {
  const { orgId, version, about } = given;
  const keys = roleKeys(given.keys);
  if (keys.length < 2) throw new AccountError("Elige al menos una función.");
  const name = given.name.replace(/\s+/g, " ").trim();
  const id = given.id ?? randomUUID();
  await sql.transaction(async (tx) => {
    const had = given.id ? await roleFor(tx, person, orgId, id) : null;
    if (!had) await tx`select 1 from app_org where id = ${orgId} for update`;
    if (had && had.version !== version)
      throw new AccountError("Otra persona cambió este rol. Ábrelo de nuevo.");
    const made = !isRole(id);
    if (made) {
      if (!name) throw new AccountError("Escribe el nombre del rol.");
      const all = await rolesIn(tx, orgId);
      if (!had && all.length >= MOST_ROLES)
        throw new AccountError("El centro ya tiene demasiados roles.");
      const same = (one: string) => one.toLocaleLowerCase("es") === name.toLocaleLowerCase("es");
      if (all.some((one) => one.id !== id && same(one.name)))
        throw new AccountError("Ya hay un rol con ese nombre.");
    }
    await tx`
      insert into app_role (org_id, id, name, about, keys, version, changed_by)
      values (${orgId}, ${id}, ${made ? name : null}, ${made ? about : ""}, ${keys.join()},
        ${version + 1}, ${person.id})
      on conflict (org_id, id) do update set name = excluded.name, about = excluded.about,
        keys = excluded.keys, version = excluded.version, changed_by = excluded.changed_by,
        at = now()`;
    const more = keys.filter((key) => !had?.keys.includes(key) && key !== PERMISSION.clinicUse);
    const less = had?.keys.filter((key) => !keys.includes(key)) ?? [];
    const shown = had?.name ?? name;
    await told(
      tx,
      person,
      orgId,
      [
        had ? `Cambió el rol ${shown}` : `Creó el rol ${shown}`,
        had && made && had.name !== name ? `ahora se llama ${name}` : "",
        more.length ? `puede: ${said(more)}` : "",
        less.length ? `ya no puede: ${said(less)}` : "",
      ]
        .filter(Boolean)
        .join(". "),
    );
  });
  return { id };
}

/** One of the system goes back to how it came; one of the centre is removed, if nobody has it. */
export async function endRole({ sql, person }: In, { orgId, id }: { orgId: string; id: string }) {
  await sql.transaction(async (tx) => {
    const role = await roleFor(tx, person, orgId, id);
    if (role.made) {
      // Whoever had it until a day that passed does not have it.
      await tx`delete from app_org_member
        where org_id = ${orgId} and role_id = ${id} and ends_at <= now()`;
      const [used] = await tx`select 1 from app_org_member
        where org_id = ${orgId} and role_id = ${id} limit 1`;
      if (used) throw new AccountError("Hay personas con ese rol: quítaselo primero.");
    }
    await tx`delete from app_role where org_id = ${orgId} and id = ${id}`;
    const message = role.made ? "Borró el rol" : "Dejó como venía el rol";
    await told(tx, person, orgId, `${message} ${role.name}`);
  });
  return { id };
}
