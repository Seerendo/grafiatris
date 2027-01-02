import { type Patient } from "@/domain/clinic";
import { DAY_MS } from "@/domain/clinic-agenda";
import {
  ARRIVAL_LATE_MS,
  byUrgency,
  FIRST_SCALE,
  leavingFaults,
  needsWhy,
  scaleRight,
  triageRight,
  UNSEEN,
  type Arrival,
  type EmergencyStatus,
  type Leaving,
  type Level,
  type Scale,
  type Triage,
  type TriageData,
} from "@/domain/clinic-emergency";
import type { ChosenCondition, Condition } from "@/domain/clinic-triage-list";
import { PERMISSION, type PermissionKey } from "@/domain/permissions";
import type { Sql } from "@/lib/db";
import { logActivity } from "@/server/audit";
import { ClinicError, centresOf, requireCentre, wasSeen, wereSeen } from "./door";
import type { ClinicActor, ClinicContext } from "./door";
import { patientFor, shortPatient, type PatientRow } from "./patients";
import { requireReason, withReason } from "./reasons";
import { newKey, openKey, seal, sealKey, unseal, type PatientKey } from "./seal";

/**
 * Emergencia: who came, how urgent they are and how they left (docs/EMERGENCY.md). Nobody is asked
 * who they are before: whoever is not known has a number, and is named when it can be.
 */
const PART = "emergency";
const PAGE = 50;
/** More than an emergency service can have at once. */
const MOST = 500;
const GONE = "Ese ingreso a emergencia no está.";
const CHANGED = "Otra persona cambió este ingreso. Míralo de nuevo.";
const NOT_NOW = "Eso no se puede hacer ahora con este ingreso.";

type Row = Omit<PatientRow, "id" | "key" | "data" | "version"> & {
  id: string;
  orgId: string;
  centre: string;
  institution: string;
  ticket: unknown;
  sealKey: string;
  arrival: string;
  status: EmergencyStatus;
  arrivedAt: unknown;
  level: number | null;
  triages: unknown;
  triagedAt: unknown;
  careAt: unknown;
  careBy: string | null;
  careName: string | null;
  observedAt: unknown;
  area: string | null;
  admittedBy: string;
  leftAt: unknown;
  leaving: string | null;
  mistaken: boolean;
  written: unknown;
  patientId: string | null;
  key: string | null;
  data: string | null;
  version: unknown;
};
const LISTED = `select e.id, e.org_id as "orgId", o.name as centre, e.number as ticket,
    e.key as "sealKey", e.data as arrival, e.status, e.arrived_at as "arrivedAt", e.level,
    e.triages, e.triaged_at as "triagedAt", e.care_at as "careAt", e.care_by as "careBy",
    e.care_name as "careName", e.observed_at as "observedAt", e.area, e.actor_name as "admittedBy",
    e.left_at as "leftAt", e.leaving, e.mistaken,
    e.version as written, p.id as "patientId", p.org_id as org, p.key, p.data, p.number,
    p.version, p.created_at as created, p.updated_at as updated
  from clinic_emergency e join app_org o on o.id = e.org_id
    left join clinic_patient p on p.id = e.patient_id`;
const at = (value: unknown): number | null => (value === null ? null : Number(value));
const keyOf = (row: Pick<Row, "id" | "sealKey">): PatientKey => openKey(row.id, row.sealKey);

/** One time somebody came, as whoever is at the door sees it. */
export type Emergency = {
  id: string;
  orgId: string;
  centre: string;
  number: number;
  status: EmergencyStatus;
  arrivedAt: number;
  level: Level | null;
  triages: number;
  triagedAt: number | null;
  careAt: number | null;
  careName: string;
  /** Since when they are under observation, or were until they left. */
  observedAt: number | null;
  /** Where in the service they are. */
  area: string;
  /** Who wrote that they came. */
  admittedBy: string;
  leftAt: number | null;
  version: number;
  patient: Patient | null;
  /** Somebody left a while ago, and whoever looks has no reason to be with them. */
  closed: boolean;
  /** The reason is not said to whoever does not care for them. */
  arrival: Omit<Arrival, "reason"> & { reason: string | null };
  leaving: Leaving | null;
};
const emergencyOf = (row: Row, clinical: boolean): Emergency => {
  const key = keyOf(row);
  const arrival = JSON.parse(unseal(key, "arrival", row.arrival)) as Arrival;
  const leaving = row.leaving ? (JSON.parse(unseal(key, "leaving", row.leaving)) as Leaving) : null;
  return {
    id: row.id,
    orgId: row.orgId,
    centre: row.centre,
    number: Number(row.ticket),
    status: row.status,
    arrivedAt: Number(row.arrivedAt),
    level: row.level as Level | null,
    triages: Number(row.triages),
    triagedAt: at(row.triagedAt),
    careAt: at(row.careAt),
    careName: row.careName ?? "",
    observedAt: at(row.observedAt),
    area: row.area ?? "",
    admittedBy: row.admittedBy,
    leftAt: at(row.leftAt),
    version: Number(row.written),
    patient: row.patientId
      ? shortPatient({ ...row, id: row.patientId, key: row.key!, data: row.data! })
      : null,
    closed: false,
    arrival: clinical ? arrival : { ...arrival, reason: null },
    // Where they went is for the door; of what they died, or what was said, is not.
    leaving: leaving && (clinical ? leaving : { to: leaving.to, place: "", note: "", days: null }),
  };
};

/** What somebody may do in emergency, in that centre. */
export type May = { triage: boolean; care: boolean; clinical: boolean; nurse: boolean };
const mayIn = (actor: ClinicActor, orgId: string): May => {
  const has = (key: PermissionKey) => actor.keys.get(orgId)?.includes(key) === true;
  const care = has(PERMISSION.clinicPractise);
  const nurse = has(PERMISSION.clinicNurse);
  const triage = care || nurse;
  return { triage, care, clinical: triage, nurse };
};
/** Out of the service for a day: to a physician it is their history, which asks for a reason. */
const isOld = ({ leftAt }: Pick<Row, "leftAt">): boolean =>
  leftAt !== null && Number(leftAt) < Date.now() - DAY_MS;
const DENIED = "Tu rol no permite hacer esto.";

export async function scaleOf(sql: Sql, orgId: string): Promise<Scale> {
  const [row] = await sql<
    { minutes: string; areas: string | null } & Record<
      "triage" | "boxes" | "observation" | "version",
      unknown
    >
  >`
    select minutes, triage, boxes, observation, areas, version from clinic_triage_scale where org_id = ${orgId}`;
  return row
    ? {
        minutes: JSON.parse(row.minutes) as number[],
        triage: Number(row.triage),
        boxes: Number(row.boxes),
        observation: Number(row.observation),
        areas: row.areas ? (JSON.parse(row.areas) as string[]) : FIRST_SCALE.areas,
        version: Number(row.version),
      }
    : FIRST_SCALE;
}

/** Who is in emergency, the most urgent first; or who left, the last ones first. */
export async function readEmergencies(
  context: ClinicContext,
  { orgId, left = false, page = 0 }: { orgId: string; left?: boolean; page?: number },
): Promise<{ emergencies: Emergency[]; scale: Scale; may: May; more: boolean }> {
  const { sql, actor } = context;
  await requireCentre(context, orgId, PART);
  const may = mayIn(actor, orgId);
  const rows = left
    ? await sql.query<Row>(
        `${LISTED} where e.org_id = $1 and e.left_at is not null and not e.mistaken
         order by e.left_at desc, e.id limit $2::int offset $3::int`,
        [orgId, PAGE + 1, page * PAGE],
      )
    : await sql.query<Row>(
        `${LISTED} where e.org_id = $1 and e.left_at is null
         order by e.arrived_at, e.id limit $2::int`,
        [orgId, MOST],
      );
  const shown = left ? rows.slice(0, PAGE) : rows;
  const old = shown.filter((row) => row.patientId && isOld(row));
  const open =
    may.clinical && !may.nurse
      ? await withReason(
          sql,
          actor,
          old.map((row) => row.patientId!),
        )
      : null;
  const emergencies = shown.map((row): Emergency => {
    const closed = open !== null && old.includes(row) && !open.has(row.patientId!);
    return { ...emergencyOf(row, may.clinical && !closed), closed };
  });
  if (!left) emergencies.sort(byUrgency);
  const patientIds = emergencies.flatMap(({ patient }) => patient?.id ?? []);
  await wereSeen(sql, actor, {
    orgId,
    action: "list",
    patientIds,
    ...(page ? {} : { every: 15 }),
  });
  return {
    emergencies,
    scale: await scaleOf(sql, orgId),
    may,
    more: left && rows.length > PAGE,
  };
}

export const triagesOf = async (sql: Sql, key: PatientKey): Promise<Triage[]> =>
  (
    await sql<{
      id: string;
      turn: number;
      level: number;
      data: string;
      actor: string;
      at: unknown;
    }>`select id, turn, level, data, actor_name as actor, at from clinic_triage
      where emergency_id = ${key.id} order by turn desc`
  ).map((one) => ({
    id: one.id,
    turn: Number(one.turn),
    level: Number(one.level) as Level,
    at: Number(one.at),
    actor: one.actor,
    data: JSON.parse(unseal(key, `triage:${one.id}`, one.data)) as TriageData,
  }));

export type EmergencyRecord = Emergency & { triageList: Triage[] };
/** Each time a patient came, for their clinical record: the last ones, or with `null` all. */
export async function emergenciesOf(
  sql: Sql,
  patientId: string,
  most: number | null = 100,
): Promise<EmergencyRecord[]> {
  const rows = await sql.query<Row>(
    `${LISTED} where e.patient_id = $1 and not e.mistaken
     order by e.arrived_at desc, e.id limit $2::int`,
    [patientId, most],
  );
  const found: EmergencyRecord[] = [];
  for (const row of rows)
    found.push({ ...emergencyOf(row, true), triageList: await triagesOf(sql, keyOf(row)) });
  return found;
}

/** One of them, for whoever may already read the attention it has. */
export async function oneEmergencyOf(sql: Sql, id: string): Promise<EmergencyRecord | undefined> {
  const [row] = await sql.query<Row>(`${LISTED} where e.id = $1`, [id]);
  return row && { ...emergencyOf(row, true), triageList: await triagesOf(sql, keyOf(row)) };
}

export type EmergencyCare = {
  id: string;
  status: "draft" | "done";
  actor: string;
  mine: boolean;
  start: number;
};
export async function readEmergency(context: ClinicContext, { id }: { id: string }) {
  const { sql, actor } = context;
  const [row] = await sql.query<Row>(`${LISTED} where e.id = $1`, [id]);
  if (!row || !(await centresOf(context, PART)).some((one) => one.id === row.orgId))
    throw new ClinicError(GONE);
  const may = mayIn(actor, row.orgId);
  if (row.patientId && may.care && !may.nurse && isOld(row))
    await requireReason(context, { ...row, id: row.patientId, key: row.key!, data: row.data! });
  const emergency = emergencyOf(row, may.clinical);
  await wasSeen(sql, actor, {
    orgId: row.orgId,
    ...(row.patientId ? { patientId: row.patientId } : {}),
    action: "emergency",
    every: 15,
  });
  const events = await sql<{ seq: unknown; at: unknown; what: string; actor: string }>`
    select seq, at, what, actor_name as actor from clinic_emergency_event
    where emergency_id = ${id} order by seq desc`;
  const cares = may.care
    ? await sql<{
        id: string;
        status: "draft" | "done";
        actor: string;
        actorId: string;
        start: unknown;
      }>`select id, status, actor_name as actor, actor_id as "actorId", started_at as start
        from clinic_care where emergency_id = ${id} order by started_at, id`
    : [];
  return {
    emergency,
    triages: may.clinical ? await triagesOf(sql, keyOf(row)) : [],
    events: events.map((one) => ({ ...one, seq: Number(one.seq), at: Number(one.at) })),
    cares: cares.map(({ actorId, start, ...one }): EmergencyCare => ({
      ...one,
      mine: actorId === actor.id,
      start: Number(start),
    })),
    scale: await scaleOf(sql, row.orgId),
    may,
  };
}

async function happened(
  tx: Sql,
  { id: actorId, name }: ClinicActor,
  key: PatientKey,
  what: string,
  written?: unknown,
) {
  await tx`insert into clinic_emergency_event (emergency_id, what, data, actor_id, actor_name, at)
    values (${key.id}, ${what},
      ${written === undefined ? null : seal(key, `event:${what}`, JSON.stringify(written))},
      ${actorId}, ${name}, ${Date.now()}::bigint)`;
}

/** Of the institution of the centre, and with a record. Held until what is being done is done. */
async function requirePatient(
  context: ClinicContext,
  tx: Sql,
  orgId: string,
  patientId: string,
  except: string,
) {
  const inside = { ...context, sql: tx };
  const centre = await requireCentre(inside, orgId, PART);
  await tx`select 1 from clinic_patient where id = ${patientId} for update`;
  const { row } = await patientFor(inside, patientId);
  if (row.org !== centre.institution) throw new ClinicError("Ese paciente es de otra institución.");
  if (row.number === null)
    throw new ClinicError("Esa persona todavía no es paciente: regístrala primero.");
  const [there] = await tx`
    select 1 from clinic_emergency where patient_id = ${patientId} and org_id = ${orgId}
      and left_at is null and id <> ${except}`;
  if (there) throw new ClinicError("Ese paciente ya está en emergencia.");
}

export type ArriveInput = {
  /** Made by who sends it: the same one twice is one. */
  id: string;
  orgId: string;
  patientId?: string;
  /** Without it, now. */
  arrivedAt?: number;
  arrival: Arrival;
};
/** Somebody came. Nothing is needed but that. */
export async function arrive(
  context: ClinicContext,
  { id, orgId, patientId, arrivedAt, arrival }: ArriveInput,
) {
  const { sql, actor } = context;
  await requireCentre(context, orgId, PART);
  const now = Date.now();
  const came = arrivedAt ?? now;
  // The clock of who writes may be a little ahead.
  if (came > now + 5 * 60_000) throw new ClinicError("Esa hora todavía no llega.");
  if (came < now - ARRIVAL_LATE_MS)
    throw new ClinicError("Solo se registra a quien llegó en las últimas 24 horas.");
  return sql.transaction(async (tx) => {
    await tx`insert into clinic_triage_scale (org_id, minutes, triage, version)
      values (${orgId}, ${JSON.stringify(FIRST_SCALE.minutes)}, ${FIRST_SCALE.triage}, 1)
      on conflict do nothing`;
    // One after another in a centre: the numbers follow.
    const [book] = await tx<{ last: unknown }>`
      select last_number as last from clinic_triage_scale where org_id = ${orgId} for update`;
    const [had] = await tx<{ org: string; actor: string; number: unknown }>`
      select org_id as org, actor_id as actor, number from clinic_emergency where id = ${id}`;
    if (had) {
      if (had.org !== orgId || had.actor !== actor.id) throw new ClinicError(GONE);
      return { id, number: Number(had.number) };
    }
    if (patientId) await requirePatient(context, tx, orgId, patientId, id);
    const number = Number(book!.last) + 1;
    await tx`update clinic_triage_scale set last_number = ${number}::bigint
      where org_id = ${orgId}`;
    const key = newKey(id);
    await tx`insert into clinic_emergency (id, org_id, number, patient_id, linked_by, key, data,
        status, arrived_at, actor_id, actor_name, created_at)
      values (${id}, ${orgId}, ${number}::bigint, ${patientId ?? null},
        ${patientId ? actor.id : null}, ${sealKey(key)},
        ${seal(key, "arrival", JSON.stringify(arrival))}, 'waiting', ${came}::bigint,
        ${actor.id}, ${actor.name}, ${now}::bigint)`;
    await happened(tx, actor, key, "arrived", { arrival, patientId, arrivedAt: came });
    await wasSeen(tx, actor, {
      orgId,
      ...(patientId ? { patientId } : {}),
      action: "arrive",
    });
    return { id, number };
  });
}

type Held = {
  orgId: string;
  sealKey: string;
  patientId: string | null;
  status: EmergencyStatus;
  careAt: unknown;
  observedAt: unknown;
  leftAt: unknown;
  triages: unknown;
  data: string;
  leaving: string | null;
  version: unknown;
};
/** Does something to one that is as it was seen, and nobody else meanwhile. */
async function onOne<T>(
  context: ClinicContext,
  { id, version }: { id: string; version: number },
  run: (one: { tx: Sql; row: Held; key: PatientKey; may: May }) => Promise<T>,
): Promise<T> {
  return context.sql.transaction(async (tx) => {
    const [row] = await tx<Held>`
      select org_id as "orgId", key as "sealKey", patient_id as "patientId", status,
        care_at as "careAt", observed_at as "observedAt", left_at as "leftAt", triages, data, leaving, version
      from clinic_emergency where id = ${id} for update`;
    const centres = row ? await centresOf({ ...context, sql: tx }, PART) : [];
    if (!row || !centres.some((one) => one.id === row.orgId)) throw new ClinicError(GONE);
    if (Number(row.version) !== version) throw new ClinicError(CHANGED);
    return run({ tx, row, key: openKey(id, row.sealKey), may: mayIn(context.actor, row.orgId) });
  });
}
const noted = (tx: Sql, actor: ClinicActor, row: Held, action: string) =>
  wasSeen(tx, actor, {
    orgId: row.orgId,
    ...(row.patientId ? { patientId: row.patientId } : {}),
    action,
  });

/** What was said when they came, corrected. What they came for is of who cares for them. */
export async function changeArrival(
  context: ClinicContext,
  input: { id: string; version: number; arrival: Omit<Arrival, "reason"> },
) {
  return onOne(context, input, async ({ tx, row, key }) => {
    if (row.leftAt !== null) throw new ClinicError(NOT_NOW);
    const had = JSON.parse(unseal(key, "arrival", row.data)) as Arrival;
    const arrival: Arrival = { ...input.arrival, reason: had.reason };
    await tx`update clinic_emergency set data = ${seal(key, "arrival", JSON.stringify(arrival))},
      version = version + 1 where id = ${input.id}`;
    await happened(tx, context.actor, key, "changed", arrival);
    await noted(tx, context.actor, row, "edit");
    return { id: input.id };
  });
}

/** Says who they are, once it is known. */
export async function identify(
  context: ClinicContext,
  input: { id: string; version: number; patientId: string },
) {
  return onOne(context, input, async ({ tx, row, key }) => {
    const { id, patientId } = input;
    if (row.patientId === patientId) return { id };
    const [care] = await tx`select 1 from clinic_care where emergency_id = ${id} limit 1`;
    if (care)
      throw new ClinicError("Ya tiene una atención médica escrita: no se puede cambiar quién es.");
    await requirePatient(context, tx, row.orgId, patientId, id);
    await tx`update clinic_emergency set patient_id = ${patientId},
      linked_by = ${context.actor.id}, version = version + 1 where id = ${id}`;
    await happened(tx, context.actor, key, "identified", { patientId, before: row.patientId });
    await noted(tx, context.actor, { ...row, patientId }, "arrive");
    return { id };
  });
}

export type TriageInput = {
  id: string;
  version: number;
  /** Made by who sends it. */
  triageId: string;
  level: Level;
  /** The list that was seen, and which one of it. */
  condition?: { list: string; index: number };
  /** Where they go, if it is said. */
  area?: string;
  data: Omit<TriageData, "condition">;
};
/** From the list of the centre, as it is now: what is kept is what it says. */
async function conditionOf(
  tx: Sql,
  orgId: string,
  { list, index }: { list: string; index: number },
): Promise<ChosenCondition> {
  const [row] = await tx<{ source: string; conditions: string }>`
    select source, conditions from clinic_triage_list
    where id = ${list} and org_id = ${orgId} and ended_at is null`;
  const one = row && (JSON.parse(row.conditions) as Condition[])[index];
  if (!row || !one)
    throw new ClinicError("La lista de condiciones cambió. Abre el triaje de nuevo.");
  return { list, source: row.source, ...one };
}
async function requireArea(tx: Sql, orgId: string, area: string) {
  if (area && !(await scaleOf(tx, orgId)).areas.includes(area))
    throw new ClinicError("Esa área ya no está en este centro.");
}
/** How urgent they are, said by a person. Another one does not take away the first. */
export async function saveTriage(context: ClinicContext, input: TriageInput) {
  const now = Date.now();
  const { id, triageId, level, area } = input;
  const { take } = input.data;
  if (!triageRight(take, level) || take.at > now + 5 * 60_000)
    throw new ClinicError("Revisa los signos vitales.");
  // Sent again because its answer was lost.
  const [made] = await context.sql<{ id: string }>`
    select emergency_id as id from clinic_triage
    where id = ${triageId} and actor_id = ${context.actor.id}`;
  if (made?.id === id) return { id };
  return onOne(context, input, async ({ tx, row, key, may }) => {
    if (!may.triage) throw new ClinicError(DENIED);
    if (row.leftAt !== null) throw new ClinicError(NOT_NOW);
    const condition = input.condition && (await conditionOf(tx, row.orgId, input.condition));
    if (!input.data.why && needsWhy(level, condition))
      throw new ClinicError("Escribe por qué este nivel.");
    if (area !== undefined) await requireArea(tx, row.orgId, area);
    const data: TriageData = { ...input.data, ...(condition ? { condition } : {}) };
    const turn = Number(row.triages) + 1;
    await tx`insert into clinic_triage (id, emergency_id, turn, level, data, actor_id, actor_name, at)
      values (${triageId}, ${id}, ${turn}, ${level},
        ${seal(key, `triage:${triageId}`, JSON.stringify(data))}, ${context.actor.id},
        ${context.actor.name}, ${now}::bigint)`;
    await tx`update clinic_emergency set level = ${level}, triages = ${turn},
      triaged_at = ${now}::bigint, first_triage_at = coalesce(first_triage_at, ${now}::bigint),
      area = coalesce(${area ?? null}, area),
      version = version + 1 where id = ${id}`;
    await happened(tx, context.actor, key, "triaged");
    await noted(tx, context.actor, row, "triage");
    return { id };
  });
}

/** Where in the service they are now. */
export async function placeEmergency(
  context: ClinicContext,
  input: { id: string; version: number; area: string },
) {
  return onOne(context, input, async ({ tx, row, key, may }) => {
    const { id, area } = input;
    if (!may.triage) throw new ClinicError(DENIED);
    if (row.leftAt !== null) throw new ClinicError(NOT_NOW);
    await requireArea(tx, row.orgId, area);
    await tx`update clinic_emergency set area = ${area}, version = version + 1 where id = ${id}`;
    await happened(tx, context.actor, key, "placed", { area });
    await noted(tx, context.actor, row, "move");
    return { id };
  });
}

/** Somebody begins with them, they go back to wait, or stay under observation or no longer. */
export async function moveEmergency(
  context: ClinicContext,
  input: { id: string; version: number; to: "care" | "waiting" | "observed" | "unobserved" },
) {
  return onOne(context, input, async ({ tx, row, key, may }) => {
    const { id, to } = input;
    const { actor } = context;
    if (!may.care) throw new ClinicError(DENIED);
    if (row.status === "left" || row.status === to) throw new ClinicError(NOT_NOW);
    if (to === "observed" || to === "unobserved") {
      const begins = to === "observed";
      if (row.status !== "care" || (row.observedAt === null) !== begins)
        throw new ClinicError(NOT_NOW);
      await tx`update clinic_emergency set observed_at = ${begins ? Date.now() : null}::bigint,
        version = version + 1 where id = ${id}`;
      await happened(tx, actor, key, to);
      await noted(tx, actor, row, "move");
      return { id };
    }
    if (to === "care")
      await tx`update clinic_emergency set status = 'care', care_at = ${Date.now()}::bigint,
        care_by = ${actor.id}, care_name = ${actor.name}, version = version + 1 where id = ${id}`;
    else {
      const [care] = await tx`select 1 from clinic_care where emergency_id = ${id} limit 1`;
      if (care)
        throw new ClinicError("Ya tiene una atención médica escrita: no vuelve a la espera.");
      await tx`update clinic_emergency set status = 'waiting', care_at = null, care_by = null,
        care_name = null, observed_at = null, version = version + 1 where id = ${id}`;
    }
    await happened(tx, actor, key, to === "care" ? "attended" : "released");
    await noted(tx, actor, row, "move");
    return { id };
  });
}

/** They leave: where to, and how they are. */
export async function leaveEmergency(
  context: ClinicContext,
  input: { id: string; version: number; leaving: Leaving },
) {
  const { id, leaving } = input;
  if (Object.values(leavingFaults(leaving)).some(Boolean))
    throw new ClinicError("Faltan datos obligatorios.");
  return onOne(context, input, async ({ tx, row, key, may }) => {
    if (row.status === "left") throw new ClinicError(NOT_NOW);
    const unseen = UNSEEN.includes(leaving.to);
    if (!unseen && !may.care) throw new ClinicError(DENIED);
    if (unseen && row.status !== "waiting")
      throw new ClinicError("Ya lo están atendiendo: elige a dónde va.");
    // Whoever came without life is not attended first.
    if (!unseen && leaving.to !== "died" && row.status !== "care")
      throw new ClinicError("Primero marca que lo atiendes.");
    const text = JSON.stringify(leaving);
    await tx`update clinic_emergency set status = 'left', left_at = ${Date.now()}::bigint,
      leaving = ${seal(key, "leaving", text)}, mistaken = ${leaving.to === "mistake"},
      version = version + 1 where id = ${id}`;
    await happened(tx, context.actor, key, "left", leaving);
    await noted(tx, context.actor, row, "move");
    return { id };
  });
}

/** Takes back a leaving of these hours that was not so. */
export async function reopenEmergency(
  context: ClinicContext,
  input: { id: string; version: number },
) {
  return onOne(context, input, async ({ tx, row, key, may }) => {
    const { id } = input;
    if (row.status !== "left") throw new ClinicError(NOT_NOW);
    const had = JSON.parse(unseal(key, "leaving", row.leaving!)) as Leaving;
    if (!UNSEEN.includes(had.to) && !may.care) throw new ClinicError(DENIED);
    if (Number(row.leftAt) < Date.now() - ARRIVAL_LATE_MS)
      throw new ClinicError("Ese egreso ya tiene más de un día: registra otra llegada.");
    if (row.patientId) await requirePatient(context, tx, row.orgId, row.patientId, id);
    await tx`update clinic_emergency set left_at = null, leaving = null, mistaken = false,
      status = ${row.careAt === null ? "waiting" : "care"}, version = version + 1
      where id = ${id}`;
    await happened(tx, context.actor, key, "reopened", had);
    await noted(tx, context.actor, row, "move");
    return { id };
  });
}

/** What a physician writes may be of somebody who came this way, if they are being seen. */
export async function requireEmergency(
  tx: Sql,
  { id, orgId, patientId }: { id: string; orgId: string; patientId: string },
): Promise<void> {
  const [row] = await tx<{ status: EmergencyStatus; leftAt: unknown }>`
    select status, left_at as "leftAt" from clinic_emergency
    where id = ${id} and org_id = ${orgId} and patient_id = ${patientId} for update`;
  if (!row) throw new ClinicError(GONE);
  if (row.status === "waiting") throw new ClinicError("Primero marca que lo atiendes.");
  if (row.leftAt !== null && Number(row.leftAt) < Date.now() - DAY_MS)
    throw new ClinicError(NOT_NOW);
}

export const SCALES = [PERMISSION.clinicTriage];
/** The times of a centre: of who directs it, who sees no patient with this. */
export async function readScale(context: ClinicContext, { orgId }: { orgId: string }) {
  await requireCentre(context, orgId, PART, SCALES);
  return { scale: await scaleOf(context.sql, orgId) };
}
export async function saveScale(
  context: ClinicContext,
  { orgId, scale }: { orgId: string; scale: Scale },
) {
  await requireCentre(context, orgId, PART, SCALES);
  if (!scaleRight(scale)) throw new ClinicError("Revisa los minutos y las áreas.");
  const minutes = JSON.stringify(scale.minutes);
  const areas = JSON.stringify(scale.areas);
  const [saved] = await context.sql`
    insert into clinic_triage_scale as s (org_id, minutes, triage, boxes, observation, areas, version)
    values (${orgId}, ${minutes}, ${scale.triage}, ${scale.boxes}, ${scale.observation}, ${areas}, 1)
    on conflict (org_id) do update set minutes = ${minutes}, triage = ${scale.triage},
      boxes = ${scale.boxes}, observation = ${scale.observation}, areas = ${areas},
      version = s.version + 1 where s.version = ${scale.version} returning 1`;
  if (!saved) throw new ClinicError("Otra persona cambió estos tiempos. Ábrelos de nuevo.");
  await logActivity(context.sql, {
    orgId,
    actorId: context.actor.id,
    actorName: context.actor.name,
    area: "Emergencia",
    message: `Cambió los tiempos del triaje: ${[scale.triage, ...scale.minutes].join(", ")} min; atención ${scale.boxes} min, observación ${scale.observation} min; áreas: ${scale.areas.join(", ")}`,
  });
  return {};
}
