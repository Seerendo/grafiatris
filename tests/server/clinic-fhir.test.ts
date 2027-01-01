import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { after, before, test } from "node:test";
import {
  card,
  centres,
  closeDatabase,
  loadFunctions,
  partsOn,
  person,
  sql,
} from "./server-functions.ts";

/**
 * The record of a patient as a file of HL7 FHIR R4 (docs/DESIGN.md). Nobody is real. With
 * FHIR_OUT=folder the files are left there, for the validator of HL7 to read them.
 */

process.env.GRAFIATRIS_ENCRYPTION_KEY = "a-key-only-for-these-tests-0123456789";
type Functions = Record<string, (call?: any) => Promise<any>>;
let clinic: Functions;
let recordToFhir: (source: any) => { bundle: any; gaps: any };
const ids: Record<string, string> = {};
const BORN = "1950-03-05";
const NOW = Date.now();
const today = new Date(NOW).toISOString().slice(0, 10);

const good = async (who: string, name: string, data: object = {}) => {
  const answer = await clinic[name]!({ as: who, data });
  assert.equal(answer.ok, true, answer.error);
  return answer;
};
const put = async (kind: string, name: string, more: object = {}) =>
  (await good("root", "saveClinicCatalog", { orgId: "norte", kind, name, ...more })).item.id;
const leave = (name: string, bundle: unknown) => {
  if (process.env.FHIR_OUT)
    writeFileSync(`${process.env.FHIR_OUT}/${name}.json`, JSON.stringify(bundle, null, 2));
};
const of = (bundle: any, type: string): any[] =>
  bundle.entry.map((one: any) => one.resource).filter((one: any) => one.resourceType === type);
/** Everything that points to something of the file finds it there, and nothing is there twice. */
function whole(bundle: any) {
  const there = bundle.entry.map((one: any) => one.fullUrl);
  assert.equal(new Set(there).size, there.length);
  for (const [, to] of JSON.stringify(bundle).matchAll(/"reference":"([^"]+)"/g))
    assert.ok(there.includes(to), to);
}
const diagnosis = (code: string, name: string, more: object = {}) => ({
  code,
  name,
  rank: "main",
  certainty: "presumptive",
  turn: "first",
  aim: "illness",
  course: "acute",
  note: "",
  ...more,
});
const values = {
  sittingSystolic: 120,
  sittingDiastolic: 80,
  lyingSystolic: 118,
  lyingDiastolic: 78,
  temperature: 36.5,
  breaths: 16,
  pulse: 70,
  oxygen: 97,
  pain: 2,
  weight: 60.5,
  height: 160,
  waist: 80,
  arm: 28,
  calf: 33,
  glucose: 95,
  hemoglobin: 13.5,
};
const medicine = (every: string, more: object = {}) => ({
  id: randomUUID(),
  medicine: "Medicina inventada 500 mg",
  dose: 1,
  unit: "tableta",
  route: "mouth",
  every,
  days: 5,
  quantity: 15,
  note: "",
  ...more,
});
const care = (more: object = {}, data: object = {}) => ({
  id: randomUUID(),
  orgId: "norte",
  patientId: ids.elsa,
  done: true,
  start: NOW - 60_000,
  day: today,
  background: { allergies: "none", add: [], end: [] },
  ...more,
  data: {
    reason: {
      kind: null,
      turn: "first",
      text: "Motivo <inventado> & más",
      illness: "Una línea\nY otra",
      companion: "Nadie",
      relation: { id: "mother" },
    },
    takes: [],
    organs: [{ organ: "heart", note: "Nada que decir" }],
    exam: [{ region: "chest", finding: "normal", note: "" }],
    results: [],
    diagnoses: [diagnosis("B001", "x")],
    prescription: [],
    orders: [],
    referrals: [],
    advice: ["advice-01"],
    instructions: "Descansar",
    alarm: "Fiebre",
    back: 7,
    evolution: "",
    where: { outside: false },
    ...data,
  },
});
const take = async (who = "dora") => {
  const { file, gaps } = await good(who, "exportClinicalRecord", { id: ids.elsa });
  return { bundle: JSON.parse(file), gaps };
};

before(async () => {
  clinic = Object.assign(
    {},
    ...(await Promise.all(
      [
        "accounts",
        "clinic",
        "clinic-catalog",
        "clinic-admission",
        "clinic-nursing",
        "clinic-care",
        "clinic-reasons",
      ].map((one) => loadFunctions(`${one}.functions.ts`)),
    )),
  );
  recordToFhir = (await loadFunctions("clinic/fhir.ts")).recordToFhir as never;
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
  await person("jefa");
  await sql`insert into app_admin (user_id) values ('jefa')`;
  await partsOn("admission", "nursing", "care");
  await good("root", "loadClinicCodes", {
    system: "icd10",
    loadId: randomUUID(),
    file: "inventada.csv",
    codes: [
      { code: "B001", name: "Uno inventado" },
      { code: "F320", name: "Otro inventado" },
    ],
  });
  ids.elsa = randomUUID();
  await good("ada", "saveClinicPatient", {
    id: ids.elsa,
    orgId: "norte",
    given: "Elsa María",
    family: "Inventada Nadie",
    sex: "female",
    born: BORN,
    documents: [
      { type: "national", number: card("fhir1") },
      { type: "passport", number: "x-123 4", country: "CO" },
      { type: "refugee", number: "INV-1" },
      { type: "visa", number: "V-1" },
    ],
    phone: "0990000000",
    email: "nadie@x.test",
    address: "Calle Inventada",
    contacts: [{ name: "Otra Nadie", relation: "Madre", phone: "0980000000", address: "Allí" }],
    more: {
      family2: "Nadie",
      socialName: "Elsi",
      recordedSex: "female",
      identity: "woman",
      zone: "U",
      insuranceNumber: "AF-1",
      moving: "yes",
      dead: "yes",
      died: today,
      civil: "civil-02",
      nationality: "nationality-01",
      birthProvince: "province-17",
      birthCanton: "canton-1701",
      birthParish: "parish-170150",
      country: "country-EC",
      homeProvince: "province-17",
      homeCanton: "canton-1701",
      homeParish: "parish-170101",
      houseNumber: "N0-00",
      sideStreet: "Otra calle",
      ethnicity: "ethnicity-01",
      people: "people-01",
      kichwa: "kichwa-05",
      language: "language-06",
      insurance: "insurance-02",
      insurance2: "insurance-19",
      disabled: "yes",
      disability: "disability-04",
      disabilityPart: "45",
      // Kept from before, and no longer asked of them.
      birthPlace: "Lugar que ya no cuenta",
    },
    sure: true,
  });
  await good("dora", "saveAccessReason", {
    id: randomUUID(),
    orgId: "norte",
    patientId: ids.elsa,
    kind: "walkin",
    note: "",
  });
});
after(closeDatabase);

test("a record goes out whole, with the codes of the national guide", async () => {
  await good("jefa", "centreCodes", {
    orgId: "norte",
    healthCode: "INV001",
    taxId: `${card("ruc")}001`,
    entity: "rpis",
    type: "1-CSC",
    phone: "020000000",
    street: "Calle del centro",
    place: "170150",
  });
  const specialtyId = await put("specialty", "Especialidad inventada");
  await put("professional", "Dora Inventada", {
    details: {
      licence: "INV-77",
      card: card("dora"),
      accountId: "dora",
      specialtyId,
      given: "Dora",
      family: "Inventada",
      family2: "Nadie",
      sex: "female",
      degree: "Título inventado",
      degreeNumber: "INV-88",
    },
  });
  const add = (
    [
      [
        "allergy",
        "Alergia inventada",
        { allergen: "food", risk: "high", reaction: "Ronchas", severity: "severe", since: "2020" },
      ],
      ["problem", "Problema inventado", { code: "B001", severity: "mild", since: "2021-05" }],
      ["illness", "Enfermedad inventada", { code: "F320" }],
      ["surgery", "Cirugía inventada", { since: "2019-02-03" }],
      ["medicine", "Medicación inventada", { atc: "n02be01", since: "2022" }],
      ["habit", "Hábito inventado", {}],
      ["family", "Antecedente inventado", { code: "B001" }],
      ["reproductive", "Algo inventado", {}],
      ["other", "Otra cosa", {}],
      ["allergy", "Otra alergia", { allergen: "medication", severity: "mild" }],
      ["priority", "Mujer embarazada", { group: "embarazada" }],
    ] as const
  ).map(([kind, text, more]) => ({
    ...more,
    id: randomUUID(),
    kind,
    text,
    note: "Nota",
    ...(kind === "family" ? { relativeId: "mother" } : {}),
  }));
  await good(
    "dora",
    "saveCareRecord",
    care(
      { background: { blood: "O+", add, end: [] } },
      {
        takes: [{ id: randomUUID(), at: NOW - 50_000, values, awareness: "alert", air: "room" }],
        results: [
          { id: randomUUID(), study: "lab", name: "Prueba", day: "2026-12-01", text: "Normal" },
          { id: randomUUID(), study: "pathology", name: "Otra", day: "2026-12-01", text: "Nada" },
        ],
        diagnoses: [
          diagnosis("B001", "x", {
            rank: "other",
            certainty: "proven",
            severity: "moderate",
            since: "2026",
          }),
          diagnosis("F320", "x"),
        ],
        prescription: [
          medicine("8h", { atc: "N02BE01" }),
          medicine("needed", { days: null }),
          medicine("once"),
        ],
        orders: [
          { id: randomUUID(), study: "image", name: "Radiografía", priority: "urgent", note: "" },
        ],
        referrals: [{ id: randomUUID(), kind: "out", to: "Otro centro", reason: "Un motivo" }],
      },
    ),
  );
  await good(
    "dora",
    "saveCareRecord",
    care({
      background: {
        add: [],
        end: add.slice(3, 4).map(({ id }) => ({ id, why: "Error" })),
      },
    }),
  );
  const procedure = await put("procedure", "Curación inventada");
  await good("nora", "saveNursingRecord", {
    id: randomUUID(),
    orgId: "norte",
    patientId: ids.elsa,
    reason: "procedure",
    start: NOW - 40_000,
    day: today,
    background: { add: [], end: [] },
    data: {
      takes: [],
      advice: [],
      delivery: null,
      procedures: [
        { id: procedure, note: "Sin novedad", supplies: [{ name: "Gasa", quantity: 2 }] },
      ],
      where: { outside: false },
    },
  });
  const { bundle, gaps } = await take();
  leave("whole", bundle);
  whole(bundle);
  assert.deepEqual(gaps, {
    paper: false,
    centres: [],
    professionals: ["nora"],
    diagnoses: 0,
    allergies: 0,
  });

  const [patient] = of(bundle, "Patient");
  const systems = patient.identifier.map((one: any) => one.system);
  assert.ok(systems.includes("http://hl7.org/fhir/sid/passport-COL"));
  assert.ok(systems.some((one: string) => one?.endsWith("/sid/cedula")));
  assert.equal(patient.address[0]._district.extension[0].valueCoding.code, "170150");
  assert.ok(!JSON.stringify(bundle).includes("Lugar que ya no cuenta"));
  const [official, social] = patient.name;
  assert.deepEqual(
    official._family.extension.map((one: any) => one.valueString),
    ["Inventada", "Nadie"],
  );
  assert.deepEqual([social.use, social.given], ["usual", ["Elsi"]]);
  assert.equal(patient.deceasedDateTime, today);
  const groups = patient.extension
    .filter((one: any) => one.url.endsWith("/grupo-prioritario"))
    .map((one: any) => one.valueCoding.code);
  assert.deepEqual(groups.sort(), [
    "adulto-mayor",
    "discapacidad",
    "embarazada",
    "movilidad-humana",
  ]);
  const [allergy] = of(bundle, "AllergyIntolerance");
  assert.deepEqual([allergy.category, allergy.criticality], [["food"], "high"]);
  assert.equal(allergy.onsetDateTime, "2020");
  assert.ok(of(bundle, "Condition").every((one) => one.meta.profile));
  assert.equal(
    of(bundle, "MedicationStatement")[0].medicationCodeableConcept.coding[0].code,
    "N02BE01",
  );
  const [centre] = of(bundle, "Organization");
  assert.equal(centre.address[0].state, "Pichincha");
  assert.equal(of(bundle, "PractitionerRole")[0].specialty[0].text, "Especialidad inventada");
  // Their own card is not for whoever reads the record.
  const [professional] = of(bundle, "Practitioner");
  assert.deepEqual(
    professional.identifier.map((one: any) => one.value),
    ["INV-77"],
  );
  assert.ok(!JSON.stringify(bundle).includes(card("dora")));
  assert.equal(professional.name[0].family, "Inventada Nadie");
  assert.equal(professional.qualification[0].identifier[0].value, "INV-88");
  // One of mental health marks its attention, and not the other one.
  const visits = of(bundle, "Encounter");
  assert.equal(visits.filter((one) => one.meta.security).length, 1);
  const codes = of(bundle, "Condition").flatMap((one) => one.code.coding ?? []);
  assert.ok(codes.some((one: any) => one.code === "F32.0"));
  // What is written is not markup.
  const note = JSON.stringify(of(bundle, "Composition"));
  assert.ok(note.includes("&lt;inventado&gt; &amp; más") && note.includes("línea<br/>Y otra"));
  // What they had no longer is, with its why.
  assert.equal(of(bundle, "Procedure")[0].status, "entered-in-error");

  // Another time, the same things are the same ones.
  const again = (await take()).bundle;
  const names = (one: any) => one.entry.map((each: any) => each.fullUrl).sort();
  assert.deepEqual(names(again), names(bundle));
});

test("it is for whoever may read it, with a reason, and each time is written", async () => {
  const no = async (who: string, said: RegExp) => {
    const answer = await clinic.exportClinicalRecord!({ as: who, data: { id: ids.elsa } });
    assert.equal(answer.ok, false);
    assert.equal(answer.file, undefined);
    assert.match(answer.error, said);
  };
  for (const who of ["ada", "nora", "root", "pia"]) await no(who, /rol/);
  await no("eva", /no está|acceso/);
  await no("dario", /motivo/);
  const times = async () =>
    (await sql`select 1 from clinic_access where action = 'export' and actor_id = 'dora'`).length;
  const before = await times();
  await take();
  await take();
  assert.equal(await times(), before + 2);
  assert.equal(
    (await sql`select 1 from clinic_access where action = 'export' and actor_id <> 'dora'`).length,
    0,
  );
});

test("more than what the screen shows goes out", async () => {
  const [one] = await sql<{ id: string }>`select id from clinic_care limit 1`;
  const { records } = await good("dora", "clinicalRecord", { id: ids.elsa });
  const source = records.find((each: any) => each.id === one!.id);
  for (let times = 0; times < 101; times++)
    await good("dora", "saveCareRecord", {
      ...care({ background: { add: [], end: [] } }),
      start: source.start,
    });
  assert.equal((await good("dora", "clinicalRecord", { id: ids.elsa })).records.length, 100);
  assert.equal(of((await take()).bundle, "Encounter").length, 104);
});

test("of what is not known it says so, and nothing is made up", () => {
  const named = { id: "x", name: "Algo inventado" };
  const provisional = randomUUID();
  const base = {
    patient: {
      id: randomUUID(),
      unidentified: true,
      given: "",
      family: "",
      sex: "transfemale",
      born: null,
      bornAbout: false,
      documents: [{ type: "provisional", code: "PI", number: provisional }],
      phone: "",
      email: "",
      address: "",
      contacts: [],
      more: {},
      number: 7,
      version: 1,
      createdAt: NOW,
      updatedAt: NOW,
    },
    // Of before what an allergy is to, and the code of a problem, were asked.
    background: {
      allergies: null,
      blood: null,
      items: ["allergy", "problem"].map((kind) => ({
        id: randomUUID(),
        kind,
        text: "De antes",
        note: "",
        actor: "Eva",
        at: NOW,
      })),
    },
    records: [
      {
        ...care().data,
      },
    ].map((data) => ({
      id: randomUUID(),
      orgId: "sur",
      centre: "Sur",
      appointmentId: null,
      emergencyId: null,
      status: "done",
      start: NOW - 60_000,
      end: NOW,
      actor: "Eva",
      mine: false,
      version: 1,
      data: {
        ...data,
        reason: { ...data.reason, relation: null, kind: null },
        advice: [],
        takes: [{ id: randomUUID(), at: NOW, values: { systolic: 120 }, missing: "No quiso" }],
        diagnoses: [diagnosis("", "Sin código")],
        where: { outside: true, place: { id: "place-08", name: "Por teléfono o a distancia" } },
      },
    })),
    nursing: [
      {
        id: randomUUID(),
        orgId: "sur",
        centre: "Sur",
        appointmentId: null,
        reason: "contraceptive",
        start: NOW - 60_000,
        end: NOW,
        actor: "Nora",
        version: 1,
        data: {
          takes: [],
          advice: [named],
          delivery: { ...named, number: 1, quantity: 3, note: "" },
          procedures: [{ ...named, note: "", supplies: [{ name: "Gasa", quantity: 2 }] }],
          where: { outside: true, place: { id: "place-01", name: "Domicilio" } },
        },
      },
    ],
    institution: { id: "sur", name: "Sur" },
    centres: [
      {
        id: "sur",
        name: "Sur",
        healthCode: null,
        taxId: null,
        entity: "",
        type: "",
        phone: "",
        street: "",
        place: "",
      },
    ],
    professionals: new Map(),
    visits: new Map(),
    catalog: [],
    at: NOW,
  };
  const { bundle, gaps } = recordToFhir(base);
  leave("unknown", bundle);
  whole(bundle);
  assert.deepEqual(gaps, {
    paper: false,
    centres: ["Sur"],
    professionals: ["Eva", "Nora"],
    diagnoses: 2,
    allergies: 1,
  });
  const [patient] = of(bundle, "Patient");
  assert.equal(patient.birthDate, undefined);
  assert.equal(patient._birthDate.extension[0].valueCode, "unknown");
  assert.equal(patient.meta.security[0].code, "R");
  assert.equal(of(bundle, "Organization").length + of(bundle, "Practitioner").length, 0);
  assert.equal(of(bundle, "Condition")[0].meta?.profile, undefined);
  assert.deepEqual(
    of(bundle, "Encounter").map((one) => one.class.code),
    ["VR", "HH"],
  );

  const only = (more: object) =>
    of(
      recordToFhir({
        ...base,
        records: [],
        nursing: [],
        patient: { ...base.patient, unidentified: false, given: "Solo", ...more },
      }).bundle,
      "Patient",
    )[0];
  // Worked out from an age: the year is known, and not the day.
  const about = only({ born: "1980-01-01", bornAbout: true, documents: [] });
  assert.equal(about.birthDate, "1980");
  assert.ok(about.name[0]._family && about.name[0].given);
  // One of before that is not right is not passed off as a card, nor a passport of nobody.
  const old = only({
    documents: [
      { type: "national", code: "NI", number: "123" },
      { type: "passport", code: "PPN", number: "A1" },
    ],
  });
  leave("old", {
    resourceType: "Bundle",
    type: "collection",
    entry: [{ fullUrl: `urn:uuid:${old.id}`, resource: old }],
  });
  assert.ok(old.identifier.slice(0, 2).every((one: any) => !one.system && !one.type.coding));
});
