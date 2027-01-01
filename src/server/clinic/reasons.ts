import {
  fullName,
  NOTELESS,
  type AccessReason,
  type ReasonKind,
  type ReasonReview,
} from "@/domain/clinic";
import { DAY_MS } from "@/domain/clinic-agenda";
import { PERMISSION } from "@/domain/permissions";
import type { Sql } from "@/lib/db";
import { patientIn } from "./attention";
import {
  ClinicError,
  ReasonNeeded,
  requireCentre,
  requireKey,
  wasSeen,
  wereSeen,
  type ClinicActor,
  type ClinicContext,
} from "./door";
import { patientOf, shortPatient, type PatientRow } from "./patients";
import { openKey, seal, unseal } from "./seal";

/**
 * Why a physician is with a patient (docs/ACCESS.md). Nothing is asked when it can be seen: an
 * appointment of these days where they practise, being in emergency there (if it was somebody else
 * who said that it is them), an attention of theirs, or that they have just
 * registered them. Otherwise they write it, which always opens the record, and somebody else
 * reviews it.
 */
const LASTS_MS = DAY_MS;
/** What is to come is prepared the days before. */
const AHEAD_MS = 3 * DAY_MS;
const PAGE = 50;
const partOf = (id: string) => `reason:${id}`;

/** Of those patients, the ones this person has a reason to be with. */
export async function withReason(
  sql: Sql,
  actor: ClinicActor,
  patientIds: readonly string[],
): Promise<Set<string>> {
  if (!patientIds.length) return new Set();
  const now = Date.now();
  const centres = [...actor.keys]
    .filter(([, keys]) => keys.includes(PERMISSION.clinicPractise))
    .map(([id]) => id);
  const rows = await sql<{ id: string }>`
    select p.id from (select distinct unnest(string_to_array(${patientIds.join("\n")}, E'\\n')) as id) p
    where exists (
        select 1 from clinic_care_version v join clinic_care c on c.id = v.care_id
        where c.patient_id = p.id and v.actor_id = ${actor.id})
      or exists (
        select 1 from clinic_appointment a where a.patient_id = p.id
          and a.org_id = any(string_to_array(${centres.join("\n")}, E'\\n'))
          and a.status in ('booked', 'arrived', 'fulfilled')
          and a.starts_at between ${now - DAY_MS}::bigint and ${now + AHEAD_MS}::bigint)
      or exists (
        select 1 from clinic_emergency e where e.patient_id = p.id
          and e.org_id = any(string_to_array(${centres.join("\n")}, E'\\n'))
          and not e.mistaken and e.linked_by <> ${actor.id} and part_open('emergency')
          and (e.left_at is null or e.left_at > ${now - DAY_MS}::bigint))
      or exists (
        select 1 from clinic_reason r where r.patient_id = p.id and r.actor_id = ${actor.id}
          and r.until > ${now}::bigint)
      or exists (
        select 1 from clinic_access s where s.patient_id = p.id and s.actor_id = ${actor.id}
          and s.action = 'create' and s.at > ${now - DAY_MS}::bigint)`;
  return new Set(rows.map(({ id }) => id));
}

/** Nothing of what a patient has is read nor written before this. */
export async function requireReason({ sql, actor }: ClinicContext, row: PatientRow): Promise<void> {
  if ((await withReason(sql, actor, [row.id])).has(row.id)) return;
  throw new ReasonNeeded({ id: row.id, name: fullName(patientOf(row)) });
}

export type ReasonInput = {
  /** Made by who sends it: the same one twice is one. */
  id: string;
  orgId: string;
  patientId: string;
  kind: ReasonKind;
  note: string;
};

export async function saveReason(context: ClinicContext, input: ReasonInput) {
  requireKey(context, PERMISSION.clinicPractise);
  const { sql, actor } = context;
  const { id, orgId, patientId, kind, note } = input;
  const centre = await requireCentre(context, orgId, "care");
  const { row, key } = await patientIn(context, patientId, "care");
  if (row.org !== centre.institution) throw new ClinicError("Ese paciente es de otra institución.");
  if (!note && !NOTELESS.includes(kind)) throw new ClinicError("Escribe el motivo.");
  const now = Date.now();
  await sql.transaction(async (tx) => {
    const [made] = await tx`
      insert into clinic_reason (id, org_id, patient_id, kind, note, actor_id, actor_name, at, until)
      values (${id}, ${orgId}, ${patientId}, ${kind}, ${seal(key, partOf(id), note)}, ${actor.id},
        ${actor.name}, ${now}::bigint, ${now + LASTS_MS}::bigint)
      on conflict (id) do nothing returning 1`;
    if (made) await wasSeen(tx, actor, { orgId, patientId, action: "reason" });
  });
  return { id };
}

/** The reasons written in a centre, the last ones first: to be reviewed, or reviewed already. */
export async function readReasons(
  context: ClinicContext,
  { orgId, reviewed, before }: { orgId: string; reviewed: boolean; before?: number },
): Promise<{ reasons: AccessReason[]; more: boolean }> {
  requireKey(context, PERMISSION.clinicSupervise);
  await requireCentre(context, orgId, "clinic", [PERMISSION.clinicSupervise]);
  const { sql, actor } = context;
  const rows = await sql<
    Omit<PatientRow, "id"> & {
      seq: unknown;
      reasonId: string;
      patientId: string;
      kind: ReasonKind;
      note: string;
      actorId: string;
      actor: string;
      at: unknown;
      review: ReasonReview | null;
      reviewer: string | null;
      attended: boolean;
    }
  >`
    select r.seq, r.id as "reasonId", r.patient_id as "patientId", r.kind, r.note,
      r.actor_id as "actorId", r.actor_name as actor, r.at, r.review, r.reviewer_name as reviewer,
      exists (select 1 from clinic_care_version v join clinic_care c on c.id = v.care_id
        where c.patient_id = r.patient_id and v.actor_id = r.actor_id
          and v.at between r.at and r.until) as attended,
      p.org_id as org, p.key, p.data, p.number, p.version, p.created_at as created,
      p.updated_at as updated
    from clinic_reason r join clinic_patient p on p.id = r.patient_id
    where r.org_id = ${orgId} and (r.review is not null) = ${reviewed}
      and (${before ?? null}::bigint is null or r.seq < ${before ?? null}::bigint)
    order by r.seq desc limit ${PAGE + 1}`;
  const shown = rows.slice(0, PAGE);
  await wereSeen(sql, actor, {
    orgId,
    action: "list",
    patientIds: shown.map((one) => one.patientId),
    every: 15,
  });
  return {
    reasons: shown.map((row) => ({
      seq: Number(row.seq),
      id: row.reasonId,
      patient: shortPatient({ ...row, id: row.patientId }),
      kind: row.kind,
      note: unseal(openKey(row.patientId, row.key), partOf(row.reasonId), row.note),
      actor: row.actor,
      mine: row.actorId === actor.id,
      at: Number(row.at),
      attended: row.attended,
      review: row.review,
      reviewer: row.reviewer ?? "",
    })),
    more: rows.length > PAGE,
  };
}

/** Said once, and by somebody else. */
export async function reviewReason(
  context: ClinicContext,
  { id, review }: { id: string; review: ReasonReview },
) {
  requireKey(context, PERMISSION.clinicSupervise);
  const { sql, actor } = context;
  const [row] = await sql<{ org: string; actor: string }>`
    select org_id as org, actor_id as actor from clinic_reason where id = ${id}`;
  if (!row) throw new ClinicError("Ese motivo no está.");
  await requireCentre(context, row.org, "clinic", [PERMISSION.clinicSupervise]);
  if (row.actor === actor.id) throw new ClinicError("Lo que escribiste tú lo revisa otra persona.");
  const [done] = await sql`
    update clinic_reason set review = ${review}, reviewer_id = ${actor.id},
      reviewer_name = ${actor.name}, reviewed_at = ${Date.now()}::bigint
    where id = ${id} and review is null returning 1`;
  if (!done) throw new ClinicError("Otra persona ya lo revisó.");
  return { id };
}
