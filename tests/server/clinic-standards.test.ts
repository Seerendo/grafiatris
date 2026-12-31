import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { CATALOGS, type CatalogKind } from "../../src/domain/clinic-agenda.ts";
import { documentCode } from "../../src/domain/clinic.ts";
import { hasStandard, standardOf, standardsOf } from "../../src/domain/clinic-standards.ts";
import { centres, closeDatabase, loadFunctions, sql } from "./server-functions.ts";

/** The codes of the catalogues of Salud, those of HL7 FHIR R4 (docs/DESIGN.md). */
process.env.GRAFIATRIS_ENCRYPTION_KEY = "a-key-only-for-these-tests-0123456789";

type Functions = Record<string, (call?: any) => Promise<any>>;
let clinic: Functions;
let start: typeof import("../../src/server/clinic/catalog-start.ts").CATALOG_START;
const startOf = (kind: CatalogKind) => start[kind]?.() ?? [];
const codes = async (org: string, kind: string) =>
  new Map(
    (
      await sql<{ id: string; code: string; active: boolean }>`
        select id, code, active from clinic_catalog where org_id = ${org} and kind = ${kind}`
    ).map((one) => [one.id, one]),
  );
const save = (data: object) =>
  clinic.saveClinicCatalog!({ as: "root", data: { orgId: "norte", ...data } });

before(async () => {
  clinic = (await loadFunctions("clinic-catalog.functions.ts")) as Functions;
  ({ CATALOG_START: start } = await import("../../src/server/clinic/catalog-start.ts"));
  await centres({ norte: { root: "director" }, sur: { root: "director" } });
});
after(closeDatabase);

test("what has a standard says which, and the rest never passes for one", () => {
  const own = Object.fromEntries(
    CATALOGS.filter(hasStandard).map((kind) => [
      kind,
      startOf(kind)
        .filter((one) => !standardOf(kind, one.code))
        .map((one) => one.name),
    ]),
  );
  assert.deepEqual(own, {
    visit: [],
    document: ["Carné de refugiado"],
    relation: [],
    civil: [],
    nationality: ["Árabe", "Coreana"],
    country: [],
    language: [],
    religion: ["Ninguna", "Deísmo"],
    place: ["Albergue", "Centro de acogida", "Calle"],
  });
  assert.deepEqual(standardOf("document", "NI"), {
    code: "NI",
    name: "National unique individual identifier",
    system: "http://terminology.hl7.org/CodeSystem/v2-0203",
    label: "HL7 v2-0203",
  });
  assert.equal(standardOf("nationality", "NI")?.name, "Nicaragua");
  assert.equal(standardOf("language", "es-EC")?.system, "urn:ietf:bcp:47");
  assert.equal(standardOf("ethnicity", "NI"), undefined);
  for (const kind of CATALOGS)
    for (const { code } of standardsOf(kind)) assert.equal(standardOf(kind, code)?.code, code);
});

test("two lines may be the same for a standard, and not among those of the institution", async () => {
  const again = await save({ kind: "civil", name: "Convive", code: "t" });
  assert.equal(again.item.code, "T");
  const mine = await save({ kind: "civil", name: "Otra cosa", code: "ZZ1" });
  assert.equal(mine.ok, true, mine.error);
  assert.match((await save({ kind: "civil", name: "Y otra", code: "zz1" })).error, /ese código/);
  // One made from its name does not say by chance what it is not.
  const made = await save({ kind: "relation", name: "Sib de prueba" });
  assert.equal(made.item.code, "SIB2");
});

test("a document registered before says the code it has now", () => {
  assert.equal(documentCode({ type: "national", number: "1", code: "CED" }), "NI");
  assert.equal(documentCode({ type: "passport", number: "1" }), "PPN");
  assert.equal(documentCode({ type: "other-one", number: "1", code: "CED" }), "CED");
});
