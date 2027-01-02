import { randomInt, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { centreDetails, type CentreDetails } from "@/domain/centres";
import { validTaxId } from "@/domain/clinic-papers";
import { LOGIN, mailOf, type Me } from "@/domain/accounts";
import { partsIn, validZone } from "@/domain/clinic-agenda";
import type { Sql } from "@/lib/db";
import { AccountError } from "@/server/account-error";
import { logActivity } from "@/server/audit";
import { holdCentre, stillDirects } from "@/server/handover";
import { rolesIn } from "@/server/roles";
import { placeName, placesIn } from "@/server/clinic/ecuador-places";
import { endSessions, requirePerson, type Person } from "@/server/session";

/**
 * Accounts, centres and who does what in each one (docs/ACCESS.md). Two powers that nobody holds
 * together: whoever runs the installation makes accounts and centres and names the first director
 * of each, before it has patients; the direction says who works there and as what. Neither sees a patient, and nobody
 * gives a role to themselves.
 */

type In<Input> = (context: { sql: Sql; person: Person }, input: Input) => Promise<object>;

function door<Input>(allowed: (person: Person, input: Input) => boolean, run: In<Input>) {
  return async ({ context, data }: { context: { userId: string }; data: Input }) => {
    try {
      const opened = await requirePerson(context.userId);
      if (!allowed(opened.person, data)) throw new AccountError("Tu rol no permite hacer esto.");
      return { ok: true as const, ...(await run(opened, data)) };
    } catch (error) {
      if (error instanceof AccountError) return { ok: false as const, error: error.message };
      if (error instanceof Error && error.name === "UnauthorizedError") throw error;
      if (/apart:/.test(String((error as Error)?.message)))
        return {
          ok: false as const,
          error: "Quien administra la instalación no puede tener un rol en un centro.",
        };
      console.error("[accounts]", error instanceof Error ? error.message : "error");
      return { ok: false as const, error: "No se pudo completar." };
    }
  };
}
/** The type of what is answered, kept through the door. */
type Run<Input, Output extends object> = (
  context: { sql: Sql; person: Person },
  input: Input,
) => Promise<Output>;
type Said<Output> = ({ ok: true } & Output) | { ok: false; error: string };
type Door<Input, Output> = (call: {
  context: { userId: string };
  data: Input;
}) => Promise<Said<Output>>;

/** For whoever runs the installation. */
export const adminDoor = <Input, Output extends object>(run: Run<Input, Output>) =>
  door<Input>((person) => person.admin, run) as Door<Input, Output>;
/** For the direction of the centre that is told. */
export const directorDoor = <Input extends { orgId: string }, Output extends object>(
  run: Run<Input, Output>,
) =>
  door<Input>(
    (person, { orgId }) => person.roles.get(orgId)?.includes("director") === true,
    run,
  ) as Door<Input, Output>;

/** For whoever works in a centre: what each one may do in it is looked at inside. */
export const staffDoor = <Input, Output extends object>(run: Run<Input, Output>) =>
  door<Input>((person) => !person.admin && person.roles.size > 0, run) as Door<Input, Output>;

/** For whoever gives a centre its data: the installation, or a direction. */
export const centreDoor = <Input, Output extends object>(run: Run<Input, Output>) =>
  door<Input>(
    (person) => person.admin || [...person.roles.values()].some((all) => all.includes("director")),
    run,
  ) as Door<Input, Output>;

const by = ({ id, name, login }: Person) => ({ actorId: id, actorName: name || login });

export function meOf(person: Person): Me {
  return {
    id: person.id,
    name: person.name,
    login: person.login,
    admin: person.admin,
    mustChange: person.mustChange,
    works: person.roles.size > 0,
  };
}

// Without those that are taken for another.
const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
/** To come in once, and choose another: some 99 bits. */
export const passwordForOnce = (): string =>
  Array.from({ length: 4 }, () =>
    Array.from({ length: 5 }, () => LETTERS[randomInt(LETTERS.length)]).join(""),
  ).join("-");

export async function makeAccount(
  sql: Sql,
  { name, login, password }: { name: string; login: string; password: string },
): Promise<string> {
  const id = randomUUID();
  await sql`insert into "user" (id, name, email, "emailVerified")
    values (${id}, ${name}, ${mailOf(login)}, true)`;
  await sql`insert into account (id, "accountId", "providerId", "userId", password, "updatedAt")
    values (${randomUUID()}, ${id}, 'credential', ${id}, ${await hashPassword(password)}, now())`;
  await sql`insert into app_person (user_id, login) values (${id}, ${login})`;
  return id;
}

export async function createAccount(
  { sql, person }: { sql: Sql; person: Person },
  { name, login }: { name: string; login: string },
) {
  if (!LOGIN.test(login))
    throw new AccountError("El usuario lleva entre 3 y 40 letras, números, puntos o guiones.");
  const password = passwordForOnce();
  const id = await sql.transaction(async (tx) => {
    const [had] = await tx`select 1 from app_person where login = ${login}`;
    if (had) throw new AccountError("Ese usuario ya existe.");
    const made = await makeAccount(tx, { name, login, password });
    await logActivity(tx, { ...by(person), area: "Cuentas", message: `Creó la cuenta ${login}` });
    return made;
  });
  return { id, password };
}

const NOT_YOU = "Eso no se puede hacer con la propia cuenta.";
async function accountOf(sql: Sql, userId: string) {
  const [row] = await sql<{ login: string; name: string; active: boolean; admin: boolean }>`
    select p.login, u.name, p.active,
      exists (select 1 from app_admin a where a.user_id = p.user_id) as admin
    from app_person p join "user" u on u.id = p.user_id where p.user_id = ${userId}`;
  if (!row) throw new AccountError("Esa cuenta no está.");
  return row;
}

export async function listAccounts({ sql }: { sql: Sql }) {
  const accounts = await sql<{
    id: string;
    name: string;
    login: string;
    active: boolean;
    admin: boolean;
    mustChange: boolean;
  }>`
    select p.user_id as id, u.name, p.login, p.active, p.must_change as "mustChange",
      exists (select 1 from app_admin a where a.user_id = p.user_id) as admin
    from app_person p join "user" u on u.id = p.user_id order by lower(u.name), p.login`;
  return { accounts };
}

export async function setActive(
  { sql, person }: { sql: Sql; person: Person },
  { userId, active }: { userId: string; active: boolean },
) {
  if (userId === person.id) throw new AccountError(NOT_YOU);
  const { login } = await accountOf(sql, userId);
  await sql`update app_person set active = ${active} where user_id = ${userId}`;
  if (!active) await endSessions(sql, userId);
  await logActivity(sql, {
    ...by(person),
    area: "Cuentas",
    message: `${active ? "Activó" : "Desactivó"} la cuenta ${login}`,
  });
  return {};
}

/**
 * Whoever sets the password of somebody could come in as them: until a director says that it is
 * them, the account has none of its roles.
 */
export async function resetPassword(
  { sql, person }: { sql: Sql; person: Person },
  { userId }: { userId: string },
) {
  if (userId === person.id) throw new AccountError(NOT_YOU);
  const { login } = await accountOf(sql, userId);
  const password = passwordForOnce();
  const hash = await hashPassword(password);
  await sql.transaction(async (tx) => {
    await tx`update app_org_member set held_at = now()
      where user_id = ${userId} and held_at is null`;
    await tx`update account set password = ${hash}, "updatedAt" = now()
      where "userId" = ${userId} and "providerId" = 'credential'`;
    await tx`update app_person set must_change = true where user_id = ${userId}`;
    await endSessions(tx, userId);
    const centres = await tx<{ org: string }>`
      select distinct org_id as org from app_org_member where user_id = ${userId}`;
    const message = `Restableció la contraseña de ${login}`;
    await logActivity(tx, { ...by(person), area: "Cuentas", message });
    for (const { org } of centres)
      await logActivity(tx, {
        ...by(person),
        orgId: org,
        area: "Equipo",
        message: `${message}: sus roles esperan confirmación`,
      });
  });
  return { password };
}

export async function setAdmin(
  { sql, person }: { sql: Sql; person: Person },
  { userId, admin }: { userId: string; admin: boolean },
) {
  if (userId === person.id) throw new AccountError(NOT_YOU);
  const { login } = await accountOf(sql, userId);
  if (admin)
    await sql`insert into app_admin (user_id, granted_by) values (${userId}, ${person.id})
      on conflict (user_id) do nothing`;
  else await sql`delete from app_admin where user_id = ${userId}`;
  await logActivity(sql, {
    ...by(person),
    area: "Cuentas",
    message: admin
      ? `Dio a ${login} la administración de la instalación`
      : `Quitó a ${login} la administración de la instalación`,
  });
  return {};
}

/** The centres, and who directs each one: an account that is on, and does not wait for anybody. */
const DIRECTS = `exists (select 1 from app_org_member m join app_person p on p.user_id = m.user_id
  where m.org_id = o.id and m.role_id = 'director' and m.held_at is null and p.active)`;
export async function listCentres({ sql }: { sql: Sql }) {
  const centres = await sql.query<{
    id: string;
    name: string;
    parent: string | null;
    directors: string;
    directed: boolean;
    healthCode: string;
    taxId: string;
    details: string;
    patients: boolean;
  }>(`select centre_has_patients(o.id) as patients, o.id, o.name, o.parent_id as parent, coalesce(o.health_code, '') as "healthCode",
      coalesce(o.tax_id, '') as "taxId", o.details, ${DIRECTS} as directed,
      coalesce((select string_agg(u.name, ', ' order by lower(u.name)) from app_org_member m
        join "user" u on u.id = m.user_id
        where m.org_id = o.id and m.role_id = 'director'), '') as directors
    from app_org o order by lower(o.name)`);
  const leads = await sql<{
    org: string;
    id: string;
    name: string;
    login: string;
    active: boolean;
    held: boolean;
  }>`
    select m.org_id as org, m.user_id as id, u.name, p.login, p.active,
      m.held_at is not null as held
    from app_org_member m join "user" u on u.id = m.user_id join app_person p on p.user_id = u.id
    where m.role_id = 'director' order by lower(u.name)`;
  const asked = await sql<{ org: string; id: string; to: string }>`
    select h.org_id as org, h.id, u.name as to from app_handover h join "user" u on u.id = h.to_id
    where h.review is null`;
  return {
    centres: centres.map(({ details, ...one }) => ({
      ...one,
      ...centreDetails(details),
      /** Each one who has the direction, even if it does not open anything now. */
      leads: leads.filter(({ org }) => org === one.id).map(({ org: _, ...lead }) => lead),
      /** The change of direction that waits for somebody of the centre. */
      handover: asked.find(({ org }) => org === one.id) ?? null,
    })),
  };
}
/** The provinces of the country, or what is in one or in a canton. */
export const listPlaces = async (_: unknown, { within }: { within: string }) => ({
  places: placesIn(within),
});

/** What other systems know a centre by. Both may be said later. */
export type CentreCodes = { healthCode: string; taxId: string } & CentreDetails;
async function codesOf(sql: Sql, given: CentreCodes, id?: string) {
  const healthCode = given.healthCode.replace(/\s/g, "").toUpperCase() || null;
  const taxId = given.taxId.replace(/[\s-]/g, "") || null;
  if (healthCode && !/^[A-Z0-9-]{1,20}$/.test(healthCode))
    throw new AccountError("El Unicódigo solo tiene letras y números.");
  if (taxId && !validTaxId(taxId))
    throw new AccountError("El RUC no es válido: revisa los 13 dígitos.");
  const [had] = await sql`select 1 from app_org
    where health_code = ${healthCode}::text and id is distinct from ${id ?? null}::text`;
  if (had) throw new AccountError("Ese Unicódigo ya es de otro centro.");
  const { entity, type, phone, street, place } = given;
  if (place && !placeName(place)) throw new AccountError("Ese lugar no está en la lista.");
  return {
    healthCode,
    taxId,
    details: JSON.stringify({ entity, type, phone, street, place }),
  };
}

export async function setCentreCodes(
  { sql, person }: { sql: Sql; person: Person },
  { orgId, ...given }: CentreCodes & { orgId: string },
) {
  const { healthCode, taxId, details } = await codesOf(sql, given, orgId);
  const [org] = await sql<{ name: string }>`update app_org
    set health_code = ${healthCode}, tax_id = ${taxId}, details = ${details}
    where id = ${orgId} returning name`;
  if (!org) throw new AccountError("Ese centro no está.");
  await logActivity(sql, {
    ...by(person),
    orgId,
    area: "Centros",
    message: `Cambió los datos de ${org.name}: Unicódigo ${healthCode ?? "ninguno"}, RUC ${taxId ?? "ninguno"}`,
  });
  return {};
}

async function insertCentre(
  sql: Sql,
  name: string,
  parentId: string | null,
  given: CentreCodes,
): Promise<string> {
  const { healthCode, taxId, details } = await codesOf(sql, given);
  const id = randomUUID();
  const [had] = await sql`select 1 from app_org
    where parent_id is not distinct from ${parentId}::text and lower(name) = lower(${name})`;
  if (had) throw new AccountError("Ya hay un centro con ese nombre.");
  await sql`insert into app_org (id, name, parent_id, health_code, tax_id, details)
    values (${id}, ${name}, ${parentId}, ${healthCode}, ${taxId}, ${details})`;
  return id;
}

/** An institution. Those under it share its patients, so they are opened by its direction. */
export async function createInstitution(
  { sql, person }: { sql: Sql; person: Person },
  { name, ...codes }: CentreCodes & { name: string },
) {
  const id = await insertCentre(sql, name, null, codes);
  await logActivity(sql, {
    ...by(person),
    orgId: id,
    area: "Centros",
    message: `Creó el centro ${name}`,
  });
  return { id };
}

export async function openBranch(
  { sql, person }: { sql: Sql; person: Person },
  { orgId, name, ...codes }: CentreCodes & { orgId: string; name: string },
) {
  const id = await sql.transaction(async (tx) => {
    const made = await insertCentre(tx, name, orgId, codes);
    await tx`insert into app_org_member (org_id, user_id, role_id, granted_by)
      values (${made}, ${person.id}, 'director', ${person.id})`;
    await logActivity(tx, {
      ...by(person),
      orgId: made,
      area: "Centros",
      message: `Abrió el centro ${name}`,
    });
    return made;
  });
  return { id };
}

/**
 * Only while nobody directs it and it has no patients: from then on, its direction names the others,
 * or somebody of the centre approves who takes it (server/handover.ts).
 */
export async function nameDirector(
  { sql, person }: { sql: Sql; person: Person },
  { orgId, userId }: { orgId: string; userId: string },
) {
  if (userId === person.id) throw new AccountError(NOT_YOU);
  const { login, active } = await accountOf(sql, userId);
  if (!active) throw new AccountError("Esa cuenta está desactivada.");
  await sql.transaction(async (tx) => {
    await holdCentre(tx, orgId);
    const [{ directed, patients }] = (await tx.query(
      `select ${DIRECTS} as directed, centre_has_patients(o.id) as patients
       from app_org o where o.id = $1`,
      [orgId],
    )) as [{ directed: boolean; patients: boolean }];
    if (directed) throw new AccountError("Ese centro ya tiene dirección: ella nombra a las demás.");
    if (patients)
      throw new AccountError(
        "Ese centro ya tiene pacientes: pide el relevo de la dirección, y alguien del centro lo aprueba.",
      );
    // Whoever had it, and could not use it, does not have it back with their account.
    await tx`delete from app_org_member
      where org_id = ${orgId} and role_id = 'director' and user_id <> ${userId}`;
    await tx`insert into app_org_member (org_id, user_id, role_id, granted_by)
      values (${orgId}, ${userId}, 'director', ${person.id})
      on conflict (org_id, user_id, role_id)
        do update set held_at = null, granted_by = excluded.granted_by, at = now()`;
    await logActivity(tx, {
      ...by(person),
      orgId,
      area: "Equipo",
      message: `Dio la dirección a ${login}`,
    });
  });
  return {};
}

export async function listStaff({ sql }: { sql: Sql }, { orgId }: { orgId: string }) {
  const rows = await sql<{
    id: string;
    name: string;
    login: string;
    active: boolean;
    role: string;
    held: boolean;
    ends: unknown;
    ended: boolean;
  }>`
    select m.user_id as id, u.name, p.login, p.active, m.role_id as role,
      m.held_at is not null as held, m.ends_at as ends,
      coalesce(m.ends_at <= now(), false) as ended
    from app_org_member m join "user" u on u.id = m.user_id
    join app_person p on p.user_id = m.user_id
    where m.org_id = ${orgId} order by lower(u.name), p.login, m.role_id`;
  type Member = Pick<(typeof rows)[number], "id" | "name" | "login" | "active" | "held"> & {
    roles: string[];
    /** Until when they have some of them, and when they stopped having others. */
    ends: Record<string, number>;
    ended: Record<string, number>;
  };
  const staff = new Map<string, Member>();
  for (const { role, ends, ended, held, ...one } of rows) {
    const had = staff.get(one.id) ?? { ...one, held: false, roles: [], ends: {}, ended: {} };
    const at = ends === null ? null : new Date(ends as string).getTime();
    if (ended) had.ended[role] = at!;
    else {
      had.roles.push(role);
      if (at !== null) had.ends[role] = at;
      had.held ||= held;
    }
    staff.set(one.id, had);
  }
  return { staff: [...staff.values()], roles: await rolesIn(sql, orgId) };
}

/** By the whole of their login: there is no list of everybody to look through. */
export async function findAccount(
  { sql }: { sql: Sql },
  { login }: { orgId: string; login: string },
) {
  const [account] = await sql<{ id: string; name: string; login: string }>`
    select p.user_id as id, u.name, p.login from app_person p join "user" u on u.id = p.user_id
    where p.login = ${login.trim().toLowerCase()} and p.active
      and not exists (select 1 from app_admin a where a.user_id = p.user_id)`;
  if (!account) throw new AccountError("No hay ninguna cuenta activa con ese usuario.");
  return { account };
}

/** A moment as it is written in the log, where whoever gives the role is. */
function writtenAt(at: number, zone: string): string {
  const { day, minute } = partsIn(at, zone);
  const two = (one: number) => String(one).padStart(2, "0");
  return `${day.split("-").reverse().join("/")} ${two(Math.floor(minute / 60))}:${two(minute % 60)}`;
}

/**
 * All the roles of somebody in a centre, as they are to be, some of them only until a moment
 * (`ends`). Confirms the ones that waited.
 */
export async function setRoles(
  { sql, person }: { sql: Sql; person: Person },
  {
    orgId,
    userId,
    roles,
    ends,
    zone,
  }: {
    orgId: string;
    userId: string;
    roles: readonly string[];
    ends: Readonly<Record<string, number>>;
    zone: string;
  },
) {
  if (userId === person.id) throw new AccountError("Nadie se da ni se quita roles a sí mismo.");
  if (!validZone(zone)) throw new AccountError("No se pudo completar.");
  const until = new Map(Object.entries(ends).filter(([role]) => roles.includes(role)));
  if (until.has("director")) throw new AccountError("El rol de Dirección no lleva fecha de fin.");
  if ([...until.values()].some((at) => at <= Date.now()))
    throw new AccountError("La fecha de fin ya pasó.");
  const { login } = await accountOf(sql, userId);
  await sql.transaction(async (tx) => {
    await holdCentre(tx, orgId);
    await stillDirects(tx, orgId, person.id);
    // None of them is removed meanwhile.
    await tx`select 1 from app_role where org_id = ${orgId} for key share`;
    const given = (await rolesIn(tx, orgId)).filter(({ id }) => roles.includes(id));
    if (given.length !== new Set(roles).size) throw new AccountError("Ese rol ya no está.");
    await tx`delete from app_org_member where org_id = ${orgId} and user_id = ${userId}
      and role_id <> all (string_to_array(${roles.join()}, ','))`;
    for (const role of new Set(roles)) {
      const at = until.get(role);
      const end = at === undefined ? null : new Date(at).toISOString();
      await tx`insert into app_org_member (org_id, user_id, role_id, granted_by, ends_at)
        values (${orgId}, ${userId}, ${role}, ${person.id}, ${end}::timestamptz)
        on conflict (org_id, user_id, role_id)
          do update set held_at = null, granted_by = excluded.granted_by,
            ends_at = excluded.ends_at, at = now()`;
    }
    const told = given.map(({ id, name }) => {
      const at = until.get(id);
      return at === undefined ? name : `${name} (hasta ${writtenAt(at, zone)})`;
    });
    await logActivity(tx, {
      ...by(person),
      orgId,
      area: "Equipo",
      message: given.length
        ? `Dejó a ${login} con: ${told.join(", ")}`
        : `Quitó a ${login} del centro`,
    });
  });
  return {};
}

export async function listParts({ sql }: { sql: Sql }) {
  return { parts: await sql<{ id: string; enabled: boolean }>`select id, enabled from app_part` };
}
export async function setPart(
  { sql, person }: { sql: Sql; person: Person },
  { id, enabled }: { id: string; enabled: boolean },
) {
  await sql`update app_part set enabled = ${enabled} where id = ${id}`;
  await logActivity(sql, {
    ...by(person),
    area: "Partes",
    message: `${enabled ? "Activó" : "Desactivó"} ${id}`,
  });
  return {};
}

export type Event = {
  seq: number;
  actor: string;
  area: string;
  outcome: "ok" | "denied";
  message: string;
  at: string;
};
/** What was done: in a centre for its direction, everywhere for whoever runs the installation. */
export async function readActivity(sql: Sql, orgId: string | null, before?: number) {
  const rows = await sql<Omit<Event, "at" | "seq"> & { at: unknown; seq: unknown }>`
    select seq, actor_name as actor, area, outcome, message, at from audit_event
    where (${orgId}::text is null or org_id = ${orgId}) and seq < ${before ?? 9e15}::bigint
    order by seq desc limit 101`;
  const events: Event[] = rows
    .slice(0, 100)
    .map((one) => ({ ...one, seq: Number(one.seq), at: new Date(one.at as string).toISOString() }));
  return { events, more: rows.length > 100 };
}
