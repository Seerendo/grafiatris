import { createHash } from "node:crypto";
import { SEX_NAMES } from "@/domain/clinic";
import { DAY_MS, momentIn, partsIn, validZone } from "@/domain/clinic-agenda";
import { CERTAINTY_NAMES, COURSE_NAMES, TURN_NAMES, type CareData } from "@/domain/clinic-care";
import { ZONES } from "@/domain/clinic-fields";
import { PERMISSION } from "@/domain/permissions";
import {
  LASTS_DAYS,
  MOST_MONTHS,
  monthOf,
  monthsBetween,
  type Fact,
  type Study,
  type StudyReport,
  type StudyReview,
  type StudyState,
  type Trait,
} from "@/domain/studies";
import type { Sql } from "@/lib/db";
import { logActivity } from "@/server/audit";
import { decrypt, encrypt } from "@/server/crypto";
import { withoutIdentity, type Attended, type Words } from "./anonymous";
import { ClinicError, requireCentre, requireKey, type ClinicContext } from "./door";
import { placeName } from "./ecuador-places";
import { patientOf, type PatientRow } from "./patients";
import { openKey, unseal } from "./seal";

/**
 * Data for studies (docs/STUDIES.md). Whoever asks for it has no key to see a patient: the server
 * reads the attentions, leaves out who they are and measures what is left. Who takes care of the
 * data of the centre says whether that file, and no other, goes out.
 */
const PAGE = 50;
const BATCH = 500;
const MOST_ROWS = 50_000;
const KEYS = [PERMISSION.clinicStudy, PERMISSION.clinicSupervise] as const;

const PROVINCE_NAMES = Object.fromEntries(
  Array.from({ length: 99 }, (_, at) => String(at + 1).padStart(2, "0")).flatMap((code) => {
    const name = placeName(code);
    return name ? [[code, name]] : [];
  }),
);
const WORDS: Words = {
  heads: {
    age: "edad",
    period: "periodo",
    sex: "sexo",
    province: "provincia",
    zone: "zona",
    diagnosis: "diagnostico_cie10",
    certainty: "certeza",
    course: "curso",
    turn: "consulta",
  },
  said: {
    sex: SEX_NAMES,
    province: PROVINCE_NAMES,
    zone: Object.fromEntries(ZONES),
    certainty: CERTAINTY_NAMES,
    course: COURSE_NAMES,
    turn: TURN_NAMES,
  },
};

const digestOf = (file: string) => createHash("sha256").update(file).digest("hex");

/** The attentions of a centre that ended in that time, with nothing but what a study may have. */
async function attendedIn(
  sql: Sql,
  orgId: string,
  { from, to, zone }: { from: number; to: number; zone: string },
): Promise<Attended[]> {
  const found: Attended[] = [];
  let last = "";
  for (;;) {
    const rows = await sql<
      Omit<PatientRow, "id"> & { careId: string; patientId: string; start: unknown; care: string }
    >`
      select c.id as "careId", c.patient_id as "patientId", c.started_at as start, c.data as care,
        p.org_id as org, p.key, p.data, p.number, p.version, p.created_at as created,
        p.updated_at as updated
      from clinic_care c join clinic_patient p on p.id = c.patient_id
      where c.org_id = ${orgId} and c.status = 'done' and c.id > ${last}
        and c.started_at >= ${from}::bigint and c.started_at < ${to}::bigint
      order by c.id limit ${BATCH}`;
    for (const row of rows) {
      const { born, sex, more } = patientOf({ ...row, id: row.patientId });
      const care = JSON.parse(
        unseal(openKey(row.patientId, row.key), `care:${row.careId}`, row.care),
      ) as CareData;
      const main = care.diagnoses.find((one) => one.rank === "main");
      const province = /^province-(\d{2})$/.exec(more.homeProvince ?? "")?.[1] ?? "";
      found.push({
        patient: row.patientId,
        day: partsIn(Number(row.start), zone).day,
        born: born ?? "",
        sex,
        province: province in PROVINCE_NAMES ? province : "",
        zone: ZONES.some(([one]) => one === more.zone) ? more.zone! : "",
        diagnosis: main?.code ?? "",
        certainty: main?.certainty ?? "",
        course: main?.course ?? "",
        turn: care.reason.turn,
      });
    }
    if (found.length > MOST_ROWS)
      throw new ClinicError("Son demasiadas atenciones para un solo archivo: elige menos meses.");
    if (rows.length < BATCH) return found;
    last = rows.at(-1)!.careId;
  }
}

export type StudyInput = {
  /** Made by who sends it: the same one twice is one. */
  id: string;
  orgId: string;
  title: string;
  purpose: string;
  from: string;
  to: string;
  zone: string;
  traits: Trait[];
  facts: Fact[];
};

/** One at a time in the whole installation: it opens thousands of records. */
let making = false;

export async function askStudy(context: ClinicContext, input: StudyInput) {
  requireKey(context, PERMISSION.clinicStudy);
  const { sql, actor } = context;
  const { id, orgId, title, purpose, from, to, zone, traits, facts } = input;
  await requireCentre(context, orgId, "clinic", [PERMISSION.clinicStudy]);
  if (!validZone(zone)) throw new ClinicError("No se pudo completar.");
  if (from > to) throw new ClinicError("El último mes es anterior al primero.");
  if (monthsBetween(from, to) > MOST_MONTHS) throw new ClinicError("Elige como mucho cinco años.");
  const now = Date.now();
  if (to >= monthOf(partsIn(now, zone).day))
    throw new ClinicError("Elige meses que ya hayan terminado.");
  const [there] = await sql`select 1 from clinic_study where id = ${id}`;
  if (there) return { id };
  if (making) throw new ClinicError("Se está preparando otro estudio. Inténtalo en un momento.");
  making = true;
  try {
    const after = new Date(Date.parse(`${to}-01T00:00:00Z`));
    after.setUTCMonth(after.getUTCMonth() + 1);
    const attended = await attendedIn(sql, orgId, {
      from: momentIn(`${from}-01`, 0, zone),
      to: momentIn(after.toISOString().slice(0, 10), 0, zone),
      zone,
    });
    const made = await withoutIdentity(attended, { traits, facts }, WORDS);
    if (!made)
      throw new ClinicError(
        "Hay muy pocos pacientes, o se parecen demasiado, para que nadie sea reconocible. Elige más meses o menos datos.",
      );
    await sql.transaction(async (tx) => {
      const [saved] = await tx`
        insert into clinic_study (id, org_id, title, purpose, from_month, to_month, report, file,
          digest, actor_id, actor_name, at, until)
        values (${id}, ${orgId}, ${title}, ${purpose}, ${from}, ${to},
          ${JSON.stringify(made.report)}, ${encrypt(made.file)}, ${digestOf(made.file)},
          ${actor.id}, ${actor.name}, ${now}::bigint, ${now + LASTS_DAYS * DAY_MS}::bigint)
        on conflict (id) do nothing returning 1`;
      if (saved) await told(tx, context, orgId, `Pidió datos sin identidad para «${title}»`);
    });
  } finally {
    making = false;
  }
  return { id };
}

const told = (sql: Sql, { actor }: ClinicContext, orgId: string, message: string) =>
  logActivity(sql, { orgId, actorId: actor.id, actorName: actor.name, area: "Estudios", message });

/** What nobody reviewed or took in its time is not kept. */
const forget = (sql: Sql) =>
  sql`update clinic_study set file = '' where file <> '' and until <= ${Date.now()}::bigint`;

/** The studies of a centre, the last ones first: all for who reviews them, and for others theirs. */
export async function readStudies(
  context: ClinicContext,
  { orgId, before }: { orgId: string; before?: number },
): Promise<{ studies: Study[]; more: boolean }> {
  await requireCentre(context, orgId, "clinic", KEYS);
  const { sql, actor } = context;
  await forget(sql);
  const all = actor.keys.get(orgId)!.includes(PERMISSION.clinicSupervise);
  const rows = await sql<{
    seq: unknown;
    id: string;
    title: string;
    purpose: string;
    from: string;
    to: string;
    report: string;
    actorId: string;
    actor: string;
    at: unknown;
    until: unknown;
    review: StudyReview | null;
    note: string;
    reviewer: string | null;
    overlaps: number;
  }>`
    select s.seq, s.id, s.title, s.purpose, s.from_month as "from", s.to_month as "to", s.report,
      s.actor_id as "actorId", s.actor_name as actor, s.at, s.until, s.review, s.note,
      s.reviewer_name as reviewer,
      (select count(*)::int from clinic_study o where o.org_id = s.org_id and o.id <> s.id
        and o.review = 'approved' and o.from_month <= s.to_month and o.to_month >= s.from_month
      ) as overlaps
    from clinic_study s
    where s.org_id = ${orgId} and (${all} or s.actor_id = ${actor.id})
      and (${before ?? null}::bigint is null or s.seq < ${before ?? null}::bigint)
    order by s.seq desc limit ${PAGE + 1}`;
  const now = Date.now();
  return {
    studies: rows.slice(0, PAGE).map(({ actorId, review, reviewer, ...row }) => ({
      ...row,
      seq: Number(row.seq),
      at: Number(row.at),
      until: Number(row.until),
      report: JSON.parse(row.report) as StudyReport,
      mine: actorId === actor.id,
      reviewer: reviewer ?? "",
      state: stateOf(review, Number(row.until), now),
    })),
    more: rows.length > PAGE,
  };
}
const stateOf = (review: StudyReview | null, until: number, now: number): StudyState =>
  review === "refused" ? "refused" : until <= now ? "over" : (review ?? "waiting");

type Row = {
  org: string;
  title: string;
  file: string;
  digest: string;
  actor: string;
  until: unknown;
  review: StudyReview | null;
};
async function studyIn(context: ClinicContext, id: string, key: (typeof KEYS)[number]) {
  requireKey(context, key);
  const [row] = await context.sql<Row>`
    select org_id as org, title, file, digest, actor_id as actor, until, review
    from clinic_study where id = ${id}`;
  if (!row) throw new ClinicError("Ese estudio no está.");
  await requireCentre(context, row.org, "clinic", [key]);
  return { ...row, state: stateOf(row.review, Number(row.until), Date.now()) };
}

/** Said once, and by somebody else. What is refused is not kept. */
export async function reviewStudy(
  context: ClinicContext,
  { id, review, note }: { id: string; review: StudyReview; note: string },
) {
  const row = await studyIn(context, id, PERMISSION.clinicSupervise);
  const { sql, actor } = context;
  if (row.actor === actor.id) throw new ClinicError("Lo que pediste tú lo revisa otra persona.");
  if (row.state === "over") throw new ClinicError("Ese estudio caducó: hay que pedirlo de nuevo.");
  if (review === "refused" && !note) throw new ClinicError("Escribe por qué lo rechazas.");
  const now = Date.now();
  await sql.transaction(async (tx) => {
    const [done] = await tx`
      update clinic_study set review = ${review}, note = ${note}, reviewer_id = ${actor.id},
        reviewer_name = ${actor.name}, reviewed_at = ${now}::bigint,
        until = ${now + LASTS_DAYS * DAY_MS}::bigint,
        file = case when ${review === "refused"} then '' else file end
      where id = ${id} and review is null returning 1`;
    if (!done) throw new ClinicError("Otra persona ya lo revisó.");
    const did = review === "approved" ? "Aprobó" : "Rechazó";
    await told(tx, context, row.org, `${did} los datos sin identidad para «${row.title}»`);
  });
  return { id };
}

/** Each time it is taken is written, before it is given. */
export async function takeStudy(context: ClinicContext, { id }: { id: string }) {
  const row = await studyIn(context, id, PERMISSION.clinicStudy);
  if (row.actor !== context.actor.id) throw new ClinicError("Ese estudio no está.");
  if (row.state !== "approved" || !row.file)
    throw new ClinicError("Ese archivo no está aprobado, o ya caducó.");
  const file = decrypt(row.file);
  if (digestOf(file) !== row.digest) throw new Error("study: not the file that was approved");
  await told(context.sql, context, row.org, `Descargó los datos sin identidad para «${row.title}»`);
  return { file };
}
