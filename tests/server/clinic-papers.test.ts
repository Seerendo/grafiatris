import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { readPatientData } from "../../src/domain/clinic.ts";
import { paperFault, tidyPaper, validCard, validTaxId } from "../../src/domain/clinic-papers.ts";
import { card, centres, closeDatabase, loadFunctions, person, sql } from "./server-functions.ts";

/** What other systems know somebody by: patients, professionals and centres. All of it invented. */

process.env.GRAFIATRIS_ENCRYPTION_KEY = "a-key-only-for-these-tests-0123456789";
type Functions = Record<string, (call?: any) => Promise<any>>;
let all: Functions;
const good = async (as: string, name: string, data: object = {}) => {
  const answer = await all[name]!({ as, data });
  assert.equal(answer.ok, true, answer.error);
  return answer;
};
const bad = async (as: string, name: string, data: object, said: RegExp) => {
  const answer = await all[name]!({ as, data });
  assert.equal(answer.ok, false, name);
  assert.match(answer.error, said);
};
const patient = (given: string, documents: object[], more: object = {}) => ({
  id: randomUUID(),
  orgId: "norte",
  given,
  family: "Inventada",
  sex: "female",
  born: null,
  sure: true,
  documents,
  ...more,
});
const save = (data: object) => good("ada", "saveClinicPatient", data);
const read = async (id: string) => (await good("ada", "clinicPatient", { id })).patient;
const recode = (id: string, code: string) =>
  sql`update clinic_catalog set code = ${code} where kind = 'document' and id = ${id}`;

before(async () => {
  all = {
    ...((await loadFunctions("accounts.functions.ts")) as Functions),
    ...((await loadFunctions("clinic.functions.ts")) as Functions),
    ...((await loadFunctions("clinic-catalog.functions.ts")) as Functions),
    ...((await loadFunctions("clinic-admission.functions.ts")) as Functions),
  };
  await centres({
    norte: { rosa: "director", ada: "registration", dora: "medicine" },
    sur: { eva: "director" },
  });
  await person("boss");
  await sql`insert into app_admin (user_id) values ('boss')`;
});
after(closeDatabase);

test("a card, a tax number and a code are what they say", () => {
  const right = card("uno");
  assert.equal(validCard(right), true);
  // Any other last digit, one digit less, and a province that is not there.
  for (let digit = 0; digit < 10; digit++)
    assert.equal(validCard(right.slice(0, 9) + digit), String(digit) === right[9]);
  for (const wrong of [right.slice(1), `${right}0`, `99${right.slice(2)}`, "abcdefghij", ""])
    assert.equal(validCard(wrong), false, wrong);
  assert.equal(validTaxId(`${right}001`), true);
  assert.equal(validTaxId(`${right}000`), false);
  assert.equal(validTaxId(right), false);
  assert.deepEqual(tidyPaper({ type: "passport", number: "ab-12 3", country: "CO" }), {
    type: "passport",
    number: "AB123",
    country: "CO",
  });
  const code = (number: string) => paperFault({ type: "provisional", number })?.field;
  assert.deepEqual(
    [code(randomUUID()), code("ABCDEFGHIJ1234567"), code("ABC")],
    [undefined, undefined, "number"],
  );
});

test("a card that is not one is not kept, and one that was there stays", async () => {
  const wrong = [{ type: "national", number: "1234567890" }];
  await bad("ada", "saveClinicPatient", patient("Uno", wrong), /cédula no es válida/);
  const spaced = card("dos").replace(/^(\d{5})/, "$1-");
  const { id } = await save(patient("Dos", [{ type: "national", number: spaced }]));
  assert.equal((await read(id)).documents[0].number, card("dos"));
  // Of before it was looked at.
  await recode("national", "OLD");
  const old = patient("Tres", wrong);
  await save(old);
  await recode("national", "NI");
  await save({ ...old, version: 1, phone: "555 0100" });
  const changed = [{ type: "national", number: "1234567891" }];
  await bad("ada", "saveClinicPatient", { ...old, version: 2, documents: changed }, /cédula/);
  const more = { repPaperType: "national", repPaper: "123", represented: "yes" };
  await bad("ada", "saveClinicPatient", patient("Cuatro", [], { unidentified: true, more }), /céd/);
});

test("a passport says its country, and two of them may have the same number", async () => {
  const of = (country?: string) => [{ type: "passport", number: "ab 123", country }];
  await bad("ada", "saveClinicPatient", patient("Cinco", of()), /país/);
  await assert.rejects(all.saveClinicPatient!({ as: "ada", data: patient("Cinco", of("XX")) }));
  await recode("passport", "OLD");
  const old = patient("Cinco", of());
  await save(old);
  await recode("passport", "PPN");
  // That one may be of Colombia or not: it is asked about, until somebody says.
  assert.equal((await save(patient("Seis", of("CO")))).taken, true);
  await save({ ...old, version: 1, documents: of("PE") });
  const other = await save(patient("Seis", of("CO")));
  assert.ok(other.id);
  assert.deepEqual((await read(other.id)).documents[0].number, "AB123");
  assert.equal((await save(patient("Siete", of("CO")))).taken, true);
});

test("whoever shows nothing has a code, and keeps it when they are named", async () => {
  const nobody = patient("", [], { family: "", unidentified: true });
  await save(nobody);
  const [made] = (await read(nobody.id)).documents;
  assert.equal(made.type, "provisional");
  assert.equal(paperFault(made), undefined);
  await bad(
    "ada",
    "saveClinicPatient",
    patient("Ocho", [{ type: "provisional", number: "ABC" }]),
    /17/,
  );
  const named = { ...nobody, version: 1, unidentified: false, given: "Ocho", family: "Inventada" };
  await save({
    ...named,
    documents: [
      { type: "provisional", number: made.number },
      { type: "national", number: card("ocho") },
    ],
  });
  assert.equal((await read(nobody.id)).documents[0].number, made.number);
});

test("a disability written by hand is one of the list, or stays as it was", async () => {
  const said = (disability: string) =>
    readPatientData(JSON.stringify({ contacts: [], more: { disability } })).more.disability;
  assert.deepEqual(
    ["Física", "VISUAL 40%", "discapacidad auditiva", "física y visual", "Otra cosa", ""].map(said),
    ["disability-01", "disability-04", "disability-03", "física y visual", "Otra cosa", ""],
  );
  const one = (disability: string) =>
    patient("Nueve", [{ type: "national", number: card("nueve") }], {
      more: { disabled: "yes", disability },
    });
  await bad("ada", "saveClinicPatient", one("Otra cosa"), /catálogo/);
  assert.ok((await save(one("disability-02"))).id);
});

test("a professional says who they are, and only the direction sees it", async () => {
  const doctor = (name: string, details: object) => ({
    orgId: "norte",
    kind: "professional",
    name,
    details: { hours: [], zone: "UTC", ...details },
  });
  const known = { card: card("dora"), licence: "INV-1", accountId: "dora" };
  await bad("rosa", "saveClinicCatalog", doctor("Dora", { card: "123" }), /cédula/);
  await bad("rosa", "saveClinicCatalog", doctor("Dora", { accountId: "eva" }), /equipo/);
  const { item } = await good("rosa", "saveClinicCatalog", doctor("Dora", known));
  await bad("rosa", "saveClinicCatalog", doctor("Otra", { accountId: "dora" }), /otro profes/);
  const seen = async (as: string) =>
    (await good(as, "clinicCatalog", { orgId: "norte", kinds: ["professional"] })).items[0].details;
  const { card: paper, licence, accountId } = await seen("rosa");
  assert.deepEqual({ card: paper, licence, accountId }, known);
  const hers = await seen("dora");
  assert.deepEqual(
    [hers.card, hers.licence, hers.accountId, hers.zone],
    [undefined, undefined, undefined, "UTC"],
  );
  // Whoever leaves the team is still who did what they did.
  await good("rosa", "staffRoles", { orgId: "norte", userId: "dora", roles: [] });
  await good("rosa", "saveClinicCatalog", { ...doctor("Dora", known), id: item.id });
});

test("a centre has its codes, and one code is of one centre", async () => {
  const taxId = `${card("centro")}001`;
  const codes = { healthCode: " 001 234 ", taxId };
  await bad("boss", "centreCreate", { name: "Mal", healthCode: "", taxId: "123" }, /RUC/);
  const { id } = await good("boss", "centreCreate", { name: "Con códigos", ...codes });
  const of = async (wanted: string) =>
    (await good("boss", "centreList")).centres.find((one: any) => one.id === wanted);
  assert.deepEqual([(await of(id)).healthCode, (await of(id)).taxId], ["001234", taxId]);
  await bad("boss", "centreCodes", { orgId: "norte", healthCode: "001234", taxId }, /otro centro/);
  await good("boss", "centreCodes", { orgId: "norte", healthCode: "", taxId });
  await good("boss", "centreCodes", { orgId: id, ...codes });
  await bad("rosa", "centreCodes", { orgId: "norte", healthCode: "9", taxId: "" }, /rol/);
  const branch = { orgId: "norte", name: "Anexo", healthCode: "77", taxId };
  assert.equal((await of((await good("rosa", "centreBranch", branch)).id)).healthCode, "77");
});

test("an urban parish is also one of the list of limits", async () => {
  const { parishOfLimits } = (await loadFunctions("clinic/ecuador-places.ts")) as any;
  assert.deepEqual(["010101", "010151", "071203", "170203"].map(parishOfLimits), [
    "010150",
    "010151",
    "071252",
    "170257",
  ]);
});
