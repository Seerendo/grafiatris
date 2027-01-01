import { randomUUID } from "node:crypto";
import { allergiesOf, type Background, type BackgroundItem } from "@/domain/clinic-care";
import type { Patient } from "@/domain/clinic";
import {
  differencesOf,
  pairsIn,
  whysOf,
  type Pair,
  type PairSide,
  type PairStatus,
} from "@/domain/pairs";
import { PERMISSION } from "@/domain/permissions";
import type { Sql } from "@/lib/db";
import { keepBackground, readBackground } from "./background";
import {
  ClinicError,
  requireCentre,
  requireKey,
  wasSeen,
  wereSeen,
  type ClinicContext,
} from "./door";
import { lines, paperTerm, patientOf, shortPatient, type PatientRow } from "./patients";
import { digester, openKey, seal, unseal, type PatientKey } from "./seal";

/**
 * Patients that are there twice (docs/INTEROPERABILITY.md). The program says which ones look alike
 * and nothing else: somebody of Admisión asks for them to be joined, and somebody else says yes.
 * The record that is left stays as it was, closed, and what was done with them goes to the other,
 * sealed again with its key. It can be taken back.
 */
const KEYS = [PERMISSION.clinicRegister, PERMISSION.clinicSupervise] as const;
const BATCH = 500;
const MOST = 100;
const GONE = "Ese paciente no está.";
const DECIDED = "Otra persona ya decidió sobre estas dos historias.";

const PERSON = `p.id, p.org_id as org, p.number, p.version, p.key, p.data,
  p.created_at as created, p.updated_at as updated`;

/** One at a time in the whole installation: it opens everybody of an institution. */
let looking = false;

/** Those that look alike and nobody has decided on. */
export async function findPairs(
  context: ClinicContext,
  { orgId }: { orgId: string },
): Promise<{ pairs: Pair[] }> {
  const { institution } = await requireCentre(context, orgId, "clinic", KEYS);
  const { sql, actor } = context;
  if (looking) throw new ClinicError("Ya se están buscando duplicados. Inténtalo en un momento.");
  looking = true;
  try {
    const people: Patient[] = [];
    for (let last = ""; ;) {
      const rows = await sql.query<PatientRow>(
        `select ${PERSON} from clinic_patient p
         where p.org_id = $1 and p.joined_to is null and p.id > $2 order by p.id limit $3::int`,
        [institution, last, BATCH],
      );
      people.push(...rows.map(shortPatient));
      if (rows.length < BATCH) break;
      last = rows.at(-1)!.id;
    }
    const decided = new Set(
      (
        await sql<{ keep: string; join: string }>`
          select keep_id as keep, join_id as join from clinic_pair
          where org_id = ${institution} and status <> 'parted'`
      ).map((one) => [one.keep, one.join].sort().join(" ")),
    );
    const found = (
      await pairsIn(people, () => new Promise((done) => setImmediate(done)), MOST + decided.size)
    )
      .filter(({ one, other }) => !decided.has([one.id, other.id].sort().join(" ")))
      .slice(0, MOST);
    const ids = [...new Set(found.flatMap(({ one, other }) => [one.id, other.id]))];
    await wereSeen(sql, actor, { orgId, action: "list", patientIds: ids });
    const sides = await sidesOf(sql, ids);
    return {
      pairs: found.map(({ one, other, whys }) => {
        const [keep, join] = [sides.get(one.id)!, sides.get(other.id)!].sort(first);
        return {
          id: null,
          status: null,
          keep: keep!,
          join: join!,
          whys,
          differences: differencesOf(one, other),
          actor: "",
          mine: false,
          at: 0,
          reviewer: "",
        };
      }),
    };
  } finally {
    looking = false;
  }
}
/** The one with a number stays, and of two with one, who came first. */
const first = (one: PairSide, other: PairSide) =>
  (one.patient.number ?? Infinity) - (other.patient.number ?? Infinity) || 0;

async function sidesOf(sql: Sql, ids: readonly string[]): Promise<Map<string, PairSide>> {
  if (!ids.length) return new Map();
  const rows = await sql.query<PatientRow & { attentions: number; appointments: number }>(
    `select ${PERSON},
       (select count(*)::int from clinic_care where patient_id = p.id)
         + (select count(*)::int from clinic_nursing where patient_id = p.id) as attentions,
       (select count(*)::int from clinic_appointment where patient_id = p.id) as appointments
     from clinic_patient p where p.id = any(string_to_array($1, E'\\n'))`,
    [lines(ids)],
  );
  return new Map(
    rows.map((row) => [
      row.id,
      {
        // To compare them, also how to reach them.
        patient: { ...patientOf(row), contacts: [] },
        attentions: Number(row.attentions),
        appointments: Number(row.appointments),
      },
    ]),
  );
}

type Row = {
  id: string;
  org: string;
  keep: string;
  join: string;
  status: PairStatus;
  moved: string;
  actorId: string;
  actor: string;
  at: unknown;
  reviewer: string | null;
};
const PAIRS = `select id, org_id as org, keep_id as keep, join_id as join, status, moved,
  actor_id as "actorId", actor_name as actor, at, reviewer_name as reviewer from clinic_pair`;

/** What was decided, or waits for it, the last ones first. */
export async function readPairs(
  context: ClinicContext,
  { orgId, status }: { orgId: string; status: PairStatus },
): Promise<{ pairs: Pair[] }> {
  const { institution } = await requireCentre(context, orgId, "clinic", KEYS);
  const { sql, actor } = context;
  const rows = await sql.query<Row>(
    `${PAIRS} where org_id = $1 and status = $2 order by seq desc limit ${MOST}`,
    [institution, status],
  );
  const ids = [...new Set(rows.flatMap(({ keep, join }) => [keep, join]))];
  await wereSeen(sql, actor, { orgId, action: "list", patientIds: ids, every: 15 });
  const sides = await sidesOf(sql, ids);
  return {
    pairs: rows.map((row) => {
      const [keep, join] = [sides.get(row.keep)!, sides.get(row.join)!];
      return {
        id: row.id,
        status: row.status,
        keep,
        join,
        whys: whysOf(keep.patient, join.patient),
        differences: differencesOf(keep.patient, join.patient),
        actor: row.actor,
        mine: row.actorId === actor.id,
        at: Number(row.at),
        reviewer: row.reviewer ?? "",
      };
    }),
  };
}

type Two = { orgId: string; keepId: string; joinId: string };
/** Both, of that institution, held so nobody writes in them meanwhile. */
async function hold(tx: Sql, institution: string, keepId: string, joinId: string) {
  const rows = await tx.query<PatientRow & { joined: string | null }>(
    `select ${PERSON}, p.joined_to as joined from clinic_patient p
     where p.id in ($1, $2) and p.org_id = $3 order by p.id for update`,
    [keepId, joinId, institution],
  );
  const keep = rows.find(({ id }) => id === keepId);
  const join = rows.find(({ id }) => id === joinId);
  if (!keep || !join || keepId === joinId) throw new ClinicError(GONE);
  return { keep, join };
}
async function requireJoinable(tx: Sql, institution: string, keepId: string, joinId: string) {
  const { keep, join } = await hold(tx, institution, keepId, joinId);
  if (keep.joined || join.joined) throw new ClinicError("Una de las dos ya se unió a otra.");
  const [has] = await tx`select 1 from clinic_patient where joined_to = ${joinId} limit 1`;
  if (has)
    throw new ClinicError("La que se cierra ya tiene otra unida: elige que se quede esa misma.");
  if (keep.number === null && join.number !== null)
    throw new ClinicError("Se queda la que ya tiene número de historia.");
  const [family] = await tx`
    with recursive above(start, id) as (
      select person_id, relative_id from clinic_kin where person_id in (${keepId}, ${joinId})
      union select a.start, k.relative_id from clinic_kin k join above a on a.id = k.person_id
        where k.kind <> 'spouse')
    select 1 from above where id in (${keepId}, ${joinId}) limit 1`;
  if (family) throw new ClinicError("Son de la misma familia: no pueden ser la misma persona.");
  return { keep, join };
}

/** Says that they are one: somebody else approves it. */
export async function askPair(context: ClinicContext, { orgId, keepId, joinId }: Two) {
  requireKey(context, PERMISSION.clinicRegister);
  const { institution } = await requireCentre(context, orgId, "clinic", [
    PERMISSION.clinicRegister,
  ]);
  return decide(context, { orgId, keepId, joinId }, institution, "asked");
}
/** Says that they are two, and they are not told of again. */
export async function differPair(context: ClinicContext, { orgId, keepId, joinId }: Two) {
  const { institution } = await requireCentre(context, orgId, "clinic", KEYS);
  return decide(context, { orgId, keepId, joinId }, institution, "different");
}
async function decide(
  { sql, actor }: ClinicContext,
  { orgId, keepId, joinId }: Two,
  institution: string,
  status: "asked" | "different",
) {
  const id = randomUUID();
  await sql.transaction(async (tx) => {
    if (status === "asked") await requireJoinable(tx, institution, keepId, joinId);
    else await hold(tx, institution, keepId, joinId);
    const [had] = await tx.query<Row>(
      `${PAIRS} where status <> 'parted' and least(keep_id, join_id) = least($1, $2)
         and greatest(keep_id, join_id) = greatest($1, $2) for update`,
      [keepId, joinId],
    );
    if (had && (had.status === "joined" || had.status === status)) throw new ClinicError(DECIDED);
    const now = Date.now();
    if (had)
      await tx`update clinic_pair set status = ${status}, keep_id = ${keepId}, join_id = ${joinId},
        actor_id = ${actor.id}, actor_name = ${actor.name}, at = ${now}::bigint,
        reviewer_id = null, reviewer_name = null, reviewed_at = null where id = ${had.id}`;
    else
      await tx`insert into clinic_pair
          (id, org_id, keep_id, join_id, status, actor_id, actor_name, at)
        values (${id}, ${institution}, ${keepId}, ${joinId}, ${status}, ${actor.id},
          ${actor.name}, ${now}::bigint)`;
    await bothSeen(tx, actor, orgId, [keepId, joinId], status === "asked" ? "pair" : "different");
  });
  return {};
}
async function bothSeen(
  tx: Sql,
  actor: ClinicContext["actor"],
  orgId: string,
  ids: readonly string[],
  action: string,
) {
  for (const patientId of ids) await wasSeen(tx, actor, { orgId, patientId, action });
}

/** What is sealed of a patient in each table, and as what. */
const SEALED = [
  ["care", "clinic_care", [["data", "care"]]],
  ["nursing", "clinic_nursing", [["data", "nursing"]]],
  [
    "appointments",
    "clinic_appointment",
    [
      ["reason", "appointment-reason"],
      ["notes", "appointment-notes"],
    ],
  ],
  ["foreign", "clinic_foreign", [["file", "foreign"]]],
  // With a key of its own.
  ["emergencies", "clinic_emergency", []],
] as const;
type Kind = (typeof SEALED)[number][0];
/** One that was joined before there was a kind of them has none of it. */
type Moved = Partial<Record<Kind, string[]>> & {
  /** What they had by then, by the ids of its lines. */
  items: string[];
  /** What the one that stays had answered before. */
  before: Pick<Background, "allergies" | "blood">;
  /** Whether those came from the other. */
  took: { allergies: boolean; blood: boolean };
};

/** Gives what is of one to the other, sealed with their key. Without ids, all there is. */
async function give(tx: Sql, from: PatientKey, to: PatientKey, only?: Moved) {
  const moved = {} as Record<Kind, string[]>;
  for (const [kind, table, columns] of SEALED) {
    const names = columns.map(([column]) => column);
    const rows = await tx.query<Record<string, string>>(
      `select ${["id", ...names].join(", ")} from ${table} where patient_id = $1
         ${only ? "and id = any(string_to_array($2, E'\\n'))" : ""} order by id for update`,
      only ? [from.id, lines(only[kind] ?? [])] : [from.id],
    );
    for (const row of rows)
      await tx.query(
        `update ${table} set ${["patient_id = $1", ...names.map((one, at) => `${one} = $${at + 3}`)].join(", ")}
         where id = $2`,
        [
          to.id,
          row.id,
          ...columns.map(([column, part]) => {
            const text = row[column]!;
            return text && seal(to, `${part}:${row.id}`, unseal(from, `${part}:${row.id}`, text));
          }),
        ],
      );
    moved[kind] = rows.map((row) => row.id!);
  }
  return moved;
}

async function pairIn(context: ClinicContext, tx: Sql, id: string) {
  const [row] = await tx.query<Row>(`${PAIRS} where id = $1 for update`, [id]);
  if (!row) throw new ClinicError("Esas historias no están.");
  return row;
}
/** Of the centres where they take care of the data, one of that institution. */
async function supervised(context: ClinicContext, orgId: string, institution: string) {
  requireKey(context, PERMISSION.clinicSupervise);
  const centre = await requireCentre(context, orgId, "clinic", [PERMISSION.clinicSupervise]);
  if (centre.institution !== institution) throw new ClinicError("Esas historias no están.");
}

/** Joins them. Whoever asked for it is not who approves it. */
export async function joinPair(
  context: ClinicContext,
  { orgId, id }: { orgId: string; id: string },
) {
  const { sql, actor } = context;
  await sql.transaction(async (tx) => {
    const pair = await pairIn(context, tx, id);
    await supervised({ ...context, sql: tx }, orgId, pair.org);
    if (pair.status !== "asked") throw new ClinicError(DECIDED);
    if (pair.actorId === actor.id)
      throw new ClinicError("Lo que propusiste tú lo aprueba otra persona.");
    const rows = await requireJoinable(tx, pair.org, pair.keep, pair.join);
    const keep = openKey(pair.keep, rows.keep.key);
    const join = openKey(pair.join, rows.join.key);
    const now = Date.now();

    const known = await readBackground(tx, keep);
    const other = (await readBackground(tx, join)).background;
    const mine = known.background;
    if (mine.blood && other.blood && mine.blood.type !== other.blood.type)
      throw new ClinicError(
        "Sus historias se contradicen en algo que no cambia, el tipo de sangre. Que lo revise un médico antes de unirlas.",
      );
    const there = new Set(mine.items.map((one) => one.id));
    const items = other.items.filter((one) => !there.has(one.id));
    const next: Background = {
      allergies: mine.allergies ?? other.allergies,
      blood: mine.blood ?? other.blood,
      items: [...mine.items, ...items],
    };
    if (allergiesOf(next).length) next.allergies = null;
    await keepBackground(tx, context, keep, known, next, now);
    const moved: Moved = {
      ...(await give(tx, join, keep)),
      items: items.map((one) => one.id),
      before: { allergies: mine.allergies, blood: mine.blood },
      took: {
        allergies: !mine.allergies && Boolean(other.allergies),
        blood: !mine.blood && Boolean(other.blood),
      },
    };
    await tx`update clinic_patient set joined_to = ${keep.id} where id = ${join.id}`;
    await tx`update clinic_pair set status = 'joined', reviewer_id = ${actor.id},
      reviewer_name = ${actor.name}, reviewed_at = ${now}::bigint,
      moved = ${seal(keep, `pair:${id}`, JSON.stringify(moved))} where id = ${id}`;
    await bothSeen(tx, actor, orgId, [keep.id, join.id], "join");
  });
  return {};
}

/** Takes it back: what came from the other returns to it. What was written since then stays. */
export async function partPair(
  context: ClinicContext,
  { orgId, id }: { orgId: string; id: string },
) {
  const { sql, actor } = context;
  const [found] = await sql<{ org: string }>`
    select org_id as org from clinic_pair where id = ${id}`;
  if (!found) throw new ClinicError("Esas historias no están.");
  await supervised(context, orgId, found.org);
  const digest = await digester(sql, found.org);
  await sql.transaction(async (tx) => {
    const pair = await pairIn(context, tx, id);
    if (pair.status !== "joined") throw new ClinicError(DECIDED);
    const rows = await hold(tx, pair.org, pair.keep, pair.join);
    const keep = openKey(pair.keep, rows.keep.key);
    const join = openKey(pair.join, rows.join.key);
    const moved = JSON.parse(unseal(keep, `pair:${id}`, pair.moved)) as Moved;
    const now = Date.now();
    await tx`update clinic_patient set joined_to = null where id = ${join.id}`;
    await give(tx, keep, join, moved);

    const mine = await readBackground(tx, keep);
    const other = await readBackground(tx, join);
    const went = new Set(moved.items);
    const back = mine.background.items.filter((one) => went.has(one.id));
    const left: Background = {
      ...mine.background,
      items: mine.background.items.filter((one) => !went.has(one.id)),
    };
    if (moved.took.blood) left.blood = null;
    if (moved.took.allergies && !moved.before.allergies) left.allergies = null;
    else if (!allergiesOf(left).length) left.allergies ??= moved.before.allergies;
    await keepBackground(tx, context, keep, mine, left, now);
    // As they are now: what was ended since then is ended.
    const byId = new Map(back.map((one) => [one.id, one]));
    const items = other.background.items.map((one): BackgroundItem => byId.get(one.id) ?? one);
    await keepBackground(tx, context, join, other, { ...other.background, items }, now);

    // A document that the other one took in the meantime is of who has it now.
    const papers = patientOf(rows.join).documents.map(paperTerm).map(digest);
    if (papers.length)
      await tx`insert into clinic_patient_document (org_id, digest, patient_id)
        select ${pair.org}, digest, ${join.id}
        from unnest(string_to_array(${lines(papers)}, E'\\n')) digest on conflict do nothing`;
    await tx`update clinic_pair set status = 'parted', reviewer_id = ${actor.id},
      reviewer_name = ${actor.name}, reviewed_at = ${now}::bigint where id = ${id}`;
    await bothSeen(tx, actor, orgId, [keep.id, join.id], "part");
  });
  return {};
}
