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
  assert.equal(scaleRight({ minutes: [0, 60, 10, 120, 240], triage: 10 }), false);
  assert.equal(scaleRight({ minutes: [0, 10, 60, 120], triage: 10 }), false);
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
  await assert.rejects(async () =>
    clinic.saveEmergencyTriage!({
      as: "nora",
      data: { ...(await now(id)), ...triage(3, { why: " " }) },
    }),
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
