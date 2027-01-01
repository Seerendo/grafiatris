import { createHash, randomUUID } from "node:crypto";
import type { Patient, PatientData, Sex } from "@/domain/clinic";
import { documentKey } from "@/domain/clinic";
import { differencesOf, whysOf, type Difference, type Why } from "@/domain/pairs";
import { PERMISSION } from "@/domain/permissions";
import type { Sql } from "@/lib/db";
import { decrypt, encrypt } from "@/server/crypto";
import { patientIn } from "./attention";
import { ClinicError, requireCentre, requireKey, wasSeen, wereSeen } from "./door";
import type { ClinicContext } from "./door";
import { readForeign, UnreadableFile, type ForeignRecord, type ForeignWho } from "./fhir-read";
import { alike, having, patientFor, patientOf, shortPatient } from "./patients";
import { requireReason } from "./reasons";
import { digester, openKey, seal, unseal } from "./seal";

/**
 * Records that another system wrote (docs/INTEROPERABILITY.md). They are kept as they came, beside
 * ours and never in them: a physician reads them and writes what they take for true. Whose they are
 * is always said by a person.
 */
/** Few: each of them is opened to know whose it is. */
const PAGE = 10;
/** What a system may leave waiting: from there on somebody has to look at it first. */
const MOST_WAITING = 200;
export class FullError extends Error {}
const partOf = (id: string) => `foreign:${id}`;
const digestOf = (file: string) => createHash("sha256").update(file).digest("hex");
const GONE = "Esa historia no está.";

export function parsed(file: string): ForeignRecord {
  try {
    return readForeign(file);
  } catch (error) {
    if (error instanceof UnreadableFile) throw new ClinicError(error.message);
    throw error;
  }
}

const SEXES: Record<string, Sex> = { female: "female", male: "male", other: "other" };
type Known = Pick<PatientData, "given" | "family" | "born" | "sex" | "documents">;
const knownOf = (who: ForeignWho): Known => ({
  given: who.given,
  family: who.family,
  born: who.born || null,
  sex: SEXES[who.gender] ?? "unknown",
  documents: who.papers.map(({ type, number, country }) => ({
    type,
    number,
    ...(country ? { country } : {}),
  })),
});
/** Other systems say only one of the two where here there are more. */
const comparable = (patient: Patient): Known => ({
  ...patient,
  sex: patient.sex === "transfemale" || patient.sex === "transmale" ? "unknown" : patient.sex,
});
export type Compared = { whys: Why[]; differences: Difference[] };
export const compareWho = (who: ForeignWho, patient: Patient): Compared => ({
  whys: whysOf(knownOf(who), comparable(patient)),
  differences: differencesOf(knownOf(who), comparable(patient)),
});
/** Whether nothing says that it is somebody else, and a document says that it is them. */
const surely = ({ whys, differences }: Compared) =>
  whys.includes("document") && !differences.length;

/** Who of an institution it may be of, those with the same document first. */
async function candidates(sql: Sql, institution: string, who: ForeignWho): Promise<Patient[]> {
  const digest = await digester(sql, institution);
  const found = new Map<string, Patient>();
  for (const { number } of who.papers.slice(0, 5)) {
    const key = documentKey(number);
    // What is longer is found by how it begins, and looked at below.
    if (key.length > 4)
      for (const row of await having(sql, institution, [digest(`n:${key.slice(0, 20)}`)], 5))
        found.set(row.id, shortPatient(row));
  }
  for (const one of await alike(
    sql,
    institution,
    { ...knownOf(who), phone: "", address: "", contacts: [], more: {} } as unknown as PatientData,
    digest,
  ))
    found.set(one.id, one);
  return [...found.values()].filter((one) => compareWho(who, one).whys.length).slice(0, 5);
}

/** Keeps what a system sent until somebody says whose it is. The same one twice is one. */
export async function receiveForeign(
  sql: Sql,
  {
    orgId,
    systemId,
    source,
    file,
  }: { orgId: string; systemId: string; source: string; file: string },
): Promise<{ id: string; fresh: boolean }> {
  parsed(file);
  const id = randomUUID();
  const digest = digestOf(file);
  const [{ waiting }] = (await sql<{ waiting: number }>`
    select count(*)::int as waiting from clinic_foreign
    where system_id = ${systemId} and status = 'waiting'`) as [{ waiting: number }];
  if (waiting >= MOST_WAITING) throw new FullError();
  const [made] = await sql`
    insert into clinic_foreign (id, org_id, system_id, source, status, file, digest, at)
    values (${id}, ${orgId}, ${systemId}, ${source}, 'waiting', ${encrypt(file)}, ${digest},
      ${Date.now()}::bigint)
    on conflict (org_id, digest) where status in ('waiting', 'linked') do nothing returning 1`;
  if (made) return { id, fresh: true };
  const [had] = await sql<{ id: string }>`
    select id from clinic_foreign where org_id = ${orgId} and digest = ${digest}
      and status in ('waiting', 'linked')`;
  return { id: had?.id ?? id, fresh: false };
}

/** Of what waits, whose it says it is. What is in it is not for who looks at this. */
export type Received = {
  seq: number;
  id: string;
  source: string;
  at: number;
  who: ForeignWho;
  candidates: (Compared & { patient: Patient })[];
};
export async function readReceived(
  context: ClinicContext,
  { orgId, before }: { orgId: string; before?: number },
): Promise<{ received: Received[]; more: boolean }> {
  requireKey(context, PERMISSION.clinicReceive);
  const { institution } = await requireCentre(context, orgId, "exchange");
  const { sql, actor } = context;
  const rows = await sql<{ seq: unknown; id: string; source: string; at: unknown; file: string }>`
    select seq, id, source, at, file from clinic_foreign
    where org_id = ${orgId} and status = 'waiting'
      and (${before ?? null}::bigint is null or seq < ${before ?? null}::bigint)
    order by seq desc limit ${PAGE + 1}`;
  const received: Received[] = [];
  for (const { file, ...row } of rows.slice(0, PAGE)) {
    const { who } = parsed(decrypt(file));
    received.push({
      ...row,
      seq: Number(row.seq),
      at: Number(row.at),
      who,
      candidates: (await candidates(sql, institution, who)).map((patient) => ({
        patient,
        ...compareWho(who, patient),
      })),
    });
  }
  await wereSeen(sql, actor, {
    orgId,
    action: "search",
    patientIds: [...new Set(received.flatMap((one) => one.candidates.map((of) => of.patient.id)))],
    every: 15,
  });
  return { received, more: rows.length > PAGE };
}

type Asks = { asks: Difference[] | null };
/** What does not fit is told first, and is only done once somebody says that it is them anyway. */
const unsure = (compared: Compared, sure: boolean): Asks | null =>
  sure || surely(compared) ? null : { asks: compared.differences };

/** Says whose it is: from then on only who may read the record of that patient reads it. */
export async function linkForeign(
  context: ClinicContext,
  { orgId, id, patientId, sure }: { orgId: string; id: string; patientId: string; sure: boolean },
): Promise<Asks> {
  requireKey(context, PERMISSION.clinicReceive);
  const { institution } = await requireCentre(context, orgId, "exchange");
  const { sql, actor } = context;
  return sql.transaction(async (tx) => {
    const { row, key } = await patientFor({ ...context, sql: tx }, patientId);
    if (row.org !== institution) throw new ClinicError("Ese paciente es de otra institución.");
    await tx`select 1 from clinic_patient where id = ${patientId} for update`;
    const [waiting] = await tx<{ file: string }>`
      select file from clinic_foreign where id = ${id} and org_id = ${orgId}
        and status = 'waiting' for update`;
    if (!waiting) throw new ClinicError("Otra persona ya decidió sobre esa historia.");
    const file = decrypt(waiting.file);
    const asks = unsure(compareWho(parsed(file).who, patientOf(row)), sure);
    if (asks) return asks;
    await tx`update clinic_foreign set status = 'linked', patient_id = ${patientId},
      file = ${seal(key, partOf(id), file)}, actor_id = ${actor.id}, actor_name = ${actor.name},
      decided_at = ${Date.now()}::bigint where id = ${id}`;
    await wasSeen(tx, actor, { orgId, patientId, action: "foreign" });
    return { asks: null };
  });
}

/** It is of nobody here: what it said is not kept. */
export async function refuseForeign(
  context: ClinicContext,
  { orgId, id, note }: { orgId: string; id: string; note: string },
) {
  requireKey(context, PERMISSION.clinicReceive);
  await requireCentre(context, orgId, "exchange");
  const { sql, actor } = context;
  const [done] = await sql`
    update clinic_foreign set status = 'refused', file = '', note = ${note},
      actor_id = ${actor.id}, actor_name = ${actor.name}, decided_at = ${Date.now()}::bigint
    where id = ${id} and org_id = ${orgId} and status = 'waiting' returning 1`;
  if (!done) throw new ClinicError("Otra persona ya decidió sobre esa historia.");
  return { id };
}

/** A physician who is with the patient brings a file that they were given. */
export async function addForeign(
  context: ClinicContext,
  {
    patientId,
    source,
    file,
    sure,
  }: { patientId: string; source: string; file: string; sure: boolean },
): Promise<Asks> {
  requireKey(context, PERMISSION.clinicPractise);
  const { sql, actor } = context;
  const { row, orgId } = await patientIn(context, patientId, "care");
  await requireReason(context, row);
  const asks = unsure(compareWho(parsed(file).who, patientOf(row)), sure);
  if (asks) return asks;
  const id = randomUUID();
  const now = Date.now();
  await sql.transaction(async (tx) => {
    const { key } = await patientFor({ ...context, sql: tx }, patientId);
    await tx`select 1 from clinic_patient where id = ${patientId} for update`;
    const [made] = await tx`
      insert into clinic_foreign (id, org_id, source, status, patient_id, file, digest, at,
        actor_id, actor_name, decided_at)
      values (${id}, ${orgId}, ${source}, 'linked', ${patientId}, ${seal(key, partOf(id), file)},
        ${digestOf(file)}, ${now}::bigint, ${actor.id}, ${actor.name}, ${now}::bigint)
      on conflict (org_id, digest) where status in ('waiting', 'linked') do nothing returning 1`;
    if (!made) throw new ClinicError("Ese archivo ya se recibió.");
    await wasSeen(tx, actor, { orgId, patientId, action: "foreign" });
  });
  return { asks: null };
}

export type Foreign = Omit<ForeignRecord, "who"> & {
  id: string;
  source: string;
  at: number;
  actor: string;
};
/** What other systems wrote of a patient, for who may read their record. */
export async function readForeigns(
  context: ClinicContext,
  patientId: string,
): Promise<{ foreign: Foreign[] }> {
  requireKey(context, PERMISSION.clinicPractise);
  const { sql, actor } = context;
  const { row, orgId } = await patientIn(context, patientId, "care");
  await requireReason(context, row);
  await wasSeen(sql, actor, { orgId, patientId, action: "record", every: 15 });
  const key = openKey(row.id, row.key);
  const rows = await sql<{ id: string; source: string; at: unknown; actor: string; file: string }>`
    select id, source, at, actor_name as actor, file from clinic_foreign
    where patient_id = ${patientId} and status = 'linked' order by seq desc`;
  return {
    foreign: rows.map(({ file, ...one }) => {
      const { who: _, ...record } = parsed(unseal(key, partOf(one.id), file));
      return { ...one, at: Number(one.at), ...record };
    }),
  };
}

/** It was not of them: it is no longer shown, and is kept sealed as what was done. */
export async function removeForeign(
  context: ClinicContext,
  { patientId, id, note }: { patientId: string; id: string; note: string },
) {
  requireKey(context, PERMISSION.clinicPractise);
  const { sql, actor } = context;
  const { row, orgId } = await patientIn(context, patientId, "care");
  await requireReason(context, row);
  await sql.transaction(async (tx) => {
    const [done] = await tx`
      update clinic_foreign set status = 'removed', note = ${note}, actor_id = ${actor.id},
        actor_name = ${actor.name}, decided_at = ${Date.now()}::bigint
      where id = ${id} and patient_id = ${patientId} and status = 'linked' returning 1`;
    if (!done) throw new ClinicError(GONE);
    await wasSeen(tx, actor, { orgId, patientId, action: "unforeign" });
  });
  return { id };
}
