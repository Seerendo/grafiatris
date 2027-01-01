import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { almost, differencesOf, pairsIn, whysOf } from "../../src/domain/pairs.ts";
import { card, centres, closeDatabase, loadFunctions, partsOn, sql } from "./server-functions.ts";

/**
 * Patients that are there twice, and other systems (docs/INTEROPERABILITY.md). Ada registers, Dora
 * is a physician, Pia and Paz take care of the data, Root directs. Nobody is real.
 */

process.env.GRAFIATRIS_ENCRYPTION_KEY = "a-key-only-for-these-tests-0123456789";
type Functions = Record<string, (call?: any) => Promise<any>>;
let clinic: Functions;
let answerSystem: (db: typeof sql, request: Request) => Promise<Response>;
let readForeign: (text: string) => any;
const DAY = 86_400_000;
const today = new Date().toISOString().slice(0, 10);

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

const patient = async (given: string, more: object = {}, orgId = "norte", who = "ada") => {
  const id = randomUUID();
  await good(who, "saveClinicPatient", {
    id,
    sure: true,
    orgId,
    given,
    family: "Inventada Ficticia",
    born: "1980-03-04",
    sex: "female",
    documents: [{ type: "national", number: card(randomUUID()) }],
    more: {},
    ...more,
  });
  return id;
};
const reasonFor = async (patientId: string, who = "dora") =>
  good(who, "saveAccessReason", {
    id: randomUUID(),
    orgId: "norte",
    patientId,
    kind: "walkin",
    note: "",
  });
const attend = async (patientId: string, text: string, background: object = {}) => {
  await reasonFor(patientId);
  const id = randomUUID();
  await good("dora", "saveCareRecord", {
    id,
    orgId: "norte",
    patientId,
    done: true,
    start: Date.now() - 60_000,
    day: today,
    background: { add: [], end: [], ...background },
    data: {
      reason: { kind: null, turn: "first", text, illness: "", companion: "", relation: null },
      takes: [],
      organs: [],
      exam: [],
      results: [],
      diagnoses: [
        {
          code: "",
          name: `${text} diagnosticado`,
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
  return id;
};
const problem = (text: string) => ({ id: randomUUID(), kind: "problem", text, note: "" });
const record = async (id: string) => {
  await reasonFor(id);
  return good("dora", "clinicalRecord", { id });
};

before(async () => {
  clinic = Object.assign(
    {},
    ...(await Promise.all(
      [
        "clinic",
        "clinic-admission",
        "clinic-care",
        "clinic-reasons",
        "clinic-pairs",
        "clinic-exchange",
      ].map((one) => loadFunctions(`${one}.functions.ts`)),
    )),
  );
  ({ answerSystem } = (await loadFunctions("clinic/gate.ts")) as any);
  ({ readForeign } = (await loadFunctions("clinic/fhir-read.ts")) as any);
  await centres({
    norte: {
      root: "director",
      ada: "registration",
      dora: "medicine",
      pia: "privacy",
      paz: ["privacy", "registration"],
    },
    sur: { otro: ["director"], vera: "privacy", eva: "registration", dino: "medicine" },
  });
  await partsOn("admission", "care", "exchange");
});
after(closeDatabase);

/* ───────── Twice ───────── */

const known = (more: object = {}) => ({
  id: randomUUID(),
  given: "Elsa María",
  family: "Inventada Ficticia",
  born: "1980-03-04" as string | null,
  sex: "female" as const,
  documents: [] as { type: "national" | "passport"; number: string }[],
  ...more,
});

test("who looks alike, and who does not", async () => {
  for (const [one, other] of [
    ["gomez", "gomes"],
    ["elza", "elsa"],
    ["maria", "mria"],
    ["marai", "maria"],
  ] as const)
    assert.ok(almost(one, other) && almost(other, one), `${one} ${other}`);
  for (const [one, other] of [
    ["ana", "eva"],
    ["luis", "luisa maria"],
    ["jose", "rosa"],
  ] as const)
    assert.ok(!almost(one, other), `${one} ${other}`);

  const one = known();
  assert.deepEqual(whysOf(one, known()), ["name", "born"]);
  assert.deepEqual(whysOf(one, known({ born: "1980-04-03" })), ["name", "likeBorn"]);
  assert.deepEqual(whysOf(one, known({ born: null })), ["name", "unborn"]);
  assert.deepEqual(whysOf(one, known({ given: "Elza" })), ["likeName", "born"]);
  // The same name of somebody else, and a twin.
  assert.deepEqual(whysOf(one, known({ born: "1951-12-25" })), []);
  assert.deepEqual(whysOf(one, known({ given: "Rosa Inés" })), []);
  const paper = { documents: [{ type: "national" as const, number: "1710034065" }] };
  const passport = { documents: [{ type: "passport" as const, number: "171003406-5" }] };
  assert.ok(whysOf(known(paper), known({ ...passport, given: "Otra" })).includes("document"));
  assert.deepEqual(
    differencesOf(known(paper), known({ documents: [{ type: "passport", number: "AB12345" }] })),
    [],
  );
});

test("twenty thousand patients are compared without stopping the others", async () => {
  const names = ["Ana", "Luis", "Rosa", "Juan", "Inés", "Pedro", "Elsa", "Mario", "Eva", "Hugo"];
  const families = Array.from(
    { length: 400 },
    (_, at) =>
      `Apellido${String.fromCharCode(97 + (at % 26), 97 + ((at * 7) % 26), 97 + (at % 23))}`,
  );
  const people = Array.from({ length: 20_000 }, (_, at) => ({
    ...known(),
    id: String(at),
    given: names[at % 10]!,
    family: `${families[(at * 13) % 400]} ${families[(at * 31) % 397]}`,
    born: at % 500 ? `${1930 + (at % 89)}-0${1 + (at % 9)}-${10 + (at % 17)}` : null,
  }));
  people.push({ ...people[77]!, id: "again" });
  let longest = 0;
  let last = performance.now();
  const beat = setInterval(() => {
    longest = Math.max(longest, performance.now() - last);
    last = performance.now();
  }, 5);
  const began = performance.now();
  const found = await pairsIn(people, () => new Promise((done) => setImmediate(done)), 100);
  clearInterval(beat);
  console.log(
    `total ${Math.round(performance.now() - began)} ms, longest ${Math.round(longest)} ms`,
  );
  assert.ok(found.some(({ one, other }) => [one.id, other.id].includes("again")));
});

test("they are joined by two people, and can be separated as they were", async () => {
  const paper = card("joined");
  const keep = await patient("Elsa María");
  const join = await patient("Elsa", { documents: [{ type: "national", number: paper }] });
  const other = await patient("Carlos", { family: "Distinto Total", born: "1950-01-01" });
  const mine = await attend(keep, "Primero", { allergies: "none" });
  const theirs = await attend(join, "Segundo", {
    allergies: "none",
    blood: "O+",
    add: [problem("Asma inventada")],
  });

  await bad("dora", "pairsFind", { orgId: "norte" }, /No tienes acceso/);
  await bad("eva", "pairsFind", { orgId: "norte" }, /No tienes acceso/);
  const { pairs } = await good("ada", "pairsFind", { orgId: "norte" });
  assert.equal(pairs.length, 1);
  assert.deepEqual(pairs[0].whys, ["likeName", "born"]);
  assert.equal(pairs[0].keep.patient.id, keep);
  assert.equal(pairs[0].join.attentions, 1);
  assert.doesNotMatch(JSON.stringify(pairs), /Asma|Segundo/);

  const two = { orgId: "norte", keepId: keep, joinId: join };
  await bad("pia", "pairAsk", two, /rol no permite/);
  await bad("ada", "pairAsk", { ...two, joinId: keep }, /no está/);
  await bad("eva", "pairAsk", { ...two, orgId: "sur" }, /no está/);
  await good("paz", "pairAsk", two);
  assert.equal((await good("ada", "pairsFind", { orgId: "norte" })).pairs.length, 0);
  const [asked] = (await good("pia", "pairList", { orgId: "norte", status: "asked" })).pairs;
  const it = { orgId: "norte", id: asked.id };
  await bad("ada", "pairJoin", it, /rol no permite/);
  await bad("paz", "pairJoin", it, /otra persona/);
  await bad("vera", "pairJoin", { ...it, orgId: "sur" }, /no están/);
  await good("pia", "pairJoin", it);
  await bad("pia", "pairJoin", it, /ya decidió/);

  const whole = await record(keep);
  assert.deepEqual(whole.records.map((one: any) => one.id).sort(), [mine, theirs].sort());
  assert.equal(whole.background.blood.type, "O+");
  assert.deepEqual(
    whole.background.items.map((one: any) => one.text),
    ["Asma inventada"],
  );
  // Nothing of who they are is filled in by itself.
  assert.notEqual(whole.patient.documents[0].number, paper);
  // By the number and the document of the other one, it is this one.
  const [{ number }] = (await sql`select number from clinic_patient where id = ${join}`) as any;
  for (const query of [String(number), paper, "elsa inventada"]) {
    const { patients } = await good("ada", "clinicPatients", { orgId: "norte", query });
    assert.deepEqual(
      patients.map((one: any) => one.id),
      [keep],
      query,
    );
  }
  assert.equal((await good("ada", "clinicPatient", { id: join })).patient.id, keep);
  await bad("dora", "clinicalRecord", { id: join }, /se unió a otra/);
  for (const table of ["clinic_care", "clinic_background"])
    await assert.rejects(
      sql.query(`update ${table} set patient_id = $1 where patient_id = $2`, [join, keep]),
    );
  // Their document can be written in the one that stays.
  const { patient: now } = await good("ada", "clinicPatient", { id: keep });
  await good("ada", "saveClinicPatient", {
    ...now,
    orgId: "norte",
    documents: [{ type: "national", number: paper }],
    sure: true,
  });

  const later = await attend(keep, "Tercero");
  await bad("ada", "pairPart", it, /rol no permite/);
  await good("pia", "pairPart", it);
  const one = await record(keep);
  const two2 = await record(join);
  assert.deepEqual(one.records.map((x: any) => x.id).sort(), [mine, later].sort());
  assert.deepEqual(
    two2.records.map((x: any) => x.id),
    [theirs],
  );
  assert.equal(two2.records[0].data.reason.text, "Segundo");
  assert.equal(one.background.blood, null);
  assert.equal(one.background.allergies, "none");
  assert.deepEqual(one.background.items, []);
  assert.equal(two2.background.blood.type, "O+");
  assert.equal(two2.background.items.length, 1);

  await good("ada", "pairDiffer", two);
  assert.equal((await good("ada", "pairsFind", { orgId: "norte" })).pairs.length, 0);
  assert.ok(other);
  await assert.rejects(sql.query("delete from clinic_pair"));
});

test("what cannot be is not joined", async () => {
  const one = await patient("Rosa", { born: "1970-01-02" });
  const two = await patient("Rosa", { born: "1970-01-02" });
  await attend(one, "Uno", { allergies: "none", blood: "A+" });
  await attend(two, "Dos", { allergies: "none", blood: "B+" });
  await good("ada", "pairAsk", { orgId: "norte", keepId: one, joinId: two });
  const [asked] = (await good("pia", "pairList", { orgId: "norte", status: "asked" })).pairs;
  await bad("pia", "pairJoin", { orgId: "norte", id: asked.id }, /tipo de sangre/);
  await good("pia", "pairDiffer", { orgId: "norte", keepId: one, joinId: two });

  const child = await patient("Inés", { born: "2001-01-02" });
  await sql`insert into clinic_kin (person_id, relative_id, kind) values (${child}, ${one}, 'mother')`;
  await bad("ada", "pairAsk", { orgId: "norte", keepId: one, joinId: child }, /misma familia/);
  await bad("ada", "pairAsk", { orgId: "norte", keepId: child, joinId: one }, /misma familia/);
});

/* ───────── What others wrote ───────── */

const EC = "https://hl7ecuador.org/fhir/ig/core";
const bundle = (who: object, ...more: object[]) =>
  JSON.stringify({
    resourceType: "Bundle",
    type: "collection",
    timestamp: "2026-05-06T10:00:00Z",
    entry: [
      {
        fullUrl: "urn:uuid:p",
        resource: {
          resourceType: "Patient",
          id: "p",
          name: [{ given: ["Elena"], family: "Forastera" }],
          birthDate: "1975-07-08",
          gender: "female",
          ...who,
        },
      },
      ...more.map((resource) => ({
        resource: { subject: { reference: "urn:uuid:p" }, ...resource },
      })),
    ],
  });
const cardOf = (number: string) => ({
  identifier: [{ system: `${EC}/sid/cedula`, value: number }],
});
const penicillin = {
  resourceType: "AllergyIntolerance",
  subject: undefined,
  patient: { reference: "Patient/p" },
  criticality: "high",
  code: { text: "Penicilina" },
};

test("what another system wrote is read for what it is", () => {
  const read = readForeign(
    bundle(
      {},
      penicillin,
      {
        resourceType: "Condition",
        code: {
          coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: "E11", display: "Diabetes" }],
        },
        verificationStatus: { coding: [{ code: "refuted" }] },
      },
      {
        resourceType: "Condition",
        code: { text: "Un error" },
        verificationStatus: { coding: [{ code: "entered-in-error" }] },
      },
      {
        resourceType: "MedicationRequest",
        status: "active",
        doNotPerform: true,
        medicationCodeableConcept: { text: "Aspirina" },
      },
      {
        resourceType: "Observation",
        status: "final",
        code: { text: "Peso" },
        valueQuantity: { value: 0, unit: "kg" },
        modifierExtension: [{ url: "x" }],
      },
      {
        resourceType: "Composition",
        title: "Nota",
        section: [
          {
            title: "Plan",
            text: { div: "<div><script>x</script><p>Uno &lt;b&gt; &amp;amp; dos</p></div>" },
          },
        ],
      },
      { resourceType: "Device" },
    ),
  );
  const part = (id: string) => read.parts.find((one: any) => one.id === id)?.lines ?? [];
  assert.deepEqual(
    read.parts.map((one: any) => one.id),
    ["allergies", "conditions", "medicines", "results", "notes"],
  );
  assert.deepEqual(part("allergies")[0].more, ["Riesgo alto"]);
  assert.equal(part("conditions").length, 1);
  assert.equal(part("conditions")[0].text, "E11 Diabetes");
  assert.deepEqual(
    [part("conditions")[0].care, part("conditions")[0].more],
    [true, ["Descartado"]],
  );
  assert.match(part("medicines")[0].more[0], /NO se dé/);
  assert.equal(part("results")[0].text, "Peso: 0 kg");
  assert.match(part("results")[0].more[0], /salvedad/);
  assert.doesNotMatch(part("notes")[0].more[0], /script>|<p/);
  assert.match(part("notes")[0].more[0], /Uno <b> &amp; dos/);
  assert.deepEqual(read.unread, [
    { kind: "Condition", count: 1 },
    { kind: "Device", count: 1 },
  ]);

  assert.throws(() => readForeign("{"), /no es HL7/);
  assert.throws(() => readForeign('{"resourceType":"Patient"}'), /no es HL7/);
  assert.throws(() => readForeign('{"resourceType":"Bundle"}'), /de qué paciente/);
  assert.throws(
    () => readForeign(bundle({}, { ...penicillin, patient: { reference: "Patient/otro" } })),
    /más de un paciente/,
  );
  for (const odd of [
    '{"resourceType":"Bundle","entry":[null,{"resource":[]},{"resource":{"resourceType":"Patient","name":"x","identifier":7}}]}',
  ])
    assert.equal(readForeign(odd).who.family, "");
});

test("a physician brings a file, and it is never of ours", async () => {
  const number = card("foreign");
  const id = await patient("Elena", {
    family: "Forastera",
    born: "1975-07-08",
    documents: [{ type: "national", number }],
  });
  const file = bundle(cardOf(number), penicillin);
  const add = { patientId: id, source: "Hospital Inventado", file };
  await bad("dora", "foreignAdd", add, /motivo/);
  await bad("ada", "foreignAdd", add, /rol no permite/);
  await reasonFor(id);
  assert.equal((await good("dora", "foreignAdd", add)).asks, null);
  await bad("dora", "foreignAdd", add, /ya se recibió/);
  // Of somebody else: it is asked before.
  const wrong = { ...add, file: bundle({ ...cardOf(card("nobody")), birthDate: "1999-01-01" }) };
  assert.deepEqual((await good("dora", "foreignAdd", wrong)).asks, ["document", "born"]);
  const { foreign } = await good("dora", "foreignList", { patientId: id });
  assert.equal(foreign.length, 1);
  assert.equal(foreign[0].parts[0].lines[0].text, "Penicilina");
  assert.equal("who" in foreign[0], false);
  const { background } = await good("dora", "clinicalRecord", { id });
  assert.deepEqual(background.items, []);
  const [kept] = (await sql`select file from clinic_foreign where id = ${foreign[0].id}`) as any;
  assert.doesNotMatch(kept.file, /Penicilina|Forastera/);
  await bad("dino", "foreignList", { patientId: id }, /no está|acceso/);
  await good("dora", "foreignRemove", { patientId: id, id: foreign[0].id, note: "No era" });
  assert.equal((await good("dora", "foreignList", { patientId: id })).foreign.length, 0);
});

/* ───────── The door ───────── */

const call = (path: string, key: string | null, body?: string, type = "application/fhir+json") =>
  answerSystem(
    sql,
    new Request(`http://x.test/api/fhir/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        ...(key ? { authorization: `Bearer ${key}` } : {}),
        ...(body === undefined ? {} : { "content-type": type }),
        "x-forwarded-for": "10.0.0.9",
      },
      ...(body === undefined ? {} : { body }),
    }),
  );
const look = async (key: string, number: string, born: string, system = `${EC}/sid/cedula`) => {
  const answer = await call(
    "Patient/_search",
    key,
    new URLSearchParams({ identifier: `${system}|${number}`, birthdate: born }).toString(),
    "application/x-www-form-urlencoded",
  );
  return { status: answer.status, body: (await answer.json()) as any };
};
const why = (requester = "Dra. Forastera", reason = "Emergencia inventada") =>
  JSON.stringify({
    resourceType: "Parameters",
    parameter: [
      { name: "requester", valueString: requester },
      { name: "reason", valueString: reason },
    ],
  });
const connect = async (name: string, asks: boolean, sends: boolean) => {
  const { key } = await good("root", "systemMake", { orgId: "norte", name, asks, sends });
  const { systems } = await good("pia", "systemList", { orgId: "norte" });
  return { key, id: systems.find((one: any) => one.name === name).id as string };
};

test("a key opens nothing until somebody else lets it in, and stops at once", async () => {
  for (const who of ["ada", "dora", "pia"])
    await bad(
      who,
      "systemMake",
      { orgId: "norte", name: "x", asks: true, sends: false },
      /rol no permite|No tienes acceso/,
    );
  await bad(
    "root",
    "systemMake",
    { orgId: "norte", name: "x", asks: false, sends: false },
    /Elige/,
  );
  const { key, id } = await connect("Nadie", true, true);
  const [kept] = (await sql`select * from clinic_system where id = ${id}`) as any;
  assert.ok(!JSON.stringify(kept).includes(key));
  assert.equal((await look(key, "1", "2000-01-01")).status, 401);
  await bad("root", "systemApprove", { id }, /rol no permite/);
  await bad("vera", "systemApprove", { id }, /No tienes acceso/);
  await good("pia", "systemApprove", { id });
  assert.equal((await look(key, "1", "2000-01-01")).status, 200);
  assert.equal((await look(`${key}x`, "1", "2000-01-01")).status, 401);
  await partsOn("admission", "care");
  assert.equal((await look(key, "1", "2000-01-01")).status, 404);
  await partsOn("admission", "care", "exchange");
  await sql`update clinic_system set until = ${Date.now() - 1}::bigint where id = ${id}`;
  assert.equal((await look(key, "1", "2000-01-01")).status, 401);
  await sql`update clinic_system set until = ${Date.now() + DAY}::bigint where id = ${id}`;
  await good("root", "systemEnd", { id });
  assert.equal((await look(key, "1", "2000-01-01")).status, 401);

  const only = await connect("Solo envía", false, true);
  await good("pia", "systemApprove", { id: only.id });
  assert.equal((await look(only.key, "1", "2000-01-01")).status, 403);
  assert.equal((await call("metadata", null)).status, 200);
  assert.equal((await call("Patient", null)).status, 405);
  assert.equal((await call("Patient", only.key, "{}")).status, 404);
});

test("another system gets the record of who it knows, and it is written", async () => {
  const number = card("asked");
  const id = await patient("Berta", { documents: [{ type: "national", number }] });
  await attend(id, "Cuarto", { allergies: "none" });
  const { key, id: system } = await connect("Hospital Vecino", true, false);
  await good("pia", "systemApprove", { id: system });

  assert.equal((await look(key, number, "")).status, 400);
  assert.equal((await look(key, number, "1980-03-04", "x")).status, 400);
  const url = await call(
    `Patient/_search?identifier=${number}`,
    key,
    "",
    "application/x-www-form-urlencoded",
  );
  assert.equal(url.status, 400);
  assert.equal((await look(key, number, "1980-03-05")).body.total, 0);
  const { body } = await look(key, number, "1980-03-04");
  assert.equal(body.total, 1);
  assert.deepEqual(Object.keys(body.entry[0].resource), ["resourceType", "id"]);
  const at = `Patient/${body.entry[0].resource.id}/$everything`;
  assert.equal((await call(at, key, "{}")).status, 400);
  assert.equal((await call(at, key, why("", ""))).status, 400);
  assert.equal((await call(`Patient/${randomUUID()}/$everything`, key, why())).status, 404);
  const answer = await call(at, key, why());
  assert.equal(answer.status, 200);
  const file = (await answer.json()) as any;
  assert.equal(
    file.entry.find((one: any) => one.resource.resourceType === "Patient").resource.id,
    body.entry[0].resource.id,
  );
  assert.match(JSON.stringify(file), /Cuarto/);
  // What it found does not open for another.
  const other = await connect("Otro Vecino", true, false);
  await good("pia", "systemApprove", { id: other.id });
  assert.equal((await call(at, other.key, why())).status, 404);

  const { reasons } = await good("pia", "accessReasons", { orgId: "norte", reviewed: false });
  const [reason] = reasons.filter((one: any) => one.patient.id === id && /Vecino/.test(one.actor));
  assert.equal(reason.actor, "Hospital Vecino · Dra. Forastera");
  assert.equal(reason.note, "Emergencia inventada");
  await good("pia", "reviewAccessReason", { id: reason.id, review: "right" });
  const log = (await sql`select action from clinic_access
    where patient_id = ${id} and actor_id = ${`system:${system}`} order by seq`) as any[];
  assert.deepEqual(
    log.map((one) => one.action),
    ["missed", "found", "sent"],
  );
  // It does not go on trying dates.
  for (let day = 10; day < 14; day += 1) await look(key, number, `1980-03-${day}`);
  assert.equal((await look(key, number, "1980-03-04")).body.total, 0);
});

test("what is sent waits for a person to say whose it is", async () => {
  const number = card("sent");
  const id = await patient("Elena", {
    family: "Forastera",
    born: "1975-07-08",
    documents: [{ type: "national", number }],
  });
  const { key, id: system } = await connect("Clínica Lejana", false, true);
  await good("pia", "systemApprove", { id: system });
  const file = bundle(cardOf(number), penicillin);
  assert.equal((await call("Bundle", key, file, "text/plain")).status, 415);
  assert.equal((await call("Bundle", key, "{}")).status, 422);
  assert.equal((await call("Bundle", key, " ".repeat(5_000_001))).status, 413);
  assert.equal((await call("Bundle", key, file)).status, 201);
  assert.equal((await call("Bundle", key, file)).status, 200);
  const stranger = bundle(
    { name: [{ text: "Alguien" }] },
    { resourceType: "Condition", code: { text: "Secreta" } },
  );
  assert.equal((await call("Bundle", key, stranger)).status, 201);

  await bad("dora", "receivedList", { orgId: "norte" }, /rol no permite/);
  await bad("eva", "receivedList", { orgId: "norte" }, /No tienes acceso/);
  const { received } = await good("ada", "receivedList", { orgId: "norte" });
  assert.equal(received.length, 2);
  assert.doesNotMatch(JSON.stringify(received), /Penicilina|Secreta/);
  const mine = received.find((one: any) => one.who.family === "Forastera");
  const theirs = received.find((one: any) => one !== mine);
  assert.ok(
    mine.candidates.some((one: any) => one.patient.id === id && one.whys.includes("document")),
  );

  // The key of the installation changes while they wait.
  const { checkKey } = (await loadFunctions("key-check.ts")) as any;
  await checkKey(sql);
  const old = process.env.GRAFIATRIS_ENCRYPTION_KEY;
  process.env.GRAFIATRIS_ENCRYPTION_KEY = "another-key-only-for-these-tests-98765";
  process.env.GRAFIATRIS_ENCRYPTION_KEY_PREVIOUS = old;
  assert.equal(await checkKey(sql), "rotated");
  delete process.env.GRAFIATRIS_ENCRYPTION_KEY_PREVIOUS;

  const link = { orgId: "norte", id: mine.id, patientId: id };
  const somebody = await patient("Nadie", { family: "Parecido", born: "1930-01-01", sex: "male" });
  assert.deepEqual((await good("ada", "receivedLink", { ...link, patientId: somebody })).asks, [
    "document",
    "name",
    "born",
    "sex",
  ]);
  assert.equal((await good("ada", "receivedLink", link)).asks, null);
  await bad("ada", "receivedLink", link, /ya decidió/);
  await good("ada", "receivedRefuse", { orgId: "norte", id: theirs.id, note: "No es de aquí" });
  const [refused] = (await sql`select file from clinic_foreign where id = ${theirs.id}`) as any;
  assert.equal(refused.file, "");
  await reasonFor(id);
  const { foreign } = await good("dora", "foreignList", { patientId: id });
  assert.equal(foreign[0].source, "Clínica Lejana");
  assert.equal(foreign[0].parts[0].lines[0].text, "Penicilina");
});
