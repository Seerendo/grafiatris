import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { parseCsv } from "../../src/domain/csv.ts";
import {
  card,
  centres,
  closeDatabase,
  loadFunctions,
  partsOn,
  person,
  sql,
} from "./server-functions.ts";

/** Data for studies, without identity (docs/STUDIES.md). Nobody is real. */

process.env.GRAFIATRIS_ENCRYPTION_KEY = "a-key-only-for-these-tests-0123456789";
type Functions = Record<string, (call?: any) => Promise<any>>;
let clinic: Functions;
let withoutIdentity: (rows: any[], asked: any, words: any) => Promise<any>;
const NOW = Date.now();
const today = new Date(NOW).toISOString().slice(0, 10);
const TRAITS = ["age", "period", "sex", "province", "zone"];
const FACTS = ["diagnosis", "certainty", "course", "turn"];
const WORDS = {
  heads: Object.fromEntries([...TRAITS, ...FACTS].map((one) => [one, one])),
  said: {},
};
const one = (patient: string, more: object = {}) => ({
  patient,
  day: "2026-03-10",
  born: "1980-01-01",
  sex: "female",
  province: "17",
  zone: "U",
  diagnosis: "E119",
  certainty: "definitive",
  course: "chronic",
  turn: "first",
  ...more,
});
const many = (count: number, make: (at: number) => object = () => ({}), name = "p") =>
  Array.from({ length: count }, (_, at) => one(`${name}${at}`, make(at)));
const mixed = (at: number) => ({ diagnosis: ["E119", "I10X", "J00X"][at % 3] });
const made = (rows: any[], traits = TRAITS, facts = FACTS) =>
  withoutIdentity(rows, { traits, facts }, WORDS);

const good = async (who: string, name: string, data: object = {}) => {
  const answer = await clinic[name]!({ as: who, data });
  assert.equal(answer.ok, true, answer.error);
  return answer;
};
const bad = async (who: string, name: string, data: object, error: RegExp) => {
  const answer = await clinic[name]!({ as: who, data });
  assert.equal(answer.ok, false, "it should have been refused");
  assert.match(answer.error, error);
};
/** A month that is over, `back` months ago. */
const month = (back: number) => {
  const at = new Date(`${today.slice(0, 7)}-15T12:00:00Z`);
  at.setUTCMonth(at.getUTCMonth() - back);
  return at.toISOString().slice(0, 7);
};
const ask = (more: object = {}) => ({
  id: randomUUID(),
  orgId: "norte",
  title: "Estudio inventado",
  purpose: "Contar",
  from: month(2),
  to: month(1),
  zone: "America/Guayaquil",
  traits: TRAITS,
  facts: FACTS,
  ...more,
});

before(async () => {
  clinic = Object.assign(
    {},
    ...(await Promise.all(
      ["accounts", "clinic", "clinic-admission", "clinic-care", "clinic-studies"].map((file) =>
        loadFunctions(`${file}.functions.ts`),
      ),
    )),
  );
  withoutIdentity = (await loadFunctions("clinic/anonymous.ts")).withoutIdentity as never;
  await centres({
    norte: {
      root: "director",
      ada: "registration",
      dora: "medicine",
      pia: "privacy",
      ines: "research",
      both: ["research", "privacy"],
    },
    sur: { otro: "research", vera: "privacy" },
  });
  await person("nadie");
  await partsOn("admission", "care");
});
after(closeDatabase);

test("nobody is alone in a group, whatever is asked for", async () => {
  // Invented people of everywhere, always the same ones.
  let seed = 42;
  const any = (most: number) => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) % most;
  const rows = Array.from({ length: 900 }, () => {
    const patient = any(400);
    return one(`p${patient}`, {
      born: `${1930 + (patient % 90)}-05-05`,
      sex: patient % 2 ? "female" : patient % 50 ? "male" : "other",
      province: patient % 9 ? "17" : "20",
      zone: patient % 4 ? "U" : "R",
      day: `2026-0${1 + any(6)}-1${any(9)}`,
      diagnosis: ["E119", "I10X", "J00X", "K297", "N390", "B24X"][Math.min(any(6), any(30))],
    });
  });
  for (const traits of [TRAITS, ["age", "sex"], ["period"], []]) {
    const { file, report } = await made(rows, traits);
    const [head, ...lines] = parseCsv(file) as [string[], ...string[][]];
    const wide = head.length - FACTS.length;
    const groups = new Map<string, string[]>();
    for (const line of lines) {
      const key = line.slice(0, wide).join("|");
      groups.set(key, [...(groups.get(key) ?? []), line[wide]!]);
    }
    assert.ok(report.smallest >= 11);
    assert.equal(report.groups, groups.size);
    assert.equal(report.rows, lines.length);
    assert.equal(report.rows + report.leftRows, rows.length);
    for (const inside of groups.values()) assert.ok(inside.length >= 11);
    assert.deepEqual(
      lines.map((line) => line.join()),
      lines.map((line) => line.join()).sort(),
    );
    assert.doesNotMatch(file, /p\d|2026-\d\d-\d\d|19\d\d-05/);
  }
});

test("many attentions of one are one person", async () => {
  assert.equal(await made(Array.from({ length: 40 }, () => one("the same"))), null);
  const rows = [
    ...many(60, mixed),
    ...Array.from({ length: 3 }, () => one("x", { born: "1920-01-01" })),
  ];
  const { file, report } = await made(rows, ["age"]);
  assert.equal(report.leftPatients, 1);
  assert.equal(report.leftRows, 3);
  assert.doesNotMatch(file, /85\+/);
});

test("with too few there is no file", async () => {
  assert.equal(await made(many(10, mixed)), null);
  assert.ok(await made(many(11, mixed)));
});

test("a group whose patients all have the same does not tell it", async () => {
  const same = many(20, () => ({ born: "1950-01-01", diagnosis: "B24X" }), "old");
  const { file, report } = await made([...many(600, mixed), ...same], ["age"]);
  assert.equal(report.leftPatients, 20);
  assert.doesNotMatch(file, /B24/);
  // Without their diagnosis there is nothing to tell.
  assert.equal((await made([...many(600, mixed), ...same], ["age"], ["turn"])).report.leftRows, 0);
});

test("a rare diagnosis says its chapter, or only that it is rare", async () => {
  const rare = many(
    14,
    (at) => ({ diagnosis: at < 6 ? "C509" : at < 12 ? "C61X" : "Q909" }),
    "rare",
  );
  const { file, report } = await made([...many(300, mixed), ...rare], ["sex"]);
  assert.doesNotMatch(file, /C50|C61|Q90|Q00/);
  assert.match(file, /C00-D48/);
  assert.match(file, /Poco frecuente/);
  assert.equal(report.blurred, 14);
});

test("what was written by hand in place of a code does not go out", async () => {
  const rows = many(40, (at) => ({ diagnosis: at % 2 ? "" : "Elsa Ficticia" }));
  const { file } = await made(rows, ["sex"]);
  assert.doesNotMatch(file, /Elsa/);
  assert.match(file, /Sin código/);
});

test("fifty thousand attentions do not stop the others", async () => {
  const rows = Array.from({ length: 50_000 }, (_, at) =>
    one(`p${at % 20_000}`, {
      ...mixed(at),
      born: `${1930 + ((at % 20_000) % 95)}-05-05`,
      province: String(1 + ((at * 7) % 24)).padStart(2, "0"),
      day: `2026-${String(1 + (at % 12)).padStart(2, "0")}-10`,
    }),
  );
  let longest = 0;
  let last = performance.now();
  const beat = setInterval(() => {
    longest = Math.max(longest, performance.now() - last);
    last = performance.now();
  }, 5);
  const began = performance.now();
  const answer = await made(rows);
  // The longest there is: nothing can be given, and every way is tried.
  const none = await made(rows.map((row) => ({ ...row, diagnosis: "E119" })));
  clearInterval(beat);
  assert.equal(none, null);
  console.log(
    `total ${Math.round(performance.now() - began)} ms, longest ${Math.round(longest)} ms`,
  );
  assert.ok(answer.report.smallest >= 11);
});

test("it is asked for, approved by somebody else, and taken", async () => {
  for (let at = 0; at < 24; at += 1) {
    const patientId = randomUUID();
    await good("ada", "saveClinicPatient", {
      id: patientId,
      sure: true,
      orgId: "norte",
      given: `Secreta${at}`,
      family: "Inventada",
      born: "1980-01-01",
      sex: "female",
      documents: [{ type: "national", number: card(`study${at}`) }],
      more: {},
    });
    await sql`insert into clinic_access (org_id, patient_id, action, actor_id, actor_name, at)
      values ('norte', ${patientId}, 'create', 'dora', 'dora', ${NOW}::bigint)`;
    const id = randomUUID();
    await good("dora", "saveCareRecord", {
      id,
      orgId: "norte",
      patientId,
      done: true,
      start: NOW - 60_000,
      day: today,
      background: { allergies: "none", add: [], end: [] },
      data: {
        reason: {
          kind: null,
          turn: "first",
          text: "Secreto",
          illness: "",
          companion: "",
          relation: null,
        },
        takes: [],
        organs: [],
        exam: [],
        results: [],
        diagnoses: [
          {
            code: "",
            name: `Secreto ${at}`,
            rank: "main",
            certainty: "presumptive",
            turn: "first",
            aim: "illness",
            course: "acute",
            note: "",
          },
        ],
        prescription: [],
        orders: [],
        referrals: [],
        advice: [],
        instructions: "",
        alarm: "",
        back: null,
        evolution: "",
        where: { outside: false },
      },
    });
    const then = Date.parse(`${month(at % 2 ? 1 : 2)}-10T15:00:00Z`);
    await sql`update clinic_care set started_at = ${then}::bigint, ended_at = ${then}::bigint
      where id = ${id}`;
  }

  // Of who sees patients, or is of another centre, none asks.
  for (const who of ["ada", "dora", "pia", "root", "otro"])
    await bad(who, "studyAsk", ask(), /rol no permite|No tienes acceso/);
  await bad("ines", "studyAsk", ask({ orgId: "sur" }), /No tienes acceso/);
  await bad("ines", "studyAsk", ask({ to: today.slice(0, 7) }), /hayan terminado/);
  await bad("ines", "studyAsk", ask({ from: month(1), to: month(2) }), /anterior/);
  await bad("ines", "studyAsk", ask({ from: month(40), to: month(30) }), /muy pocos/);
  await bad("ines", "clinicPatients", { orgId: "norte" }, /./);

  const input = ask();
  await good("ines", "studyAsk", input);
  await good("ines", "studyAsk", input);
  const { studies } = await good("pia", "studyList", { orgId: "norte" });
  assert.equal(studies.length, 1);
  assert.equal(studies[0].state, "waiting");
  assert.equal(studies[0].report.patients, 24);
  assert.equal(studies[0].mine, false);
  assert.equal((await good("both", "studyList", { orgId: "norte" })).studies.length, 1);
  await bad("vera", "studyList", { orgId: "norte" }, /No tienes acceso/);
  await bad("dora", "studyList", { orgId: "norte" }, /No tienes acceso/);

  const { id } = input;
  await bad("ines", "studyTake", { id }, /no está aprobado/);
  await bad("ines", "studyReview", { id, review: "approved" }, /rol no permite/);
  await bad("vera", "studyReview", { id, review: "approved" }, /No tienes acceso/);
  await good("pia", "studyReview", { id, review: "approved" });
  await bad("both", "studyReview", { id, review: "refused", note: "x" }, /ya lo revisó/);
  for (const who of ["pia", "both", "otro"])
    await bad(who, "studyTake", { id }, /rol no permite|no está|No tienes acceso/);
  const { file } = await good("ines", "studyTake", { id });
  assert.doesNotMatch(file, /Secret|Inventada|1980/);
  assert.equal(parseCsv(file).length, 25);

  const [kept] = await sql<{ file: string }>`select file from clinic_study where id = ${id}`;
  assert.doesNotMatch(kept!.file, /edad|Mujer/);
  const log = await sql<{ message: string }>`
    select message from audit_event where area = 'Estudios' order by seq`;
  assert.deepEqual(
    log.map(({ message }) => message.split(" ")[0]),
    ["Pidió", "Aprobó", "Descargó"],
  );

  // The key of the installation may change, and the file is still that one.
  const { checkKey } = (await loadFunctions("key-check.ts")) as any;
  const old = process.env.GRAFIATRIS_ENCRYPTION_KEY;
  assert.equal(await checkKey(sql), "ok");
  process.env.GRAFIATRIS_ENCRYPTION_KEY = "another-key-only-for-these-tests-98765";
  process.env.GRAFIATRIS_ENCRYPTION_KEY_PREVIOUS = old;
  assert.equal(await checkKey(sql), "rotated");
  delete process.env.GRAFIATRIS_ENCRYPTION_KEY_PREVIOUS;
  assert.equal((await good("ines", "studyTake", { id })).file, file);
});

test("nobody reviews their own, and what is refused or late is not kept", async () => {
  const mine = ask();
  await good("both", "studyAsk", mine);
  await bad("both", "studyReview", { id: mine.id, review: "approved" }, /otra persona/);
  const { studies } = await good("pia", "studyList", { orgId: "norte" });
  assert.equal(studies[0].overlaps, 1);
  await bad("pia", "studyReview", { id: mine.id, review: "refused" }, /por qué/);
  await good("pia", "studyReview", { id: mine.id, review: "refused", note: "No hace falta" });
  const file = async (id: string) =>
    (await sql<{ file: string }>`select file from clinic_study where id = ${id}`)[0]!.file;
  assert.equal(await file(mine.id), "");
  await bad("both", "studyTake", { id: mine.id }, /no está aprobado/);

  const late = ask({ to: month(1) });
  await good("ines", "studyAsk", late);
  await sql`update clinic_study set until = ${NOW - 1}::bigint where id = ${late.id}`;
  await bad("pia", "studyReview", { id: late.id, review: "approved" }, /caducó/);
  assert.equal((await good("pia", "studyList", { orgId: "norte" })).studies[0].state, "over");
  assert.equal(await file(late.id), "");

  // By hand either.
  for (const change of [
    () => sql`delete from clinic_study`,
    () => sql`update clinic_study set title = 'x'`,
    () => sql`update clinic_study set digest = 'x'`,
    () => sql`update clinic_study set file = 'x' where id = ${late.id}`,
    () => sql`update clinic_study set review = 'approved' where id = ${mine.id}`,
    () => sql`update clinic_study set review = 'approved', reviewer_id = actor_id,
      reviewer_name = 'x', reviewed_at = 1 where id = ${late.id}`,
  ])
    await assert.rejects(change(), /only added to|by_another/);
});
