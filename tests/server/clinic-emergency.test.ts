import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { partsIn } from "../../src/domain/clinic-agenda.ts";
import {
  againAt,
  byUrgency,
  dueAt,
  FIRST_SCALE,
  glasgowOf,
  leavingFaults,
  scaleRight,
  triageRight,
  type Level,
  type Waits,
} from "../../src/domain/clinic-emergency.ts";
import { figuresOf, toReview } from "../../src/domain/clinic-emergency-figures.ts";
import { conditionsIn } from "../../src/domain/clinic-triage-list.ts";
import { MSP_CONDITIONS } from "../../src/domain/clinic-triage-msp.ts";
import { form008 } from "../../src/domain/clinic-form-008.ts";
import { spotOf, urgentRight, type Urgent } from "../../src/domain/clinic-urgent.ts";
import type { Take } from "../../src/domain/clinic-nursing.ts";
import {
  card,
  centres,
  closeDatabase,
  loadFunctions,
  partsOn,
  sql,
  turnPart,
} from "./server-functions.ts";

/**
 * Emergencia (docs/EMERGENCY.md). Ada is at the door, Nora is a nurse, Dora and Dario are
 * physicians, Root directs, Eva is of another institution. Nobody is real.
 */

process.env.GRAFIATRIS_ENCRYPTION_KEY = "a-key-only-for-these-tests-0123456789";
const MINUTE = 60_000;
const DAY = 86_400_000;

type Functions = Record<string, (call?: any) => Promise<any>>;
let clinic: Functions;
const ids: Record<string, string> = {};

const good = async (who: string, name: string, data: object = {}) => {
  const answer = await clinic[name]!({ as: who, data });
  assert.equal(answer.ok, true, answer.error);
  return answer;
};
const bad = async (who: string, name: string, data: object, said: RegExp) => {
  const answer = await clinic[name]!({ as: who, data });
  assert.equal(answer.ok, false);
  assert.match(answer.error, said);
  return answer;
};
const today = () => partsIn(Date.now(), "America/Guayaquil").day;
const arrival = { label: "", way: "walking", broughtBy: "", phone: "", reason: "Motivo inventado" };
const come = async (more: Record<string, unknown> = {}, who = "ada") => {
  const id = randomUUID();
  await good(who, "arriveAtEmergency", {
    id,
    orgId: "norte",
    ...more,
    arrival: { ...arrival, ...(more.arrival ?? {}) },
  });
  return id;
};
const read = (id: string, who = "nora") => good(who, "clinicEmergency", { id });
const now = async (id: string) => {
  const [row] = await sql<{ version: number }>`
    select version from clinic_emergency where id = ${id}`;
  return { id, version: Number(row!.version) };
};
const take = (values: Take["values"] = { pulse: 80 }, more: Partial<Take> = {}): Take => ({
  id: randomUUID(),
  at: Date.now(),
  values,
  ...more,
});
const triage = (level: Level, more: object = {}) => ({
  triageId: randomUUID(),
  level,
  data: {
    reason: "Algo inventado",
    airway: "clear",
    breathing: "normal",
    circulation: "normal",
    take: take(),
    why: "Porque sí",
    ...more,
  },
});
const sort = async (id: string, level: Level, more: object = {}) =>
  good("nora", "saveEmergencyTriage", { ...(await now(id)), ...triage(level, more) });
const leaving = (to: string, more: object = {}) => ({
  leaving: { to, place: "", note: "", days: null, ...more },
});
const board = async (who = "nora", more: object = {}) =>
  good(who, "clinicEmergencies", { orgId: "norte", ...more });
const patient = async (given: string) => {
  const id = randomUUID();
  await good("ada", "saveClinicPatient", {
    id,
    orgId: "norte",
    given,
    family: "Inventada",
    sex: "unknown",
    born: "1990-03-05",
    documents: [{ type: "national", number: card(given) }],
    sure: true,
  });
  return id;
};
const care = (patientId: string, more: object = {}) => ({
  id: randomUUID(),
  orgId: "norte",
  patientId,
  done: true,
  start: Date.now() - MINUTE,
  day: today(),
  background: { allergies: "none", add: [], end: [] },
  data: {
    reason: {
      kind: null,
      turn: "first",
      text: "Motivo",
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
        name: "Algo inventado",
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
  ...more,
});

before(async () => {
  clinic = Object.assign(
    {},
    ...(await Promise.all(
      [
        "clinic",
        "clinic-admission",
        "clinic-care",
        "clinic-emergency",
        "clinic-pairs",
        "clinic-reasons",
      ].map((one) => loadFunctions(`${one}.functions.ts`)),
    )),
  );
  await centres({
    norte: {
      root: "director",
      ada: "registration",
      nora: "nursing",
      dora: "medicine",
      dario: "medicine",
      pia: "privacy",
    },
    sur: { eva: "medicine" },
  });
  await partsOn("admission", "care");
  ids.elsa = await patient("Elsa");
});
after(closeDatabase);

test("who goes first, until when, and what is right", () => {
  const one = (level: Level | null, arrivedAt: number, more: Partial<Waits> = {}): Waits => ({
    status: "waiting",
    level,
    arrivedAt,
    triagedAt: level && arrivedAt,
    ...more,
  });
  const list = [one(5, 1), one(2, 9), one(null, 7), one(2, 3), one(1, 8)].sort(byUrgency);
  assert.deepEqual(
    list.map(({ level, arrivedAt }) => [level, arrivedAt]),
    [
      [null, 7],
      [1, 8],
      [2, 3],
      [2, 9],
      [5, 1],
    ],
  );
  assert.equal(dueAt(one(3, 1_000), FIRST_SCALE), 1_000 + 60 * MINUTE);
  assert.equal(dueAt(one(null, 1_000), FIRST_SCALE), 1_000 + 10 * MINUTE);
  assert.equal(againAt(one(1, 0), FIRST_SCALE), null);
  // It is looked at again once the time is over, and then since the last time it was.
  assert.equal(againAt(one(3, 0), FIRST_SCALE), 60 * MINUTE);
  assert.equal(againAt(one(3, 0, { triagedAt: 70 * MINUTE }), FIRST_SCALE), 130 * MINUTE);
  assert.equal(againAt(one(3, 0, { status: "care" }), FIRST_SCALE), null);
  assert.equal(scaleRight(FIRST_SCALE), true);
  assert.equal(scaleRight({ ...FIRST_SCALE, minutes: [0, 60, 10, 120, 240], triage: 10 }), false);
  assert.equal(scaleRight({ ...FIRST_SCALE, minutes: [0, 10, 60, 120], triage: 10 }), false);
  assert.equal(glasgowOf({ eyes: 4, verbal: 5, motor: 6 }), 15);
  assert.equal(triageRight(take(), 3), true);
  assert.equal(triageRight(take({}), 3), false);
  assert.equal(triageRight(take({}), 1), true);
  assert.equal(triageRight(take({}, { missing: "No se dejó" }), 3), true);
  assert.equal(triageRight(take({ weight: 70 }), 3), false);
  assert.equal(triageRight(take({ systolic: 80, diastolic: 90 }), 3), false);
  const nothing = { place: "", note: "", days: null };
  assert.equal(leavingFaults({ to: "home", ...nothing }).state, true);
  assert.equal(leavingFaults({ to: "referral", state: "stable", ...nothing }).place, true);
  assert.equal(leavingFaults({ to: "died", ...nothing }).note, true);
  assert.ok(!Object.values(leavingFaults({ to: "unseen", ...nothing })).some(Boolean));
});

test("it is off at first, and is for whoever is there", async () => {
  const keys = async (who: string) =>
    (await good(who, "clinicReach")).centres.find((one: any) => one.id === "norte").keys;
  await bad("nora", "clinicEmergencies", { orgId: "norte" }, /desactivada/);
  assert.ok(!(await keys("nora")).includes("clinic.emergency"));
  assert.ok(!(await keys("root")).includes("clinic.triage"));
  await turnPart("emergency", true);
  assert.ok((await keys("nora")).includes("clinic.emergency"));
  assert.ok((await keys("root")).includes("clinic.triage"));
  for (const who of ["root", "pia", "eva"])
    await bad(who, "clinicEmergencies", { orgId: "norte" }, /acceso/);
  await bad("eva", "arriveAtEmergency", { id: randomUUID(), orgId: "norte", arrival }, /acceso/);
});

test("somebody unknown comes, is sorted, and is named later", async () => {
  const id = await come({ arrival: { label: "Hombre de chaqueta roja", way: "ambulance" } });
  // Sent again, it is the same one.
  await good("ada", "arriveAtEmergency", { id, orgId: "norte", arrival });
  const at = (who: string) =>
    board(who).then((all) => all.emergencies.find((one: any) => one.id === id));
  const shown = await at("nora");
  assert.equal(shown.number, 1);
  assert.equal(shown.patient, null);
  assert.equal(shown.arrival.label, "Hombre de chaqueta roja");
  assert.equal(shown.arrival.reason, "Motivo inventado");
  // At the door it is not said what for.
  assert.equal((await at("ada")).arrival.reason, null);

  await bad("ada", "saveEmergencyTriage", { ...(await now(id)), ...triage(3) }, /rol/);
  await bad("eva", "saveEmergencyTriage", { ...(await now(id)), ...triage(3) }, /no está/);
  await bad(
    "nora",
    "saveEmergencyTriage",
    { ...(await now(id)), ...triage(3, { take: take({}) }) },
    /signos vitales/,
  );
  await bad(
    "nora",
    "saveEmergencyTriage",
    { ...(await now(id)), ...triage(3, { why: " " }) },
    /por qué/,
  );
  const before = await now(id);
  const first = triage(3, { glasgow: { eyes: 4, verbal: 5, motor: 6 } });
  await good("nora", "saveEmergencyTriage", { ...before, ...first });
  await good("nora", "saveEmergencyTriage", { ...before, ...first });
  await bad("dora", "saveEmergencyTriage", { ...before, ...triage(1) }, /Otra persona/);
  await sort(id, 2);
  const one = await read(id);
  assert.equal(one.emergency.level, 2);
  assert.equal(one.emergency.triages, 2);
  // The first one stays as it was.
  assert.deepEqual(
    one.triages.map(({ turn, level }: any) => [turn, level]),
    [
      [2, 2],
      [1, 3],
    ],
  );
  const door = await read(id, "ada");
  assert.equal(door.emergency.level, 2);
  assert.deepEqual(door.triages, []);
  assert.deepEqual(door.may, { triage: false, care: false, clinical: false, nurse: false });

  // What is corrected at the door does not take away what they came for.
  const { reason: _, ...rest } = arrival;
  await good("ada", "changeEmergencyArrival", {
    ...(await now(id)),
    arrival: { ...rest, label: "Otro" },
  });
  assert.equal((await read(id)).emergency.arrival.reason, "Motivo inventado");

  await good("ada", "identifyEmergency", { ...(await now(id)), patientId: ids.elsa });
  const known = await read(id);
  assert.equal(known.emergency.patient.id, ids.elsa);
  assert.deepEqual(
    known.events.map((event: any) => event.what),
    ["identified", "changed", "triaged", "triaged", "arrived"],
  );
  await bad(
    "ada",
    "arriveAtEmergency",
    { id: randomUUID(), orgId: "norte", patientId: ids.elsa, arrival },
    /ya está en emergencia/,
  );
  const [raw] = await sql<{ data: string }>`select data from clinic_emergency where id = ${id}`;
  assert.doesNotMatch(raw!.data, /Otro|inventado/);
  for (const text of [
    "delete from clinic_emergency",
    "delete from clinic_triage",
    "update clinic_triage set level = 5",
    "update clinic_emergency_event set what = 'x'",
  ])
    await assert.rejects(sql.query(text));
  ids.first = id;
});

test("being in emergency lets a physician open their record, unless they said who it is", async () => {
  const mine = await patient("Propia");
  const own = await come({ patientId: mine }, "dora");
  const asked = await bad("dora", "clinicalRecord", { id: mine }, /motivo/);
  assert.equal(asked.asks.id, mine);
  await good("dario", "clinicalRecord", { id: mine });
  await good("nora", "leaveClinicEmergency", { ...(await now(own)), ...leaving("mistake") });
  await bad("dario", "clinicalRecord", { id: mine }, /motivo/);
  const { emergencies } = await board("nora", { left: true });
  assert.ok(!emergencies.some((one: any) => one.id === own));
});

test("they are seen, what is written is of emergency, and they leave", async () => {
  const id = ids.first!;
  const write = care(ids.elsa!, { emergencyId: id });
  await bad("dora", "saveCareRecord", write, /Primero marca/);
  await bad("nora", "moveClinicEmergency", { ...(await now(id)), to: "care" }, /rol/);
  await bad(
    "dora",
    "leaveClinicEmergency",
    { ...(await now(id)), ...leaving("home", { state: "stable" }) },
    /Primero marca/,
  );
  await good("dora", "moveClinicEmergency", { ...(await now(id)), to: "care" });
  await bad(
    "nora",
    "leaveClinicEmergency",
    { ...(await now(id)), ...leaving("unseen") },
    /Ya lo están atendiendo/,
  );
  await good("dora", "moveClinicEmergency", { ...(await now(id)), to: "waiting" });
  await good("dora", "moveClinicEmergency", { ...(await now(id)), to: "care" });
  const other = await patient("Otra");
  await bad("dora", "saveCareRecord", care(other, { emergencyId: id }), /motivo|no está/);
  await good("dora", "saveCareRecord", write);
  const one = await read(id, "dora");
  assert.deepEqual(
    one.cares.map((done: any) => [done.id, done.status, done.mine]),
    [[write.id, "done", true]],
  );
  assert.deepEqual((await read(id)).cares, []);
  await bad(
    "dora",
    "moveClinicEmergency",
    { ...(await now(id)), to: "waiting" },
    /atención médica/,
  );
  await bad(
    "ada",
    "identifyEmergency",
    { ...(await now(id)), patientId: other },
    /atención médica/,
  );

  const record = await good("dora", "clinicalRecord", { id: ids.elsa });
  assert.equal(record.records[0].emergencyId, id);
  assert.equal(record.emergencies[0].id, id);
  assert.equal(record.emergencies[0].triageList.length, 2);
  const { file } = await good("dora", "exportClinicalRecord", { id: ids.elsa });
  const encounter = JSON.parse(file).entry.find(
    ({ resource }: any) => resource.resourceType === "Encounter",
  ).resource;
  assert.equal(encounter.class.code, "EMER");

  await bad(
    "dora",
    "leaveClinicEmergency",
    { ...(await now(id)), ...leaving("referral", { state: "stable" }) },
    /obligatorios/,
  );
  await good("dora", "leaveClinicEmergency", {
    ...(await now(id)),
    ...leaving("home", { state: "stable", note: "Nota reservada", days: 2 }),
  });
  await bad("nora", "saveEmergencyTriage", { ...(await now(id)), ...triage(3) }, /ahora/);
  await bad("nora", "reopenClinicEmergency", await now(id), /rol/);
  const gone = (await board("ada", { left: true })).emergencies.find((x: any) => x.id === id);
  assert.equal(gone.leaving.to, "home");
  assert.equal(gone.leaving.note, "");
  await good("dora", "reopenClinicEmergency", await now(id));
  assert.equal((await read(id)).emergency.status, "care");
  await good("dora", "leaveClinicEmergency", {
    ...(await now(id)),
    ...leaving("home", { state: "stable" }),
  });
});

test("whoever left long ago is history, which asks a physician for a reason", async () => {
  const id = ids.first!;
  await sql`update clinic_emergency set left_at = ${Date.now() - 2 * DAY}::bigint where id = ${id}`;
  const asked = await bad("dario", "clinicEmergency", { id }, /motivo/);
  assert.equal(asked.asks.id, ids.elsa);
  const listed = async (who: string) =>
    (await board(who, { left: true })).emergencies.find((one: any) => one.id === id);
  assert.equal((await listed("dario")).closed, true);
  assert.equal((await listed("dario")).arrival.reason, null);
  assert.equal((await listed("dora")).closed, false);
  await bad("dora", "reopenClinicEmergency", await now(id), /más de un día/);
});

test("arrivals of these hours, and no other", async () => {
  const at = (arrivedAt: number) => ({ id: randomUUID(), orgId: "norte", arrivedAt, arrival });
  await bad("ada", "arriveAtEmergency", at(Date.now() + 10 * MINUTE), /todavía no llega/);
  await bad("ada", "arriveAtEmergency", at(Date.now() - DAY - MINUTE), /24 horas/);
  const late = await come({ arrivedAt: Date.now() - 30 * MINUTE });
  const dead = await come();
  // Whoever has died may have come so.
  await good("dora", "leaveClinicEmergency", {
    ...(await now(dead)),
    ...leaving("died", { note: "Llegó sin vida" }),
  });
  await good("ada", "leaveClinicEmergency", { ...(await now(late)), ...leaving("unseen") });
  const many = await Promise.all([1, 2, 3, 4].map(() => come()));
  const numbers = await sql<{ number: unknown }>`
    select number from clinic_emergency where org_id = 'norte' order by number`;
  assert.deepEqual(
    numbers.map((one) => Number(one.number)),
    numbers.map((_, index) => index + 1),
  );
  for (const id of many)
    await good("ada", "leaveClinicEmergency", { ...(await now(id)), ...leaving("mistake") });
});

test("whoever directs the centre sets its times, and sees nobody", async () => {
  await bad("nora", "triageScale", { orgId: "norte" }, /acceso/);
  const { scale } = await good("root", "triageScale", { orgId: "norte" });
  assert.deepEqual(scale.minutes, FIRST_SCALE.minutes);
  const next = { ...scale, minutes: [0, 15, 60, 120, 240] };
  await bad(
    "root",
    "saveTriageScale",
    { orgId: "norte", scale: { ...scale, minutes: [0, 90, 60, 120, 240] } },
    /minutos/,
  );
  await good("root", "saveTriageScale", { orgId: "norte", scale: next });
  await bad("root", "saveTriageScale", { orgId: "norte", scale: next }, /Otra persona/);
  assert.equal((await board()).scale.minutes[1], 15);
  const [{ message }] = (await sql`
    select message from audit_event where area = 'Emergencia'`) as [{ message: string }];
  assert.match(message, /15/);
});

test("joined to another, what they had in emergency goes with them, and comes back", async () => {
  const keep = await patient("Julia");
  const join = await patient("Julia María");
  const id = await come({ patientId: join });
  await good("ada", "pairAsk", { orgId: "norte", keepId: keep, joinId: join });
  const [asked] = (await good("pia", "pairList", { orgId: "norte", status: "asked" })).pairs;
  await good("pia", "pairJoin", { orgId: "norte", id: asked.id });
  const one = await read(id);
  assert.equal(one.emergency.patient.id, keep);
  assert.equal(one.emergency.arrival.reason, "Motivo inventado");
  await good("pia", "pairPart", { orgId: "norte", id: asked.id });
  assert.equal((await read(id)).emergency.patient.id, join);
});

test("the key of the installation changes, and what was written still opens", async () => {
  const { checkKey } = (await loadFunctions("key-check.ts")) as any;
  const id = await come();
  await checkKey(sql);
  process.env.GRAFIATRIS_ENCRYPTION_KEY_PREVIOUS = process.env.GRAFIATRIS_ENCRYPTION_KEY;
  process.env.GRAFIATRIS_ENCRYPTION_KEY = "another-key-only-for-these-tests-98765";
  assert.equal(await checkKey(sql), "rotated");
  delete process.env.GRAFIATRIS_ENCRYPTION_KEY_PREVIOUS;
  assert.equal((await read(id)).emergency.arrival.reason, "Motivo inventado");
});

const urgent = (more: Partial<Urgent> = {}): Urgent => ({
  noSigns: false,
  noHistory: false,
  trauma: "",
  injuries: [],
  ...more,
});
const happened = (more: object = {}) => ({
  place: "",
  address: "",
  kinds: [],
  breath: false,
  alcohol: "",
  note: "",
  ...more,
});
const clock = { day: (at: number) => partsIn(at, "America/Guayaquil").day, time: () => "10:00" };

test("what is said of an emergency has its limits", () => {
  const right = (one: Partial<Urgent>) => urgentRight(urgent(one), "2026-05-04");
  assert.ok(right({}));
  assert.ok(right({ event: happened({ day: "2026-05-04", time: "23:59" }) }));
  for (const wrong of [{ day: "2026-05-05" }, { day: "2026-02-30" }, { time: "24:00" }])
    assert.ok(!right({ event: happened(wrong) }), JSON.stringify(wrong));
  const pregnant = (numbers: object) =>
    right({ pregnancy: { numbers, answers: {}, texts: {}, note: "" } });
  assert.ok(pregnant({ weeks: 38.5, dilation: 0 }));
  assert.ok(!pregnant({ dilation: 11 }));
  assert.ok(!pregnant({ births: 1.5 }));
  // Their right is on the left of who looks at them, and on the right from behind.
  assert.ok(spotOf("hand-right", "front").x < 50 && spotOf("hand-right", "back").x > 50);
});

test("form 008 has each thing in its block", async () => {
  const patientId = randomUUID();
  await good("ada", "saveClinicPatient", {
    id: patientId,
    orgId: "norte",
    given: "Rosa Inés",
    family: "Ficticia Inventada",
    sex: "female",
    born: "1990-03-05",
    documents: [{ type: "national", number: card("rosa") }],
    contacts: [{ name: "Ana Nadie", relation: "Hermana", phone: "099", address: "Aquí" }],
    more: {
      family2: "Inventada",
      civil: "civil-02",
      insurance: "insurance-05",
      zone: "R",
      workplace: "Empresa inventada",
    },
    sure: true,
  });
  const id = await come({
    patientId,
    arrival: { way: "custody", broughtBy: "Un agente", source: "Su hermana", sentBy: "Otro sitio" },
  });
  await sort(id, 2, {
    take: take({ systolic: 90, diastolic: 60, pulse: 120, temperature: 36.5 }, { way: "armpit" }),
    glasgow: { eyes: 3, verbal: 4, motor: 6 },
    pupils: { right: "reactive", left: "slow" },
    refill: 2.5,
  });
  await bad("dora", "moveClinicEmergency", { ...(await now(id)), to: "observed" }, /ahora/);
  await good("dora", "moveClinicEmergency", { ...(await now(id)), to: "care" });
  await good("dora", "moveClinicEmergency", { ...(await now(id)), to: "observed" });
  await bad("dora", "moveClinicEmergency", { ...(await now(id)), to: "observed" }, /ahora/);
  const seen = await read(id, "dora");
  assert.ok(seen.emergency.observedAt);
  assert.equal(seen.emergency.status, "care");

  const input = care(patientId, { emergencyId: id });
  const diagnosis = input.data.diagnoses[0]!;
  const item = (kind: string, text: string) => ({ id: randomUUID(), kind, text, note: "" });
  const said = {
    ...input,
    background: {
      allergies: "none",
      add: [
        item("injury", "Fractura antigua"),
        item("childhood", "Nació antes de tiempo"),
        item("habit", "Ninguno raro"),
      ],
      end: [],
    },
    data: {
      ...input.data,
      takes: [
        take({ systolic: 110, diastolic: 70, pulse: 100, weight: 60, height: 160, waist: 80 }),
      ],
      exam: [
        { region: "chest", finding: "abnormal", note: "Dolor" },
        { region: "heart", finding: "normal", note: "" },
      ],
      diagnoses: [diagnosis, { ...diagnosis, name: "Otro", rank: "other", certainty: "proven" }],
      prescription: [
        {
          id: randomUUID(),
          medicine: "Jarabe inventado",
          dose: 5,
          unit: "ml",
          route: "mouth",
          every: "8h",
          days: 3,
          quantity: 1,
          note: "",
        },
      ],
      orders: [
        {
          id: randomUUID(),
          study: "image",
          test: "echo-abdomen",
          name: "Ecografía de abdomen",
          priority: "urgent",
          note: "",
        },
        { id: randomUUID(), study: "lab", name: "Algo raro", priority: "routine", note: "" },
      ],
      referrals: [
        { id: randomUUID(), kind: "inside", to: "Cirugía", reason: "Valorar" },
        { id: randomUUID(), kind: "out", to: "Otro centro", reason: "No hay cama" },
      ],
      urgent: urgent({
        coming: "unstable",
        cause: "trauma",
        trauma: "Examen inventado",
        event: happened({
          kinds: ["sting", "traffic"],
          day: "2026-01-02",
          breath: true,
          alcohol: "0,3",
        }),
        injuries: [
          { id: randomUUID(), kind: "closed", area: "forearm-left", side: "back", note: "Dolor" },
        ],
        pregnancy: {
          numbers: { weeks: 20, pregnancies: 2 },
          answers: { movement: true, bleeding: false },
          texts: { presentation: "Cefálica" },
          note: "",
        },
      }),
    },
  };
  // None of it is of another attention, nor may be of a day to come.
  await bad("dora", "saveCareRecord", { ...said, emergencyId: undefined }, /./);
  const late = structuredClone(said);
  late.data.urgent.event!.day = "2999-01-01";
  await bad("dora", "saveCareRecord", late, /fechas/);
  await good("dora", "saveCareRecord", said);

  const ask = async () => {
    const { source } = await good("dora", "careForm008", { id: said.id });
    return form008(source, clock);
  };
  const before = await ask();
  // Still there: what is not known yet is said to be missing.
  assert.deepEqual(before.leaving.marked, ["observation"]);
  assert.deepEqual(before.missing, ["leaving"]);
  await good("dora", "leaveClinicEmergency", {
    ...(await now(id)),
    ...leaving("back", {
      state: "stable",
      place: "Centro inventado",
      service: "Medicina",
      days: 2,
    }),
  });
  const form = await ask();
  assert.deepEqual(form.missing, []);
  assert.deepEqual(form.names, ["Ficticia", "Inventada", "Rosa", "Inés"]);
  const { admission } = form;
  assert.equal(admission.by, "ada");
  assert.equal(admission.had, true);
  assert.equal(admission.paper, "CC/CI");
  assert.equal(admission.civil, "CAS");
  assert.equal(admission.insurance, "IESS-C");
  assert.equal(admission.way, "other");
  assert.equal(admission.source, "Su hermana");
  assert.equal(admission.contact.name, "Ana Nadie");
  assert.equal(admission.ageUnit, "A");
  assert.equal(admission.priority, true);
  assert.equal(admission.groups, "Mujer embarazada");
  assert.equal(form.start.coming, "unstable");
  assert.deepEqual(form.event.kinds, ["traffic", "sting"]);
  // The way they came says it, when nobody said otherwise.
  assert.equal(form.event.custody, true);
  assert.equal(form.event.breath, true);
  assert.deepEqual(form.background.marked, [4, 5, 8]);
  assert.equal(form.background.lines[0], "1. No tiene alergias conocidas");
  // As it was first measured, whoever did it.
  assert.equal(form.signs.pressure, "90/60");
  assert.equal(form.signs.pulse, "120");
  assert.equal(form.signs.weight, "60");
  assert.deepEqual(
    [form.signs.eyes, form.signs.verbal, form.signs.motor, form.signs.right, form.signs.left],
    ["3", "4", "6", "Reactiva", "Lenta"],
  );
  assert.equal(form.signs.refill, "2.5");
  assert.deepEqual(form.exam.marked, ["10"]);
  assert.equal(form.trauma, "Examen inventado");
  assert.equal(form.pregnancy!.numbers.weeks, 20);
  assert.deepEqual(form.tests.marked, [11, 15, 16]);
  assert.deepEqual(
    [form.presumptive, form.definitive].map((list) => list.map(({ name }) => name)),
    [["Algo inventado"], ["Otro"]],
  );
  assert.equal(form.medicines[0]!.dose, "5 ml");
  assert.deepEqual(form.plan, ["Referencia a otro centro: Otro centro. No hay cama"]);
  assert.deepEqual(form.leaving.marked, ["observation", "alive", "stable", "back"]);
  assert.equal(form.leaving.place, "Centro inventado");
  assert.equal(form.leaving.days, "2");
  const { extra } = form;
  assert.equal(extra.zone, "Rural");
  assert.equal(extra.workplace, "Empresa inventada");
  assert.equal(extra.sentBy, "Otro sitio");
  assert.equal(extra.cause, "Trauma");
  assert.equal(extra.service, "Medicina");
  assert.equal(extra.takes[0]![1], "36.5 · Axilar");
  assert.match(extra.injuryLines[0]!, /^4\. Fractura cerrada: antebrazo izquierdo, por detrás/);

  await bad("dora", "careForm002", { id: said.id }, /emergencia/);
  await bad("nora", "careForm008", { id: said.id }, /rol|acceso|no está/);
  const other = care(patientId);
  await good("dora", "saveCareRecord", other);
  await bad("dora", "careForm008", { id: other.id }, /emergencia/);

  // To take away: in words, and told apart. All of their stay is as private as what is in it.
  const { file } = await good("dora", "exportClinicalRecord", { id: patientId });
  assert.match(file, /Accidente de tránsito; Picadura/);
  const visits = JSON.parse(file).entry.filter(
    ({ resource }: any) => resource.resourceType === "Encounter",
  );
  assert.deepEqual(visits.map(({ resource }: any) => Boolean(resource.meta.security)).sort(), [
    false,
    true,
    true,
  ]);
});

test("an attention written before any of it is still printed", async () => {
  const patientId = await patient("Antigua");
  const id = await come({ patientId });
  await good("dora", "moveClinicEmergency", { ...(await now(id)), to: "care" });
  const old = care(patientId, { emergencyId: id });
  await good("dora", "saveCareRecord", old);
  const { source } = await good("dora", "careForm008", { id: old.id });
  const form = form008(source, clock);
  assert.equal(form.pregnancy, undefined);
  assert.equal(form.start.coming, undefined);
  assert.equal(form.background.none, false);
  assert.deepEqual(form.extra.injuries, []);
  assert.ok(form.missing.includes("coming"));
  // Nothing says that they have one, so none is marked.
  assert.equal(form.admission.insurance, "");
});

test("a list of conditions is read from a table, or the line that is wrong is said", () => {
  const head = ["Nivel", "Diagrama", "Discriminador", "Explicación"];
  assert.deepEqual(
    conditionsIn([head, ["verde", "B", "Dos", ""], [""], ["II", "A", "Uno", "Porque sí"]]),
    {
      conditions: [
        { level: 2, group: "A", text: "Uno", note: "Porque sí" },
        { level: 4, group: "B", text: "Dos" },
      ],
    },
  );
  assert.deepEqual(conditionsIn([["a", "b"]]), { line: 1 });
  assert.deepEqual(conditionsIn([head, ["1", "", "Uno"], ["6", "", "Dos"]]), { line: 3 });
  assert.deepEqual(conditionsIn([head]), { line: 2 });
  // As many as the manual of Chone has, by level.
  assert.deepEqual(
    [1, 2, 3, 4, 5].map((level) => MSP_CONDITIONS.filter((one) => one.level === level).length),
    [61, 77, 23, 6, 4],
  );
});

test("with the list of the centre, the condition gives the level, and another is explained", async () => {
  await bad("nora", "saveTriageConditions", { orgId: "norte" }, /acceso/);
  await good("root", "saveTriageConditions", { orgId: "norte" });
  const { list } = await good("nora", "triageConditions", { orgId: "norte" });
  await bad("ada", "triageConditions", { orgId: "norte" }, /acceso/);
  assert.match(list.source, /5169/);
  const index = list.conditions.findIndex((one: any) => one.text === "Urticaria");
  const id = await come();
  const condition = { list: list.id, index };
  const send = async (level: Level, more: object = {}, why = "") =>
    ({ ...(await now(id)), ...triage(level, { why }), condition, ...more }) as const;
  await bad("nora", "saveEmergencyTriage", await send(2), /por qué/);
  await bad("nora", "saveEmergencyTriage", await send(3, { area: "Inventada" }), /área/);
  await good("nora", "saveEmergencyTriage", await send(3, { area: "Observación" }));
  await good("nora", "saveEmergencyTriage", await send(2, {}, "Empeora"));
  // Another list: what was chosen stays as it was, and the old one is not chosen from.
  await good("root", "saveTriageConditions", {
    orgId: "norte",
    own: {
      source: "Inventada",
      permission: "La de quien la inventó",
      conditions: [{ level: 4, group: "", text: "Otra" }],
    },
  });
  await bad("nora", "saveEmergencyTriage", await send(3), /cambió/);
  const { emergency, triages } = await read(id);
  assert.equal(emergency.area, "Observación");
  assert.equal(emergency.level, 2);
  assert.equal(triages[0].data.condition.text, "Urticaria");
  assert.equal(triages[0].data.condition.level, 3);
  const last = (await good("root", "triageConditions", { orgId: "norte" })).list;
  await good("root", "endTriageConditions", { orgId: "norte", id: last.id });
  await bad("root", "endTriageConditions", { orgId: "norte", id: last.id }, /uso/);
  assert.equal((await good("nora", "triageConditions", { orgId: "norte" })).list, null);
  await bad("nora", "saveEmergencyTriage", { ...(await send(3)), condition: undefined }, /por qué/);
  await bad("ada", "placeClinicEmergency", { ...(await now(id)), area: "" }, /rol/);
  await good("nora", "placeClinicEmergency", { ...(await now(id)), area: "Reanimación" });
  assert.equal(
    (await board("ada")).emergencies.find((one: any) => one.id === id).area,
    "Reanimación",
  );
});

test("the screen of the waiting room says numbers, and only with its key", async () => {
  const { answerScreen } = await loadFunctions("clinic/emergency-screen.ts");
  const ask = async (key: string) => {
    const answer = (await (answerScreen as any)(
      sql,
      new Request("http://x.test/api/sala", { headers: { authorization: `Bearer ${key}` } }),
    )) as Response;
    return { status: answer.status, text: await answer.text() };
  };
  await bad("nora", "makeEmergencyScreen", { orgId: "norte" }, /acceso/);
  const { key } = await good("root", "makeEmergencyScreen", { orgId: "norte" });
  const waits = await come({ patientId: ids.elsa, arrival: { label: "Chaqueta inventada" } });
  const sees = await come();
  await good("dora", "moveClinicEmergency", { ...(await now(sees)), to: "care" });
  const number = async (id: string) => (await read(id)).emergency.number;
  const { status, text } = await ask(key);
  assert.equal(status, 200);
  const said = JSON.parse(text);
  assert.ok(said.toTriage.includes(await number(waits)));
  assert.ok(said.called.includes(await number(sees)));
  assert.equal(said.levels, undefined);
  for (const hidden of ["Elsa", "Chaqueta", "Motivo", ids.elsa!, waits])
    assert.ok(!text.includes(hidden), hidden);
  assert.equal((await ask("sala_" + "a".repeat(43))).status, 401);
  // Another one shuts out the first, and closing it shuts out both.
  const other = (await good("root", "makeEmergencyScreen", { orgId: "norte" })).key;
  assert.equal((await ask(key)).status, 401);
  assert.equal((await ask(other)).status, 200);
  await turnPart("emergency", false);
  assert.equal((await ask(other)).status, 401);
  await turnPart("emergency", true);
  await good("root", "closeEmergencyScreen", { orgId: "norte" });
  assert.equal((await ask(other)).status, 401);
});

test("how the service goes is counted by level", () => {
  const row = (more: object) => ({
    level: 3 as Level,
    arrivedAt: 0,
    firstTriageAt: 5 * MINUTE,
    careAt: null,
    leftAt: null,
    observedAt: null,
    triages: 1,
    unseen: false,
    ...more,
  });
  const figures = figuresOf(
    [
      row({ careAt: 30 * MINUTE, leftAt: 100 * MINUTE }),
      row({ careAt: 90 * MINUTE, triages: 2 }),
      // They still wait: one is over their time, and the other is not.
      row({}),
      row({ arrivedAt: 150 * MINUTE, firstTriageAt: 155 * MINUTE }),
      row({ leftAt: 20 * MINUTE, unseen: true }),
      row({ level: 1, careAt: 2 * MINUTE }),
    ],
    FIRST_SCALE,
    160 * MINUTE,
  );
  const { 1: red, 3: yellow } = figures.levels;
  assert.deepEqual(yellow, { count: 4, median: 60, longest: 90, due: 3, inTime: 1 });
  assert.deepEqual([red.median, red.inTime], [2, null]);
  assert.deepEqual([figures.unseen, figures.again, figures.stay.median], [1, 1, 100]);
  assert.deepEqual([figures.triage.due, figures.triage.inTime], [6, 6]);
  assert.deepEqual([3, 10, 400, 1_000].map(toReview), [3, 10, 10, 20]);
});

test("triages are looked at again by another, who does not know whose they are", async () => {
  const data = { orgId: "norte", from: Date.now() - DAY, to: Date.now() + DAY };
  const direction = await good("root", "emergencyQuality", data);
  assert.equal(direction.reviews, false);
  assert.ok(direction.figures.arrivals > 0 && direction.audit.asked > 0);
  await bad("ada", "emergencyQuality", data, /acceso/);
  await bad("root", "nextTriageReview", data, /acceso/);
  // All of them are of Nora.
  assert.equal((await good("nora", "nextTriageReview", data)).next, null);
  const { next } = await good("dora", "nextTriageReview", data);
  assert.equal(next.triage.actor, "");
  assert.ok(!JSON.stringify(next).includes("Elsa"));
  const { id, level } = next.triage;
  const review = { triageId: id, level, complete: true, note: "" };
  await bad("nora", "saveTriageReview", review, /otra persona/);
  await bad("dora", "saveTriageReview", { ...review, complete: false }, /encontraste/);
  await good("dora", "saveTriageReview", review);
  await bad("dario", "saveTriageReview", review, /ya revisó/);
  const { audit } = await good("dora", "emergencyQuality", data);
  assert.deepEqual([audit.done, audit.same, audit.asked], [1, 1, direction.audit.asked]);
});

test("the triage and how they left go in what is exported", async () => {
  const who = await patient("Flora");
  const id = await come({ patientId: who, arrival: { way: "custody" } });
  await sort(id, 2, { glasgow: { eyes: 4, verbal: 4, motor: 6 } });
  await good("dora", "moveClinicEmergency", { ...(await now(id)), to: "care" });
  await good("dora", "saveCareRecord", care(who, { emergencyId: id }));
  await good("dora", "leaveClinicEmergency", {
    ...(await now(id)),
    ...leaving("referral", { state: "stable", place: "Hospital inventado" }),
  });
  const { file } = await good("dora", "exportClinicalRecord", { id: who });
  const all = JSON.parse(file).entry.map((one: any) => ({ ...one.resource, url: one.fullUrl }));
  const visits = all.filter((one: any) => one.resourceType === "Encounter");
  const stay = visits.find((one: any) => one.hospitalization);
  assert.match(stay.hospitalization.dischargeDisposition.text, /Hospital inventado/);
  assert.equal(stay.status, "finished");
  assert.equal(stay.meta.security[0].code, "R");
  assert.equal(visits.find((one: any) => one !== stay).partOf.reference, stay.url);
  const level = all.find((one: any) => one.valueCodeableConcept?.text === "Naranja (muy urgente)");
  assert.equal(level.code.coding[0].code, "11283-9");
  assert.equal(level.encounter.reference, stay.url);
  assert.equal(
    level.component.find((one: any) => one.code.text === "Glasgow").valueQuantity.value,
    14,
  );
  assert.ok(all.some((one: any) => one.code?.coding?.[0]?.code === "8867-4"));
});
