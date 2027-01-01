import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import {
  ageOn,
  patientTerms,
  readPatientData,
  searchTerms,
  validBirth,
} from "../../src/domain/clinic.ts";
import { surnames } from "../../src/domain/clinic-fields.ts";
import {
  card,
  centres,
  closeDatabase,
  loadFunctions,
  person,
  sql,
  turnPart,
} from "./server-functions.ts";

/**
 * Salud and Admisión (docs/DESIGN.md). `norte` has `norte-uno` below it, one institution;
 * `sur` is another. Ada is at the desk of `norte`, Uno at that of `norte-uno`, Leo only looks,
 * Eva is of `sur`, and Nil has no permission. Nobody here is a real person.
 */

const KEY = "a-key-only-for-these-tests-0123456789";
process.env.GRAFIATRIS_ENCRYPTION_KEY = KEY;

type Functions = Record<string, (call?: any) => Promise<any>>;
let clinic: Functions;
let crypto: typeof import("../../src/server/crypto.ts");
let keyCheck: typeof import("../../src/server/key-check.ts");
let elsa: string;

const as = async (who: string, name: string, data: object = {}) => clinic[name]!({ as: who, data });
const good = async (who: string, name: string, data: object = {}) => {
  const answer = await as(who, name, data);
  assert.equal(answer.ok, true, answer.error);
  return answer;
};
const bad = async (who: string, name: string, data: object, said: RegExp) => {
  const answer = await as(who, name, data);
  assert.equal(answer.ok, false);
  assert.match(answer.error, said);
};
/** The same card, as somebody may write it. */
const dashed = `${card("elsa").slice(0, 9)}-${card("elsa")[9]}`;
const patient = (more: object = {}) => ({
  id: randomUUID(),
  orgId: "norte",
  given: "Elsa Ficticia",
  family: "Inventada Peña",
  sex: "female",
  born: "1984-03-05",
  documents: [{ type: "national", number: dashed }],
  ...more,
});
const find = async (query: string, who = "ada", orgId = "norte") =>
  (await good(who, "clinicPatients", { orgId, query })).patients.map(
    (one: { given: string }) => one.given,
  );
const accesses = (id: string) =>
  sql<{ action: string; actor_id: string }>`
    select action, actor_id from clinic_access where patient_id = ${id} order by seq`;

before(async () => {
  clinic = {
    ...((await loadFunctions("clinic.functions.ts")) as Functions),
    ...((await loadFunctions("clinic-catalog.functions.ts")) as Functions),
    ...((await loadFunctions("clinic-admission.functions.ts")) as Functions),
  };
  crypto = (await loadFunctions("crypto.ts")) as never;
  keyCheck = (await loadFunctions("key-check.ts")) as never;
  // Root directs, and is no nurse nor physician: whoever runs the installation is nowhere here.
  await centres({
    norte: {
      root: "director",
      ada: "registration",
      leo: "privacy",
      dora: "medicine",
      nora: "nursing",
    },
    "norte-uno<norte": { root: "director", uno: "registration" },
    sur: { root: "director", eva: "registration" },
    vacia: { root: "director" },
  });
  await person("nil");
  await person("boss");
  await sql`insert into app_admin (user_id) values ('boss')`;
});
after(closeDatabase);

test("each one is in their centres, and whoever runs the installation in none", async () => {
  const reach = async (who: string) => (await good(who, "clinicReach")).centres;
  const [norte, ...more] = await reach("ada");
  assert.deepEqual([norte.id, norte.institution, more.length], ["norte", "norte", 0]);
  assert.ok(norte.keys.includes("clinic.register") && !norte.keys.includes("clinic.nurse"));
  assert.equal((await reach("uno"))[0].institution, "norte");
  assert.equal((await reach("root")).length, 4);
  await turnPart("admission", false);
  assert.equal((await reach("ada"))[0].keys.includes("clinic.register"), false);
  await bad("ada", "saveClinicPatient", patient(), /desactivada/);
  await turnPart("admission", true);
  for (const who of ["nil", "boss"]) await bad(who, "clinicReach", {}, /ningún centro/);
});

test("two surnames are told apart, and who was written before is not split", () => {
  const of = (family: string, family2?: string) =>
    surnames({ family, more: family2 === undefined ? {} : { family2 } });
  assert.deepEqual(of("De la Nada Inventada", "Inventada"), ["De la Nada", "Inventada"]);
  assert.deepEqual(of("Nada Inventada"), ["Nada Inventada", ""]);
  // Of other surnames, or the only one.
  assert.deepEqual(of("Nada Inventada", "Otra"), ["Nada Inventada", ""]);
  assert.deepEqual(of("Inventada", "Inventada"), ["Inventada", ""]);
});

test("ages, dates of birth, and what is searched", () => {
  assert.deepEqual(ageOn("2026-12-01", "2026-12-30"), { count: 29, unit: "d" });
  assert.deepEqual(ageOn("2025-03-31", "2026-12-30"), { count: 20, unit: "m" });
  assert.deepEqual(ageOn("1990-12-31", "2026-12-30"), { count: 35, unit: "y" });
  for (const born of ["2026-02-30", "2999-01-01", "1800-01-01", "05/03/1984"])
    assert.equal(validBirth(born, "2026-12-30"), false, born);
  assert.deepEqual(searchTerms("Peñá 010-2 05/03/1984"), ["b:1984-03-05", "n:pena", "n:0102"]);
  assert.equal(searchTerms(" a "), null);
  const terms = patientTerms({ more: {}, ...patient() } as never);
  for (const term of searchTerms(`elsa inven ${dashed} 1984-03-05`)!)
    assert.ok(terms.includes(term), term);
});

test("a patient is registered once, with the next number", async () => {
  const data = patient();
  elsa = (await good("ada", "saveClinicPatient", data)).id;
  assert.equal((await good("ada", "saveClinicPatient", data)).id, elsa, "sent twice");
  const { patient: seen } = await good("leo", "clinicPatient", { id: elsa });
  assert.deepEqual([seen.number, seen.version, seen.family], [1, 1, "Inventada Peña"]);
  await bad("leo", "saveClinicPatient", patient(), /rol/);
  await bad("eva", "saveClinicPatient", patient(), /acceso/);
  await assert.rejects(as("ada", "saveClinicPatient", patient({ family: "" })));
  await assert.rejects(as("ada", "saveClinicPatient", patient({ born: "2999-01-01" })));
});

test("the same document is the same patient; one who looks alike is asked about", async () => {
  // Another centre of the same institution, and the document written in another way.
  const same = patient({
    orgId: "norte-uno",
    given: "Otra",
    documents: [{ type: "national", number: card("elsa") }],
    sure: true,
  });
  const answer = await good("uno", "saveClinicPatient", same);
  assert.deepEqual([answer.id, answer.taken, answer.similar[0].id], ["", true, elsa]);
  const twin = patient({
    given: "ELSA ficticia",
    family: "Inventada",
    born: null,
    documents: [{ type: "visa", number: "77" }],
  });
  const asked = await good("ada", "saveClinicPatient", twin);
  assert.deepEqual([asked.id, asked.taken, asked.similar.length], ["", false, 1]);
  const day = patient({
    given: "Elsa",
    family: "Distinta",
    documents: [{ type: "visa", number: "78" }],
  });
  assert.equal((await good("ada", "saveClinicPatient", day)).similar.length, 1, "same birthday");
  const sure = await good("ada", "saveClinicPatient", { ...twin, given: "Berta", sure: true });
  assert.ok(sure.id);
  const [{ n }] = (await sql`select count(*)::int as n from clinic_patient`) as [{ n: number }];
  assert.equal(n, 2);
  await bad("ada", "saveClinicPatient", patient({ documents: [] }), /obligatorios/);
  // In another institution it is another patient.
  assert.ok((await good("eva", "saveClinicPatient", patient({ orgId: "sur" }))).id);
});

test("found by name, document, date of birth and number, and only in their institution", async () => {
  for (const query of ["elsa", "pena inv", "PEÑA", dashed.slice(0, 6), dashed, "05/03/1984", "1"])
    assert.deepEqual(await find(query), ["Elsa Ficticia"], query);
  assert.deepEqual((await find("inventada")).sort(), ["Berta", "Elsa Ficticia"]);
  assert.deepEqual(await find("lsa"), []);
  assert.deepEqual(await find("elsa", "uno", "norte-uno"), ["Elsa Ficticia"]);
  await bad("eva", "clinicPatients", { orgId: "norte", query: "elsa" }, /acceso/);
  await bad("eva", "clinicPatient", { id: elsa }, /no está/);
  await bad("ada", "clinicPatient", { id: "nobody" }, /no está/);
});

test("a change keeps what there was, and two at once do not tread on each other", async () => {
  const data = patient({ id: elsa, version: 1, phone: "555 0100", given: "Elisa" });
  await good("ada", "saveClinicPatient", data);
  await bad("ada", "saveClinicPatient", data, /Otra persona/);
  assert.deepEqual(await find("elsa"), []);
  assert.deepEqual(await find("elisa"), ["Elisa"]);
  const versions = await sql`select version from clinic_patient_version where patient_id = ${elsa}`;
  assert.equal(versions.length, 2);
  await bad("ada", "saveClinicPatient", patient({ version: 1 }), /no está/);
});

test("somebody nobody knows is registered too, and later named", async () => {
  const data = patient({ unidentified: true, given: "", family: "", born: null, documents: [] });
  await good("ada", "saveClinicPatient", data);
  // They turn out to be called as somebody who is there: it is asked, and nothing is changed yet.
  const asked = await good("ada", "saveClinicPatient", {
    ...data,
    version: 1,
    unidentified: false,
    documents: [{ type: "passport", number: "N3M0", country: "CO" }],
    given: "Elisa",
    family: "Inventada",
  });
  assert.deepEqual([asked.id, asked.taken, asked.similar.length > 0], ["", false, true]);
  assert.equal((await good("ada", "clinicPatient", { id: data.id })).patient.version, 1);
  await good("ada", "saveClinicPatient", {
    ...data,
    version: 1,
    unidentified: false,
    documents: [{ type: "passport", number: "N3M0", country: "CO" }],
    given: "Nemo",
    family: "Supuesto",
  });
  assert.deepEqual(await find("nemo"), ["Nemo"]);
});

test("the catalogues come when they are asked for, and what is taken out stays where it was", async () => {
  const items = async (...kinds: string[]) =>
    (await good("uno", "clinicCatalog", { orgId: "norte-uno", kinds })).items;
  const written = async () =>
    (await sql<{ kind: string }>`select distinct kind from clinic_catalog order by kind`).map(
      (one) => one.kind,
    );
  assert.equal((await written()).includes("profession"), false, "nothing before it is needed");
  assert.equal((await items("profession")).length, 66);
  assert.ok((await written()).includes("profession") && !(await written()).includes("religion"));
  assert.equal((await items("province")).length, 24);
  assert.ok((await items("country")).some((one: any) => one.name === "Ecuador"));
  const put = (data: object) => good("root", "saveClinicCatalog", { orgId: "norte", ...data });
  const canton = async (name: string, parentId: string) =>
    (await put({ kind: "canton", name, details: { parentId } })).item;
  // The official ones: all the cantons, and only the parishes of those that are chosen.
  const cantons = await items("canton");
  assert.equal(cantons.length, 223);
  const cuenca = cantons.find((one: any) => one.code === "0101");
  assert.deepEqual([cuenca.name, cuenca.details.parentId], ["Cuenca", "province-01"]);
  const parishes = (
    await good("uno", "clinicCatalog", {
      orgId: "norte-uno",
      kinds: ["parish"],
      cantons: [cuenca.id],
    })
  ).items;
  assert.ok(parishes.length > 20 && parishes.length < 60);
  assert.ok(parishes.every((one: any) => one.details.parentId === cuenca.id));
  assert.equal((await items("parish")).length, 1285);
  const quito = await canton("Cantón Inventado", "province-17");
  const same = await canton("Cantón Inventado", "province-01");
  assert.notEqual(quito.code, same.code, "of another province it may be called the same");
  const again = { orgId: "norte", kind: "canton", name: "Cantón Inventado" };
  await bad("root", "saveClinicCatalog", again, /de cuál/);
  await bad(
    "root",
    "saveClinicCatalog",
    { ...again, details: { parentId: "province-17" } },
    /ese nombre/,
  );

  const data = patient({
    documents: [{ type: "national", number: card("CAT-1") }],
    given: "Rosa",
    family: "Catalogada",
    born: "1990-01-01",
    more: { civil: "civil-02", birthProvince: "province-17", birthCanton: quito.id },
    contacts: [{ name: "Alguien", relation: "Madre", phone: "1", address: "" }, { name: "" }],
  });
  const { id } = await good("ada", "saveClinicPatient", data);
  await put({ ...quito, active: false });
  const { patient: seen } = await good("ada", "clinicPatient", { id });
  assert.deepEqual([seen.more.birthCanton, seen.contacts.length], [quito.id, 1]);
  const gone = (await items("canton")).find((one: any) => one.id === quito.id);
  assert.deepEqual([gone.active, gone.name], [false, "Cantón Inventado"]);
  // It is still theirs when something else is changed.
  await good("ada", "saveClinicPatient", { ...data, version: 1, given: "Rosalía" });
  await put({ ...quito, active: true });
  await bad(
    "ada",
    "saveClinicPatient",
    { ...data, version: 2, more: { civil: "province-17" } },
    /catálogo/,
  );
  await assert.rejects(as("ada", "saveClinicPatient", { ...data, more: { nada: "1" } }));
  await bad(
    "ada",
    "saveClinicPatient",
    { ...data, version: 2, more: { siblingOrder: "x" } },
    /Revisa/,
  );
});

test("an institution says what it asks for, and who is there already stays as they are", async () => {
  const ask = (required: string[]) =>
    good("root", "saveClinicRequired", { orgId: "norte", required });
  await bad("ada", "saveClinicRequired", { orgId: "norte", required: [] }, /rol/);
  await assert.rejects(as("root", "saveClinicRequired", { orgId: "norte", required: ["given"] }));
  const one = (more: object = {}) =>
    patient({
      given: "Obdulia",
      family: "Obligada",
      born: "1970-01-01",
      documents: [{ type: "national", number: card("OBL-1") }],
      ...more,
    });
  const before = one();
  const { id } = await good("ada", "saveClinicPatient", before);
  await ask(["civil", "contacts", "birthPlace", "repGiven"]);
  // The other centre of the institution has the same rule, and another institution its own.
  assert.deepEqual((await good("uno", "clinicCatalog", { orgId: "norte-uno" })).required, [
    "civil",
    "birthPlace",
    "repGiven",
    "contacts",
  ]);
  assert.deepEqual((await good("eva", "clinicCatalog", { orgId: "sur" })).required, []);
  assert.equal((await good("ada", "clinicPatient", { id })).patient.given, "Obdulia");
  const change = { ...before, version: 1, phone: "2" };
  await bad("ada", "saveClinicPatient", change, /obligatorios/);
  // What makes no sense for them is not asked: they are of the country, and not a child.
  const whole = {
    ...change,
    more: { civil: "civil-01" },
    contacts: [{ name: "Alguien", relation: "Madre" }],
  };
  await good("ada", "saveClinicPatient", whole);
  await bad(
    "ada",
    "saveClinicPatient",
    { ...whole, version: 2, born: "2025-01-01" },
    /obligatorios/,
  );
  // Nothing is asked of whoever nobody knows.
  await good("ada", "saveClinicPatient", {
    ...one({ id: randomUUID(), unidentified: true, given: "", family: "", documents: [] }),
  });
  await ask([]);
  await good("ada", "saveClinicPatient", { ...change, version: 2 });
  await bad("ada", "saveClinicPatient", one({ id: randomUUID(), documents: [] }), /obligatorios/);
});

test("what was written before there were tabs is read as it is now", () => {
  const read = readPatientData(
    JSON.stringify({ given: "A", contactName: "B", contactRelation: "Madre", contactPhone: "" }),
  );
  assert.deepEqual(read.contacts, [{ name: "B", relation: "Madre", phone: "", address: "" }]);
  assert.deepEqual([read.more, "contactName" in read], [{}, false]);
});

test("everybody is a person, and a patient is one with a number", async () => {
  const somebody = (more: object = {}) =>
    patient({
      given: "Paula",
      family: "Persona",
      born: null,
      documents: [],
      person: true,
      ...more,
    });
  const paula = somebody();
  await bad("leo", "saveClinicPatient", paula, /rol/);
  await good("ada", "saveClinicPatient", paula);
  const read = async (id = paula.id) => (await good("ada", "clinicPatient", { id })).patient;
  assert.equal((await read()).number, null);
  const listed = async (people: boolean) =>
    (await good("ada", "clinicPatients", { orgId: "norte", query: "paula", people })).patients
      .length;
  assert.deepEqual([await listed(false), await listed(true)], [0, 1]);
  await bad(
    "ada",
    "saveClinicPatient",
    somebody({ id: randomUUID(), unidentified: true }),
    /Revisa/,
  );
  // To be a patient they have to show who they are, and they are given the next number.
  const enrols = { ...paula, version: 1, person: false };
  await bad("ada", "saveClinicPatient", enrols, /obligatorios/);
  const documents = [{ type: "national", number: card("PAULA-1") }];
  await good("ada", "saveClinicPatient", { ...enrols, documents });
  const { number } = await read();
  assert.ok(number > 1);
  assert.equal(await listed(false), 1);
  assert.equal((await accesses(paula.id)).at(-2)!.action, "create");
  // The form of a person takes nothing away from whoever is a patient already.
  await good("ada", "saveClinicPatient", { ...paula, documents, version: 2 });
  assert.equal((await read()).number, number);
  await bad("ada", "saveClinicPatient", { ...paula, version: 3 }, /obligatorios/);
  // A patient that is registered at once is somebody of Personas too.
  const people = await good("ada", "clinicPatients", {
    orgId: "norte",
    query: "elisa",
    people: true,
  });
  assert.equal(people.patients.length, 1);
  const numbers = async (order: string) =>
    (await good("ada", "clinicPatients", { orgId: "norte", order })).patients.map(
      (one: any) => one.number,
    );
  const up = await numbers("number");
  assert.deepEqual(
    up,
    [...up].sort((one, other) => one - other),
  );
  assert.deepEqual(await numbers("-number"), [...up].reverse());
  await assert.rejects(numbers("data"));
});

test("the family are persons, nobody is above themselves, and only ids go to the graph", async () => {
  const relative = async (given: string, more: object = {}) => {
    const one = patient({
      given,
      family: "Parentela",
      born: null,
      documents: [],
      person: true,
      sure: true,
      more,
    });
    await good("ada", "saveClinicPatient", one);
    return one;
  };
  await sql`delete from clinic_graph_queue`;
  const abuela = await relative("Abuela");
  const madre = await relative("Madre", { mother: abuela.id });
  const hija = await relative("Hija", { mother: madre.id });
  const seen = await good("ada", "clinicPatient", { id: hija.id });
  assert.deepEqual(seen.kin, [{ id: madre.id, number: null, name: "Madre Parentela" }]);
  const change = (one: any, more: object, version = 1) => ({ ...one, more, version });
  const own = change(abuela, { mother: abuela.id });
  await bad("ada", "saveClinicPatient", own, /Elige a alguien/);
  await bad("ada", "saveClinicPatient", change(abuela, { mother: hija.id }), /antepasado/);
  await bad("ada", "saveClinicPatient", change(abuela, { mother: "Una tal" }), /Elige a alguien/);
  const [stranger] = await sql<{ id: string }>`
    select id from clinic_patient where org_id = 'sur' limit 1`;
  await bad(
    "ada",
    "saveClinicPatient",
    change(abuela, { mother: stranger!.id }),
    /Elige a alguien/,
  );
  const kin = await sql`select person_id, kind, relative_id from clinic_kin order by kind`;
  assert.equal(kin.length, 2);
  const queued = await sql<{ person_id: string }>`select person_id from clinic_graph_queue`;
  assert.deepEqual(
    queued.map((one) => one.person_id),
    [madre.id, hija.id],
  );
  // Taking it away is written again too, and the same twice is not.
  await good("ada", "saveClinicPatient", change(hija, { mother: madre.id }));
  assert.equal((await sql`select 1 from clinic_graph_queue`).length, 2);
  await good("ada", "saveClinicPatient", change(hija, {}, 2));
  assert.equal((await sql`select 1 from clinic_graph_queue`).length, 3);
  assert.deepEqual((await good("ada", "clinicPatient", { id: hija.id })).kin, []);
});

test("the official lists: the direction brings them, everybody of a centre reads them", async () => {
  const load = (codes: object[], more: object = {}) => ({
    system: "icd10",
    loadId: randomUUID(),
    codes,
    file: "lista-oficial.csv",
    ...more,
  });
  const read = async (query = "", more: object = {}) =>
    good("leo", "clinicCodes", { system: "icd10", query, ...more });
  assert.deepEqual([(await read()).codes, (await read()).source], [[], null]);
  const first = load([
    { code: "X00", name: "Categoría inventada" },
    { code: "X00.1", name: "Dólor inventado de prueba" },
  ]);
  await bad("ada", "loadClinicCodes", first, /dirección/);
  await bad("root", "loadClinicCodes", load([{ code: "nada", name: "x" }]), /no es de esa/);
  await bad("root", "loadClinicCodes", load([]), /no es de esa/);
  const loadId = randomUUID();
  await good("root", "loadClinicCodes", {
    ...first,
    loadId,
    codes: [first.codes[0]],
    file: undefined,
  });
  await good("root", "loadClinicCodes", { ...first, loadId, codes: [first.codes[1]] });
  const { codes, source, loads } = await read("dolor PRUEBA");
  assert.deepEqual(codes, [{ code: "X001", name: "Dólor inventado de prueba" }]);
  assert.deepEqual([source.file, source.codes, loads], ["lista-oficial.csv", 2, false]);
  assert.equal((await read("x00.1")).codes.length, 1);
  assert.equal((await good("root", "clinicCodes", { system: "loinc" })).codes.length, 0);
  // What the next file does not have is not offered any more.
  await good("root", "loadClinicCodes", load([{ code: "X00", name: "Otro nombre" }]));
  assert.deepEqual((await read()).codes, [{ code: "X00", name: "Otro nombre" }]);
  await bad("nil", "clinicCodes", { system: "icd10" }, /permiso|acceso|rol/);
});

test("who saw a patient is written, shown to whoever supervises, and stays", async () => {
  const before = (await accesses(elsa)).length;
  await good("leo", "clinicPatient", { id: elsa });
  const log = await accesses(elsa);
  assert.deepEqual([log.length, log.at(-1)], [before + 1, { action: "open", actor_id: "leo" }]);
  await bad("ada", "clinicAccesses", { id: elsa }, /rol/);
  const shown = (await good("leo", "clinicAccesses", { id: elsa })).accesses;
  // Looking at it is written too, once in a while.
  await good("leo", "clinicAccesses", { id: elsa });
  assert.deepEqual(
    shown.slice(0, 2).map((one: any) => [one.action, one.actor, one.centre]),
    [
      ["accesses", "leo", "norte"],
      ["open", "leo", "norte"],
    ],
  );
  assert.equal((await accesses(elsa)).filter((one) => one.action === "accesses").length, 1);
  for (const table of ["clinic_access", "clinic_patient_version"])
    for (const text of [`delete from ${table}`, `update ${table} set at = 0`])
      await assert.rejects(sql.query(text), /only added to/);
});

test("who saw a patient in a list or a search is written of each one, once in a while", async () => {
  await person("lia");
  await sql`insert into app_org_member (org_id, user_id, role_id) values
    ('norte', 'lia', 'registration')`;
  const { patients } = await good("lia", "clinicPatients", { orgId: "norte" });
  assert.ok(patients.length > 1);
  const seenBy = async (id: string) =>
    (await accesses(id)).filter((one) => one.actor_id === "lia").map((one) => one.action);
  for (const { id } of patients) assert.deepEqual(await seenBy(id), ["list"]);
  await good("lia", "clinicPatients", { orgId: "norte" });
  await find("elisa", "lia");
  await find("elisa", "lia");
  assert.deepEqual(await seenBy(elsa), ["list", "search"]);
  const shown = (await good("leo", "clinicAccesses", { id: elsa, listed: true })).accesses;
  assert.ok(shown.some((one: any) => one.action === "list" && one.actor === "lia"));
});

test("those of a list do not hide who opened a patient", async () => {
  await sql`insert into clinic_access (org_id, patient_id, action, actor_id, actor_name, at)
    select 'norte', ${elsa}, 'list', 'ada', 'ada', 0 from generate_series(1, 150)`;
  const shown = (await good("leo", "clinicAccesses", { id: elsa })).accesses;
  assert.ok(shown.some((one: any) => one.action === "open"));
  assert.ok(shown.every((one: any) => !["list", "search"].includes(one.action)));
  // They are all there, a page at a time.
  const all = (await accesses(elsa)).filter((one) => ["list", "search"].includes(one.action));
  const seqs = new Set<number>();
  let before: number | undefined;
  for (let more = true; more;) {
    const page = await good("leo", "clinicAccesses", { id: elsa, listed: true, before });
    for (const one of page.accesses) seqs.add(one.seq);
    before = page.accesses.at(-1).seq;
    more = page.more;
  }
  assert.ok(all.length > 150);
  assert.equal(seqs.size, all.length);
});

test("a list does not bring what it has no column for", async () => {
  const id = randomUUID();
  const said = { address: "Calle inventada", more: { landmark: "Lugar inventado" } };
  const given = patient({
    id,
    given: "Lista",
    documents: [{ type: "visa", number: "L1" }],
    ...said,
  });
  await good("ada", "saveClinicPatient", { ...given, sure: true });
  assert.equal(
    (await good("ada", "clinicPatient", { id })).patient.more.landmark,
    "Lugar inventado",
  );
  const [one] = (await good("ada", "clinicPatients", { orgId: "norte", query: "lista" })).patients;
  assert.deepEqual([one.id, one.more], [id, {}]);
  // One who looks alike is only told apart.
  const again = { ...given, id: randomUUID() };
  const { similar } = await good("ada", "saveClinicPatient", again);
  assert.deepEqual([similar[0].id, similar[0].address, similar[0].more], [id, "", {}]);
});

test("nothing of a patient is in the database as it is, nor in the activity", async () => {
  const rows = await sql<{ name: string }>`
    select tablename as name from pg_tables where schemaname = 'public'`;
  for (const { name } of rows) {
    const [{ all }] = (await sql.query(
      `select coalesce(string_agg(t::text, ' '), '') as all from "${name}" t`,
    )) as [{ all: string }];
    for (const secret of [
      "Inventada",
      "inventada",
      "Elisa",
      "Nemo",
      "Paula",
      "Parentela",
      "1984-03-05",
      "555 0100",
      dashed,
      card("elsa"),
    ])
      assert.equal(all.includes(secret), false, `${secret} in ${name}`);
  }
});

test("the key of the installation changes, and the patients still open and are found", async () => {
  assert.equal(await keyCheck.checkKey(sql), "ok");
  try {
    process.env.GRAFIATRIS_ENCRYPTION_KEY_PREVIOUS = KEY;
    process.env.GRAFIATRIS_ENCRYPTION_KEY = "another-key-only-for-these-tests-0123456789";
    assert.equal(await keyCheck.checkKey(sql), "rotated");
    delete process.env.GRAFIATRIS_ENCRYPTION_KEY_PREVIOUS;
    assert.deepEqual(await find("elisa"), ["Elisa"]);
  } finally {
    delete process.env.GRAFIATRIS_ENCRYPTION_KEY_PREVIOUS;
  }
  // Neither the one of these data nor the one before: nothing is opened, and nothing is written.
  const right = process.env.GRAFIATRIS_ENCRYPTION_KEY;
  process.env.GRAFIATRIS_ENCRYPTION_KEY = "a-third-key-only-for-these-tests-0123456789";
  assert.equal(await keyCheck.checkKey(sql), "mismatch");
  await bad("ada", "clinicPatients", { orgId: "norte" }, /clave de cifrado/);
  assert.throws(() => crypto.encrypt("x"));
  process.env.GRAFIATRIS_ENCRYPTION_KEY = right;
  assert.equal(await keyCheck.checkKey(sql), "ok");
});

test("without Admisión the patients are there", async () => {
  await turnPart("admission", false);
  await good("ada", "clinicPatient", { id: elsa });
  await bad("ada", "saveClinicPatient", patient(), /desactivada/);
  await turnPart("admission", true);
});

test("neither a centre with patients nor whoever saw them is deleted", async () => {
  await assert.rejects(sql`delete from app_org where id = 'norte'`);
  await assert.rejects(sql`delete from "user" where id = 'leo'`);
});

test("whoever attends gives a record to who has none, and changes nobody who has one", async () => {
  await turnPart("admission", false);
  const off = (await good("dora", "clinicReach")).centres[0].keys;
  assert.equal(off.includes("clinic.enrol"), false);
  await turnPart("admission", true);
  const data = patient({
    given: "Nueva",
    family: "Sincita",
    born: "1971-01-02",
    documents: [{ type: "national", number: card("77") }],
  });
  const { id } = await good("dora", "saveClinicPatient", data);
  await bad("dora", "saveClinicPatient", { ...data, version: 1, given: "Otra" }, /rol/);
  await bad("dora", "saveClinicPatient", patient({ orgId: "sur" }), /acceso/);
  const other = patient({ given: "Distinta", family: "Llegada", born: "1951-01-02" });
  other.documents = [{ type: "national", number: card("79") }];
  await good("nora", "saveClinicPatient", other);
  await bad("nora", "saveClinicPatient", { ...other, version: 1, given: "Otra" }, /rol/);
  // Who is only a person is given one too, but is not changed as a person.
  const body = patient({ given: "Persona", family: "Sola", born: "1961-01-02", person: true });
  body.documents = [{ type: "national", number: card("78") }];
  const one = (await good("ada", "saveClinicPatient", body)).id;
  await bad("dora", "saveClinicPatient", { ...body, version: 1 }, /rol/);
  await good("dora", "saveClinicPatient", { ...body, person: false, version: 1 });
  for (const made of [id, one])
    assert.ok((await good("dora", "clinicPatient", { id: made })).patient.number > 1);
});
