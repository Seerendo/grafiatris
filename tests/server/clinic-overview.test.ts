import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { addDays, momentIn, partsIn } from "../../src/domain/clinic-agenda.ts";
import { inMonths, periodOf, topOf } from "../../src/domain/clinic-overview.ts";
import {
  card,
  centres,
  closeDatabase,
  loadFunctions,
  partsOn,
  person,
  sql,
  turnPart,
} from "./server-functions.ts";

/**
 * Panel general (docs/DESIGN.md): how many and never who, of one centre, for whoever directs it.
 * Root directs `norte` and `norte-uno`, Ada registers in both. Nobody here is a real person.
 */
process.env.GRAFIATRIS_ENCRYPTION_KEY = "a-key-only-for-these-tests-0123456789";
const ZONE = "America/Guayaquil";
type Functions = Record<string, (call?: any) => Promise<any>>;
let all: Functions;
const good = async (as: string, name: string, data: object = {}) => {
  const answer = await all[name]!({ as, data });
  assert.equal(answer.ok, true, answer.error);
  return answer;
};
const read = (period: string, more: object = {}, as = "root") =>
  all.centreOverview!({ as, data: { orgId: "norte", period, zone: ZONE, ...more } });
const today = partsIn(Date.now(), ZONE).day;
const start = (day: string) => momentIn(day, 0, ZONE);

before(async () => {
  all = Object.assign(
    {},
    ...(await Promise.all(
      ["clinic-overview", "clinic-admission", "clinic-catalog", "accounts"].map((one) =>
        loadFunctions(`${one}.functions.ts`),
      ),
    )),
  );
  await centres({
    norte: { root: "director", ada: "registration", dora: "medicine", nora: "nursing" },
    "norte-uno<norte": { root: "director", ada: "registration" },
    sur: { eva: "director" },
  });
  await person("boss");
  await sql`insert into app_admin (user_id) values ('boss')`;
  await partsOn("admission", "appointments", "care", "nursing", "emergency");
});
after(closeDatabase);

test("each period, and the same part of the one before", () => {
  const days = (id: any, day: string) => {
    const { from, end, before, starts } = periodOf(id, day);
    return [from, end, before.from, before.end, starts.length];
  };
  const d = "2027-03-31";
  assert.deepEqual(days("today", d), [d, "2027-04-01", "2027-03-30", d, 1]);
  assert.deepEqual(days("week", d), ["2027-03-25", "2027-04-01", "2027-03-18", "2027-03-25", 7]);
  // February has no 31st: all of it, and not a day of March twice.
  assert.deepEqual(days("month", d), ["2027-03-01", "2027-04-01", "2027-02-01", "2027-03-01", 31]);
  assert.deepEqual(days("last", d), ["2027-02-01", "2027-03-01", "2027-01-01", "2027-02-01", 28]);
  assert.deepEqual(days("year", d), ["2026-04-01", "2027-04-01", "2025-04-01", "2026-04-01", 12]);
  assert.equal(inMonths("2028-02-29", -12), "2027-02-28");
  assert.deepEqual([0, 3, 9, 11, 21, 99, 100, 101].map(topOf), [2, 4, 10, 20, 40, 100, 100, 200]);
});

test("only for whoever is given it, in their centre", async () => {
  for (const who of ["ada", "dora", "nora", "eva", "boss"])
    assert.equal((await read("days", {}, who)).ok, false, who);
  assert.equal((await read("days", { zone: "Nowhere" })).ok, false);
  const said = await read("days");
  assert.equal(said.ok, true, said.error);
  assert.deepEqual([said.appointments.total, said.care.total, said.emergency.total], [0, 0, 0]);
  // It may be given to another role.
  const keys = ["clinic.study", "clinic.overview"];
  await good("root", "roleSave", { orgId: "norte", id: "research", keys });
  await person("ines");
  await good("root", "staffRoles", { orgId: "norte", userId: "ines", roles: ["research"] });
  assert.equal((await read("days", {}, "ines")).ok, true);
});

test("it counts each thing where and when it was", async () => {
  const ids = [randomUUID(), randomUUID(), randomUUID()];
  const register = (id: string, orgId: string, given: string) =>
    good("ada", "saveClinicPatient", {
      id,
      orgId,
      given,
      family: "Inventada",
      sex: "unknown",
      born: null,
      documents: [{ type: "national", number: card(given) }],
      sure: true,
    });
  await register(ids[0]!, "norte", "Elsa Ficticia");
  await register(ids[1]!, "norte", "Nemo Ficticio");
  // A patient of the institution, registered in its other centre.
  await register(ids[2]!, "norte-uno", "Otilia Supuesta");
  const put = async (kind: string, name: string) =>
    (await good("root", "saveClinicCatalog", { orgId: "norte", kind, name })).item.id;
  const medicine = await put("service", "Medicina");
  const food = await put("service", "Nutrición");
  const who = await put("professional", "Nadie Inventado");
  const book = (day: string, status: string, service = medicine) => sql`
    insert into clinic_appointment (id, org_id, patient_id, service_id, professional_id, starts_at,
      minutes, status, created_at)
    values (${randomUUID()}, 'norte', ${ids[0]}, ${service}, ${who}, ${start(day)}::bigint, 30,
      ${status}, 1)`;
  // The first minute of a day there is the day before in no place.
  const yesterday = addDays(today, -1);
  await book(today, "fulfilled");
  await book(yesterday, "fulfilled");
  await book(yesterday, "noshow");
  await book(yesterday, "booked", food);
  await book(addDays(today, -6), "cancelled");
  await book(addDays(today, -7), "fulfilled");
  await book(addDays(today, 1), "booked");
  const attend = (day: string, patient: string, status = "done", org = "norte") => sql`
    insert into clinic_care (id, org_id, patient_id, status, started_at, ended_at, data, actor_id,
      actor_name, created_at)
    values (${randomUUID()}, ${org}, ${patient}, ${status}, ${start(day)}::bigint,
      ${start(day)}::bigint, '', 'dora', 'dora', 1)`;
  await attend(today, ids[0]!);
  await attend(yesterday, ids[0]!);
  await attend(today, ids[1]!);
  await attend(today, ids[1]!, "draft");
  await attend(today, ids[1]!, "done", "norte-uno");

  const week = await read("week");
  assert.deepEqual(week.appointments.columns, [1, 0, 0, 0, 0, 3, 1]);
  assert.deepEqual([week.appointments.total, week.appointments.before], [5, 1]);
  assert.deepEqual(week.appointments.outcomes, {
    fulfilled: 2,
    arrived: 0,
    noshow: 1,
    cancelled: 1,
    open: 1,
    ahead: 0,
  });
  assert.deepEqual(week.appointments.services, [
    { name: "Medicina", total: 4, noshow: 1, expected: 3 },
    { name: "Nutrición", total: 1, noshow: 0, expected: 0 },
  ]);
  assert.deepEqual(week.care.columns, [0, 0, 0, 0, 0, 1, 2]);
  assert.equal(week.care.people, 2);
  assert.deepEqual([week.patients.total, week.patients.columns.at(-1)], [2, 2]);
  assert.equal((await read("week", { orgId: "norte-uno" })).patients.total, 1);
  const year = await read("year");
  assert.equal(year.appointments.columns.length, 12);
  assert.equal(year.appointments.total, 6);

  // Of nobody: no name nor number of anybody goes out.
  const text = JSON.stringify([week, year]);
  for (const said of [...ids, "Elsa", "Inventada", "Nadie", "dora"])
    assert.equal(text.includes(said), false, said);
  // What is off is not there, instead of being none.
  await turnPart("care", false);
  assert.equal((await read("week")).care, null);
  await turnPart("care", true);
});
