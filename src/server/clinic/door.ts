import type { z } from "zod";
import type { ClinicCentre } from "@/domain/clinic";
import { keysOf, PERMISSION, type PermissionKey } from "@/domain/permissions";
import type { Sql } from "@/lib/db";
import { encryptionReady } from "@/server/crypto";
import { UnauthorizedError } from "@/lib/auth/verify.server";
import { requirePerson } from "@/server/session";

/**
 * The way in of every server function of patients (docs/ACCESS.md). What somebody may do is said
 * centre by centre by their roles there: nobody has a key for all of them, and whoever runs the
 * installation has none. The clinical record asks besides for a reason to be with the patient
 * (reasons.ts).
 */
export class ClinicError extends Error {}
/** The record opens once it is said why. */
export class ReasonNeeded extends ClinicError {
  readonly patient: { id: string; name: string };
  constructor(patient: { id: string; name: string }) {
    super("Escribe primero el motivo para ver la historia de este paciente.");
    this.patient = patient;
  }
}

export type ClinicActor = {
  id: string;
  name: string;
  /** What they hold in each centre. */
  keys: ReadonlyMap<string, readonly PermissionKey[]>;
  /** Whether they hold it in any: it opens nothing by itself, the centre does. */
  can: (key: PermissionKey) => boolean;
};
export type ClinicContext = { sql: Sql; actor: ClinicActor };
export type Part =
  "clinic" | "admission" | "appointments" | "nursing" | "care" | "emergency" | "exchange";

/** What a part asks of whoever comes in through it, in the centre they come to. */
export const KEY_OF: Record<Part, PermissionKey> = {
  clinic: PERMISSION.clinicPatients,
  admission: PERMISSION.clinicRegister,
  appointments: PERMISSION.clinicAppoint,
  nursing: PERMISSION.clinicNurse,
  care: PERMISSION.clinicPractise,
  emergency: PERMISSION.clinicEmergency,
  exchange: PERMISSION.clinicReceive,
};

/**
 * The centres where somebody holds any of those keys (that of the part, unless others are said).
 * Each one belongs to an institution, which is what a patient is of: the nearest one above that
 * has patients already, or the top one.
 */
export async function centresOf(
  { sql, actor }: ClinicContext,
  part: Part = "clinic",
  keys: readonly PermissionKey[] = [KEY_OF[part]],
): Promise<ClinicCentre[]> {
  const orgs = await sql<{
    id: string;
    name: string;
    parent: string | null;
    has: boolean;
    open: boolean;
  }>`
    select o.id, o.name, o.parent_id as parent, i.org_id is not null as has,
      part_open(${part}) as open
    from app_org o left join clinic_institution i on i.org_id = o.id order by lower(o.name)`;
  const byId = new Map(orgs.map((org) => [org.id, org]));
  const institution = (id: string): string => {
    const seen = new Set<string>();
    let at = byId.get(id)!;
    while (!at.has && at.parent && byId.has(at.parent) && !seen.has(at.id)) {
      seen.add(at.id);
      at = byId.get(at.parent)!;
    }
    return at.id;
  };
  return orgs
    .filter((org) => org.open && actor.keys.get(org.id)?.some((key) => keys.includes(key)))
    .map(({ id, name }) => ({ id, name, institution: institution(id) }));
}

/** Not there and not allowed are the same answer. */
export async function requireCentre(
  context: ClinicContext,
  orgId: string,
  part?: Part,
  keys?: readonly PermissionKey[],
): Promise<ClinicCentre> {
  const centre = (await centresOf(context, part, keys)).find((one) => one.id === orgId);
  if (!centre) throw new ClinicError("No tienes acceso a eso en ese centro.");
  return centre;
}

export function requireKey({ actor }: ClinicContext, key: PermissionKey): void {
  if (!actor.can(key)) throw new ClinicError("Tu rol no permite hacer esto.");
}

export type Seen = {
  orgId: string;
  patientId?: string;
  action: string;
  shown?: number;
  /** What is read again and again while it is in sight: written once in so many minutes. */
  every?: number;
};

/** Written before what it tells of is answered: what cannot be written is not shown. */
export async function wasSeen(
  sql: Sql,
  { id, name }: ClinicActor,
  { orgId, patientId, action, shown = 1, every }: Seen,
): Promise<void> {
  const now = Date.now();
  if (every) {
    const [last] = await sql`
      select 1 from clinic_access where actor_id = ${id} and org_id = ${orgId}
        and patient_id is not distinct from ${patientId ?? null}::text and action = ${action}
        and shown = ${shown} and at > ${now - every * 60_000}::bigint limit 1`;
    if (last) return;
  }
  await sql`
    insert into clinic_access (org_id, patient_id, action, shown, actor_id, actor_name, at)
    values (${orgId}, ${patientId ?? null}, ${action}, ${shown}, ${id}, ${name}, ${now}::bigint)`;
}

/** In a list somebody is seen again and again: written once an hour of each one. */
const LISTED_MS = 60 * 60_000;

/**
 * A list, or what a search found: that it was asked for, and each patient it shows, so whoever
 * looks at who saw one of them finds it.
 */
export async function wereSeen(
  sql: Sql,
  actor: ClinicActor,
  {
    patientIds,
    ...seen
  }: Pick<Seen, "orgId" | "every"> & { action: "list" | "search"; patientIds: readonly string[] },
): Promise<void> {
  if (!patientIds.length) return;
  await wasSeen(sql, actor, { ...seen, shown: patientIds.length });
  const now = Date.now();
  await sql`
    insert into clinic_access (org_id, patient_id, action, actor_id, actor_name, at)
    select ${seen.orgId}, p.id, ${seen.action}, ${actor.id}, ${actor.name}, ${now}::bigint
    from (select distinct unnest(string_to_array(${patientIds.join("\n")}, E'\\n')) as id) p
    where not exists (
      select 1 from clinic_access a where a.patient_id = p.id and a.actor_id = ${actor.id}
        and a.org_id = ${seen.orgId} and a.action = ${seen.action}
        and a.at > ${now - LISTED_MS}::bigint)`;
}

async function openClinic(userId: string, part: Part): Promise<ClinicContext> {
  const { sql, person } = await requirePerson(userId);
  const [{ open }] = (await sql<{ open: boolean }>`select part_open(${part}) as open`) as [
    { open: boolean },
  ];
  if (!open) throw new ClinicError("Esta parte está desactivada.");
  const keys = new Map([...person.roles].map(([org, roles]) => [org, keysOf(roles)]));
  const can = (key: PermissionKey) => [...keys.values()].some((held) => held.includes(key));
  if (!can(PERMISSION.clinicUse)) throw new ClinicError("No tienes un rol en ningún centro.");
  if (!encryptionReady())
    throw new ClinicError(
      "Falta la clave de cifrado del servidor, o no es la de estos datos: no se puede abrir nada.",
    );
  return { sql, actor: { id: userId, name: person.name || person.login, keys, can } };
}

/** The shape is that of its validator, which has read the data already: here it gives the type. */
export function clinicDoor<Input, Output extends object>(
  part: Part,
  _shape: z.ZodType<Input>,
  run: (context: ClinicContext, input: Input) => Promise<Output>,
) {
  return async ({ context, data }: { context: { userId: string }; data: Input }) => {
    try {
      return { ok: true as const, ...(await run(await openClinic(context.userId, part), data)) };
    } catch (error) {
      // No session: whoever asks is told so, and not that something failed.
      if (error instanceof UnauthorizedError) throw error;
      if (error instanceof ClinicError) {
        const asks = error instanceof ReasonNeeded ? error.patient : undefined;
        return { ok: false as const, error: error.message, asks };
      }
      // Without the values of the query, which may be of a patient.
      console.error("[clinic]", error instanceof Error ? error.message : "error");
      return { ok: false as const, error: "No se pudo completar.", asks: undefined };
    }
  };
}
