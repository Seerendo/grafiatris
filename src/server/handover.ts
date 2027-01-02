import { randomUUID } from "node:crypto";
import { PERMISSION } from "@/domain/permissions";
import type { Sql } from "@/lib/db";
import { AccountError } from "@/server/account-error";
import { logActivity } from "@/server/audit";
import { rolesIn } from "@/server/roles";
import type { Person } from "@/server/session";

/**
 * To change who directs a centre (docs/ACCESS.md). Whoever directs it hands it over themself, at
 * once. Whoever runs the installation only asks for it: somebody of the centre, who neither takes it
 * nor leaves it, says whether it is done.
 */
type In = { sql: Sql; person: Person };
type Known = { id: string; name: string; login: string };

const GONE = "Ese relevo ya no está.";
const told = (sql: Sql, { id, name, login }: Person, orgId: string, message: string) =>
  logActivity(sql, { orgId, actorId: id, actorName: name || login, area: "Equipo", message });
const clean = (text: string) => text.replace(/\s+/g, " ").trim();
function reasonOf(text: string): string {
  const reason = clean(text);
  if (!reason) throw new AccountError("Escribe el motivo.");
  return reason;
}

/** Nobody else changes the direction of the centre meanwhile. */
export async function holdCentre(tx: Sql, orgId: string): Promise<{ name: string }> {
  const [org] = await tx<{ name: string }>`
    select name from app_org where id = ${orgId} for update`;
  if (!org) throw new AccountError("Ese centro no está.");
  return org;
}
/** Still, once nobody else can change it: two who take it from each other do not both manage. */
export async function stillDirects(tx: Sql, orgId: string, userId: string): Promise<void> {
  const [still] = await tx`select 1 from app_org_member where org_id = ${orgId}
    and user_id = ${userId} and role_id = 'director' and held_at is null`;
  if (!still) throw new AccountError("Ya no diriges este centro.");
}

/** Who takes it: an account that is on, and that does not run the installation. */
async function taker(sql: Sql, userId: string): Promise<Known> {
  const [one] = await sql<Known & { active: boolean; admin: boolean }>`
    select p.user_id as id, u.name, p.login, p.active,
      exists (select 1 from app_admin a where a.user_id = p.user_id) as admin
    from app_person p join "user" u on u.id = p.user_id where p.user_id = ${userId}`;
  if (!one) throw new AccountError("Esa cuenta no está.");
  if (!one.active) throw new AccountError("Esa cuenta está desactivada.");
  if (one.admin)
    throw new AccountError("Quien administra la instalación no puede tener un rol en un centro.");
  return one;
}

/** One leaves it and the other has it, in the same moment. */
async function pass(tx: Sql, orgId: string, from: string | null, to: string, by: string) {
  if (from && from !== to)
    await tx`delete from app_org_member
      where org_id = ${orgId} and user_id = ${from} and role_id = 'director'`;
  await tx`insert into app_org_member (org_id, user_id, role_id, granted_by)
    values (${orgId}, ${to}, 'director', ${by})
    on conflict (org_id, user_id, role_id)
      do update set held_at = null, granted_by = excluded.granted_by, at = now()`;
}

/** By whoever directs the centre: they keep their other roles. */
export async function handOver(
  { sql, person }: In,
  { orgId, userId, reason: given }: { orgId: string; userId: string; reason: string },
) {
  if (userId === person.id) throw new AccountError("Elige a otra persona.");
  const reason = reasonOf(given);
  await sql.transaction(async (tx) => {
    await holdCentre(tx, orgId);
    await stillDirects(tx, orgId, person.id);
    const to = await taker(tx, userId);
    await pass(tx, orgId, person.id, to.id, person.id);
    // What was asked for from outside has nothing left to change.
    await tx`update app_handover set review = 'withdrawn', reviewer_id = ${person.id},
        reviewed_at = now()
      where org_id = ${orgId} and review is null and from_id = ${person.id}`;
    await told(tx, person, orgId, `Pasó la dirección a ${to.login}. Motivo: ${reason}`);
  });
  return {};
}

/**
 * Who may say whether it is done: whoever takes care of the data of the centre, or another of its
 * direction or of a centre over it. Only if there is nobody so, anybody of its team: their role was
 * given by a direction, and never by whoever runs the installation.
 */
async function approversOf(
  sql: Sql,
  orgId: string,
  apart: readonly (string | null)[],
): Promise<ReadonlySet<string>> {
  const roles = await rolesIn(sql, orgId);
  const supervises = new Set(
    roles.filter(({ keys }) => keys.includes(PERMISSION.clinicSupervise)).map(({ id }) => id),
  );
  const members = await sql<{ id: string; role: string; here: boolean }>`
    with recursive up as (
      select id, parent_id from app_org where id = ${orgId}
      union select o.id, o.parent_id from app_org o join up on o.id = up.parent_id
    )
    select m.user_id as id, m.role_id as role, m.org_id = ${orgId} as here
    from app_org_member m join up on up.id = m.org_id join app_person p on p.user_id = m.user_id
    where p.active and not p.must_change and m.held_at is null
      and (m.ends_at is null or m.ends_at > now())`;
  const able = members.filter(({ id }) => !apart.includes(id));
  const first = able.filter(
    ({ role, here }) => role === "director" || (here && supervises.has(role)),
  );
  return new Set((first.length ? first : able.filter(({ here }) => here)).map(({ id }) => id));
}

/** By whoever runs the installation: it changes nothing until somebody of the centre approves it. */
export async function askHandover(
  { sql, person }: In,
  {
    orgId,
    fromId,
    userId,
    reason: given,
  }: { orgId: string; fromId?: string; userId: string; reason: string },
) {
  if (userId === person.id) throw new AccountError("Eso no se puede hacer con la propia cuenta.");
  const reason = reasonOf(given);
  const id = randomUUID();
  await sql.transaction(async (tx) => {
    await holdCentre(tx, orgId);
    const [waits] = await tx`select 1 from app_handover where org_id = ${orgId} and review is null`;
    if (waits) throw new AccountError("Ese centro ya tiene un relevo por aprobar.");
    const from = await leaver(tx, orgId, fromId ?? null, userId);
    const to = await taker(tx, userId);
    if (!(await approversOf(tx, orgId, [from?.id ?? null, to.id])).size)
      throw new AccountError(
        "No hay nadie en el centro que pueda aprobarlo. Activa la cuenta de alguien de su equipo.",
      );
    await tx`insert into app_handover (id, org_id, from_id, to_id, reason, actor_id)
      values (${id}, ${orgId}, ${from?.id ?? null}, ${to.id}, ${reason}, ${person.id})`;
    await told(
      tx,
      person,
      orgId,
      `Pidió el relevo de la dirección: ${changeOf(from?.login, to.login)}. Motivo: ${reason}`,
    );
  });
  return { id };
}
const changeOf = (from: string | null | undefined, to: string) =>
  from === to ? `confirmar a ${to}` : from ? `${from} por ${to}` : to;

/** Who leaves it, who has to have it. Nobody, only if nobody has it. */
async function leaver(tx: Sql, orgId: string, fromId: string | null, toId: string) {
  const all = await tx<Known & { held: boolean }>`
    select m.user_id as id, u.name, p.login, m.held_at is not null as held
    from app_org_member m join "user" u on u.id = m.user_id join app_person p on p.user_id = u.id
    where m.org_id = ${orgId} and m.role_id = 'director'`;
  const from = all.find(({ id }) => id === fromId);
  if (!from && (fromId || all.length))
    throw new AccountError("Quien deja la dirección ya no la tiene. Revísalo de nuevo.");
  if (from?.id === toId && !from.held)
    throw new AccountError("Esa persona ya tiene la dirección del centro.");
  return from ?? null;
}

type Waiting = {
  id: string;
  orgId: string;
  fromId: string | null;
  toId: string;
};
const waiting = async (tx: Sql, id: string): Promise<Waiting> => {
  const [one] = await tx<Waiting>`
    select id, org_id as "orgId", from_id as "fromId", to_id as "toId"
    from app_handover where id = ${id} and review is null`;
  if (!one) throw new AccountError(GONE);
  return one;
};
const answer = (tx: Sql, id: string, review: string, by: string, note = "") =>
  tx`update app_handover set review = ${review}, reviewer_id = ${by}, note = ${note},
    reviewed_at = now() where id = ${id}`;

export async function withdrawHandover({ sql, person }: In, { id }: { id: string }) {
  const { orgId } = await waiting(sql, id);
  await sql.transaction(async (tx) => {
    await holdCentre(tx, orgId);
    await waiting(tx, id);
    await answer(tx, id, "withdrawn", person.id);
    await told(tx, person, orgId, "Retiró el relevo de la dirección que esperaba aprobación");
  });
  return {};
}

export async function reviewHandover(
  { sql, person }: In,
  { id, approve, note: given }: { id: string; approve: boolean; note: string },
) {
  const { orgId } = await waiting(sql, id);
  await sql.transaction(async (tx) => {
    await holdCentre(tx, orgId);
    const one = await waiting(tx, id);
    if (!(await approversOf(tx, orgId, [one.fromId, one.toId])).has(person.id))
      throw new AccountError("Tu rol no permite hacer esto.");
    const note = clean(given);
    const [names] = await tx<{ from: string | null; to: string }>`
      select (select login from app_person where user_id = ${one.fromId}) as from,
        (select login from app_person where user_id = ${one.toId}) as to`;
    if (approve) {
      // As it is now, and not as it was when it was asked for.
      await leaver(tx, orgId, one.fromId, one.toId);
      await taker(tx, one.toId);
      await pass(tx, orgId, one.fromId, one.toId, person.id);
    } else if (!note) throw new AccountError("Escribe por qué no se aprueba.");
    await answer(tx, id, approve ? "approved" : "refused", person.id, note);
    await told(
      tx,
      person,
      orgId,
      `${approve ? "Aprobó" : "Rechazó"} el relevo de la dirección: ${changeOf(names!.from, names!.to)}${note ? `. ${note}` : ""}`,
    );
  });
  return {};
}

export type Handover = {
  id: string;
  orgId: string;
  centre: string;
  from: Known | null;
  /** With since when the account is there, and what they do in the centre. */
  to: Known & { since: number; roles: string[] };
  actor: string;
  reason: string;
  at: number;
  /** Whether whoever asks may say yes or no. */
  may: boolean;
};
/** Those that wait, for whoever may answer them and for the direction they are about. */
export async function listHandovers({ sql, person }: In): Promise<{ handovers: Handover[] }> {
  const rows = await sql<{
    id: string;
    orgId: string;
    centre: string;
    fromId: string | null;
    fromName: string | null;
    fromLogin: string | null;
    toId: string;
    toName: string;
    toLogin: string;
    since: unknown;
    actor: string;
    reason: string;
    at: unknown;
  }>`
    select h.id, h.org_id as "orgId", o.name as centre, h.reason, h.at,
      h.from_id as "fromId", fu.name as "fromName", fp.login as "fromLogin",
      h.to_id as "toId", tu.name as "toName", tp.login as "toLogin", tp.created_at as since,
      coalesce(nullif(au.name, ''), ap.login) as actor
    from app_handover h join app_org o on o.id = h.org_id
      left join "user" fu on fu.id = h.from_id left join app_person fp on fp.user_id = h.from_id
      join "user" tu on tu.id = h.to_id join app_person tp on tp.user_id = h.to_id
      join "user" au on au.id = h.actor_id join app_person ap on ap.user_id = h.actor_id
    where h.review is null order by h.seq`;
  const handovers: Handover[] = [];
  for (const row of rows) {
    const may = (await approversOf(sql, row.orgId, [row.fromId, row.toId])).has(person.id);
    if (!may && !person.roles.get(row.orgId)?.includes("director")) continue;
    const roles = await rolesIn(sql, row.orgId);
    const has = await sql<{ role: string }>`select role_id as role from app_org_member
      where org_id = ${row.orgId} and user_id = ${row.toId}
        and (ends_at is null or ends_at > now())`;
    handovers.push({
      id: row.id,
      orgId: row.orgId,
      centre: row.centre,
      from: row.fromId ? { id: row.fromId, name: row.fromName!, login: row.fromLogin! } : null,
      to: {
        id: row.toId,
        name: row.toName,
        login: row.toLogin,
        since: new Date(row.since as string).getTime(),
        roles: roles
          .filter(({ id }) => has.some(({ role }) => role === id))
          .map(({ name }) => name),
      },
      actor: row.actor,
      reason: row.reason,
      at: new Date(row.at as string).getTime(),
      may,
    });
  }
  return { handovers };
}
