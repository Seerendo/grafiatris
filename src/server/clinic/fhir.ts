import { createHash } from "node:crypto";
import { documentCode, documentName, type Patient, type PatientDocument } from "@/domain/clinic";
import type { CatalogDetails, CatalogItem, CatalogKind } from "@/domain/clinic-agenda";
import {
  AIM_NAMES,
  CERTAINTY_NAMES,
  COURSE_NAMES,
  EVERY_NAMES,
  FINDING_NAMES,
  ORGAN_NAMES,
  RANK_NAMES,
  REFERRAL_NAMES,
  REGION_NAMES,
  ROUTE_NAMES,
  SEVERITY_NAMES,
  STUDY_NAMES,
  TURN_NAMES,
  type Background,
  type BackgroundItem,
  type CareRecord,
  type Every,
  type Prescribed,
  type Severity,
} from "@/domain/clinic-care";
import { shownCode } from "@/domain/clinic-codes";
import { IDENTITIES, PATIENT_FIELDS, saidOf, surnames } from "@/domain/clinic-fields";
import {
  AIR_NAMES,
  AWARENESS_NAMES,
  POSITION_NAMES,
  REASON_NAMES,
  VITALS,
  WAY_NAMES,
  type NursingPlace,
  type NursingRecord,
  type Take,
  type VitalId,
} from "@/domain/clinic-nursing";
import { isCard, isPassport, PROVISIONAL, validCard } from "@/domain/clinic-papers";
import { priorityGroups } from "@/domain/clinic-priority";
import { longCountry, standardOf } from "@/domain/clinic-standards";
import { CAUSE_NAMES, COMING_NAMES, isDelicate, urgentText } from "@/domain/clinic-urgent";
import { TYPES, type CentreDetails } from "@/domain/centres";
import {
  AIRWAY_NAMES,
  ARRIVAL_NAMES,
  BREATHING_NAMES,
  CIRCULATION_NAMES,
  glasgowOf,
  LEAVING_NAMES,
  LEVEL_COLORS,
  LEVEL_NAMES,
  PUPIL_NAMES,
  STATE_NAMES,
  type Level,
} from "@/domain/clinic-emergency";
import type { EmergencyRecord } from "./emergency";
import { parishOfLimits, placeName } from "./ecuador-places";

/**
 * The clinical record of a patient in HL7 FHIR R4, by the draft of the national guide of Ecuador
 * (EC Core 0.3.0, HL7 Ecuador, CC-BY-4.0). What has no code is said with its words, and never with
 * the nearest code; what is not known is said not to be (docs/DESIGN.md).
 */

export const EC = "https://hl7ecuador.org/fhir/ig/core";
const HL7 = "http://terminology.hl7.org/CodeSystem";
const CORE = "http://hl7.org/fhir/StructureDefinition";
const UCUM = "http://unitsofmeasure.org";

type Json = Record<string, unknown>;
type Resource = Json & { resourceType: string; id: string };
export type FhirCentre = {
  id: string;
  name: string;
  healthCode: string | null;
  taxId: string | null;
} & CentreDetails;
export type FhirProfessional = Pick<
  CatalogDetails,
  "card" | "licence" | "given" | "family" | "family2" | "sex" | "degree" | "degreeNumber"
> & { name: string; specialty?: string };
/** What the appointment of an attention says of where and for what it was. */
export type FhirVisit = { room?: { id: string; name: string }; service?: string };
export type FhirSource = {
  patient: Patient;
  background: Background;
  records: readonly CareRecord[];
  nursing: readonly NursingRecord[];
  /** Each time they came to emergency. */
  emergencies?: readonly EmergencyRecord[];
  institution: { id: string; name: string };
  centres: readonly FhirCentre[];
  /** Who did each attention, by the id of that. */
  professionals: ReadonlyMap<string, FhirProfessional>;
  /** Of those that had an appointment, by their id. */
  visits: ReadonlyMap<string, FhirVisit>;
  /** The lines of the catalogues that the patient was described with. */
  catalog: readonly CatalogItem[];
  at: number;
};
/** What another system will not find in it, for whoever exports it to know. */
export type FhirGaps = {
  /** The patient has no document that others know them by. */
  paper: boolean;
  centres: string[];
  professionals: string[];
  /** How many diagnoses have no code. */
  diagnoses: number;
  /** How many allergies do not say what they are to. */
  allergies: number;
};

/** The same for the same thing each time, so whoever receives it twice knows it is one. */
export function uuidOf(...parts: readonly string[]): string {
  const hash = createHash("sha1")
    .update(`grafiatris:${parts.join(":")}`)
    .digest();
  hash[6] = (hash[6]! & 0x0f) | 0x50;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const text = hash.toString("hex");
  return [
    text.slice(0, 8),
    text.slice(8, 12),
    text.slice(12, 16),
    text.slice(16, 20),
    text.slice(20, 32),
  ].join("-");
}

const profile = (id: string) => `${EC}/StructureDefinition/${id}`;
const extension = (id: string, value: Json) => ({ url: profile(id), ...value });
const national = (system: string, code: string) => ({
  valueCoding: { system: `${EC}/CodeSystem/${system}`, code },
});
const coded = (system: string, code: string, text?: string) => ({
  coding: [{ system: system.includes(":") ? system : `${HL7}/${system}`, code }],
  ...(text ? { text } : {}),
});
/** In the words of SNOMED CT that FHIR takes for how bad something is. */
const HOW_BAD: Record<Severity, string> = {
  mild: "255604002",
  moderate: "6736007",
  severe: "24484000",
};
const severityOf = (one?: Severity) =>
  one && { severity: coded("http://snomed.info/sct", HOW_BAD[one], SEVERITY_NAMES[one]) };
const illness = (code: string, text: string) =>
  coded("http://hl7.org/fhir/sid/icd-10", shownCode("icd10", code), text);
const medicine = (text: string, atc?: string) =>
  atc ? coded("http://www.whocc.no/atc", atc, text) : { text };
const ABSENT = {
  extension: [{ url: `${CORE}/data-absent-reason`, valueCode: "unknown" }],
};
const RESTRICTED = [{ system: `${HL7}/v3-Confidentiality`, code: "R" }];
const instant = (at: number) => new Date(at).toISOString();
const noted = (...said: readonly (string | undefined)[]) => {
  const text = said.filter(Boolean).join(". ");
  return text ? { note: [{ text }] } : {};
};
const same = (id: string) => ({ system: "urn:ietf:rfc:3986", value: `urn:uuid:${id}` });

/** Nothing empty goes out: FHIR has no empty text, list or object. */
function clean(value: unknown): unknown {
  if (Array.isArray(value)) {
    const all = value.map(clean).filter((one) => one !== undefined);
    return all.length ? all : undefined;
  }
  if (value && typeof value === "object") {
    const all = Object.entries(value)
      .map(([key, one]) => [key, clean(one)] as const)
      .filter(([, one]) => one !== undefined);
    return all.length ? Object.fromEntries(all) : undefined;
  }
  // Nor blanks around it, nor what is not written nor read.
  const said = typeof value === "string" ? value.replace(/[^\P{Cc}\t\n\r]/gu, "").trim() : value;
  return said === "" || said === null ? undefined : said;
}

/** Those the guide asks to be marked: mental health, HIV and violence, by their code of ICD-10. */
const SENSITIVE = /^(F|B2[0-4]|Z21|R75|Z114|Z206|Z717|O987|T74|X[6-9]|Y0|Y87[01]|Z04[45]|Z61[4-6])/;

/* ───────── Who ───────── */

/** The guide also looks at the third digit, and refuses some cards that are right here. */
const cardOfGuide = (number: string) => validCard(number) && /^..[0-5]/.test(number);
const cardPaper = (value: string) => ({
  type: {
    coding: [
      { system: `${HL7}/v2-0203`, code: "NI" },
      { system: `${EC}/CodeSystem/tipo-identificacion-ec`, code: "CI" },
    ],
  },
  system: `${EC}/sid/cedula`,
  value,
});

/** With its authority, or undefined when it has none that others know. */
function knownPaper(one: PatientDocument, institution: string): Json | undefined {
  if (isCard(one)) return cardOfGuide(one.number) ? cardPaper(one.number) : undefined;
  if (isPassport(one)) {
    const country = longCountry(one.country ?? "");
    if (!country || !/^[A-Z0-9]+$/.test(one.number)) return undefined;
    return {
      type: {
        coding: [
          { system: `${HL7}/v2-0203`, code: "PPN" },
          { system: `${EC}/CodeSystem/tipo-identificacion-ec`, code: "PAS" },
        ],
      },
      system: `http://hl7.org/fhir/sid/passport-${country}`,
      value: one.number,
    };
  }
  if (one.type === "refugee")
    return {
      type: { coding: [{ system: `${EC}/CodeSystem/tipo-identificacion-ec`, code: "REF" }] },
      system: `${EC}/sid/documento-refugiado`,
      value: one.number,
    };
  if (one.type === PROVISIONAL)
    return {
      use: "temp",
      type: {
        coding: [
          { system: `${HL7}/v2-0203`, code: "PI" },
          { system: `${EC}/CodeSystem/tipo-identificacion-ec`, code: "PROV" },
        ],
      },
      system: `${EC}/sid/codigo-provisional-msp`,
      value: one.number,
      assigner: { display: institution },
    };
  return undefined;
}
/** One that only says what it is called. Its code would promise an authority it does not name. */
const otherPaper = (one: PatientDocument): Json => {
  const code = documentCode(one);
  const known = !["NI", "PPN", "PI"].includes(code) && standardOf("document", code);
  return {
    type: {
      ...(known ? { coding: [{ system: known.system, code: known.code }] } : {}),
      text: documentName(one),
    },
    value: one.number,
  };
};

/** Of a name that is written whole, which part is which is not known. */
const wholeName = (text: string) => ({ text, _family: ABSENT, _given: [ABSENT] });
/** Which surname is the first is only said when they were written apart. */
const fullName = (given: string, family: string, [first, second]: readonly string[] = []) => ({
  text: `${given} ${family}`.trim(),
  ...(family.trim() ? { family } : { _family: ABSENT }),
  ...(first && second
    ? {
        _family: {
          extension: [
            { url: `${CORE}/humanname-fathers-family`, valueString: first },
            { url: `${CORE}/humanname-mothers-family`, valueString: second },
          ],
        },
      }
    : {}),
  ...(given.trim() ? { given: [given] } : { _given: [ABSENT] }),
});

const GENDERS: Record<Patient["sex"], string> = {
  female: "female",
  male: "male",
  transfemale: "female",
  transmale: "male",
  other: "other",
  unknown: "unknown",
};
const SEX_IDENTITIES: Partial<Record<Patient["sex"], string>> = {
  transfemale: "Transfemenino",
  transmale: "Transmasculino",
};
/** By the order they have in the catalogue; those that the guide has not are left out. */
const ETHNICITIES =
  "indigena afroecuatoriano negro mulato montubio mestizo blanco otro no-sabe".split(" ");
const PEOPLES =
  "kichwa achuar andoa awa cofan chachi epera secoya shuar shiwiar siona tsachila waorani sapara".split(
    " ",
  );
const KICHWAS =
  "chibuleo - karanki kanari kayambi kichwa-amazonia kisapincha kitu-kara - natabuela otavalo palta panzaleo - puruha salasaka saraguro tomabela waranka".split(
    " ",
  );
const DISABILITIES = "fisica intelectual auditiva visual psicosocial".split(" ");
/** The one it is in its list: `ethnicity-03` is the third. Of one written by hand, none. */
const listed = (list: readonly string[], id: string): string | undefined => {
  const code = list[Number(/^[a-z]+-(\d{2})$/.exec(id)?.[1] ?? 0) - 1];
  return code === "-" ? undefined : code;
};
/** Insurances by their place in the catalogue, and who pays. Those of two of them have no code. */
const insuranceOf = (id: string): [code: string, payor: string] | undefined => {
  const at = Number(/^insurance-(\d{2})$/.exec(id)?.[1] ?? 0);
  if ([2, 3, 4].includes(at)) return ["iess-sg", "IESS"];
  if (at === 5) return ["iess-ssc", "IESS"];
  if (at === 6) return ["iess-voluntario", "IESS"];
  if (at === 17 || (at >= 23 && at <= 27)) return ["issfa", "ISSFA"];
  if (at === 18) return ["isspol", "ISSPOL"];
  return at === 28 ? ["privado", "Seguro privado"] : undefined;
};
const UNINSURED = ["insurance-01", "insurance-30"];

const withCode = (id: string, system: string, code?: string) =>
  code && { extension: [extension(id, national(system, code))] };
type Of3 = Partial<Record<"state" | "city" | "district", string>>;
const addressOf = (names: Of3, codes: Of3) => ({
  state: names.state,
  _state: withCode("dpa-provincia", "dpa-provincia-ec", codes.state),
  city: names.city,
  _city: withCode("dpa-canton", "dpa-canton-ec", codes.city),
  district: names.district,
  _district: withCode(
    "dpa-parroquia",
    "dpa-parroquia-ec",
    codes.district && parishOfLimits(codes.district),
  ),
});
/** Of a code of INEC, all that it is in. */
function placeOfCode(code: string) {
  const upTo = (digits: number) => (code.length >= digits ? code.slice(0, digits) : undefined);
  const codes = { state: upTo(2), city: upTo(4), district: upTo(6) };
  const name = (one?: string) => one && placeName(one);
  return addressOf(
    { state: name(codes.state), city: name(codes.city), district: name(codes.district) },
    codes,
  );
}
const RESULTS = { lab: "laboratory", image: "imaging", procedure: "procedure" } as const;
/** They are of one only while they are of that age. */
const PRIVATE = [
  "victima-violencia",
  "enfermedad-catastrofica",
  "privada-libertad",
  "movilidad-humana",
];

/* ───────── What was measured ───────── */

const MEASURES: Partial<Record<VitalId, { codes?: string[]; unit: string; lab?: true }>> = {
  temperature: { codes: ["8310-5"], unit: "Cel" },
  breaths: { codes: ["9279-1"], unit: "/min" },
  pulse: { codes: ["8867-4"], unit: "/min" },
  // FHIR asks for the first one; the second says it was measured through the skin.
  oxygen: { codes: ["2708-6", "59408-5"], unit: "%" },
  pain: { codes: ["72514-3"], unit: "{score}" },
  weight: { codes: ["29463-7"], unit: "kg" },
  height: { codes: ["8302-2"], unit: "cm" },
  head: { codes: ["9843-4"], unit: "cm" },
  // LOINC tells them apart by where the tape went, which is not written.
  waist: { unit: "cm" },
  arm: { unit: "cm" },
  calf: { unit: "cm" },
  glucose: { codes: ["32016-8"], unit: "mg/dL", lab: true },
  hemoglobin: { codes: ["718-7"], unit: "g/dL", lab: true },
};
const PRESSURES = [
  ["systolic", "diastolic", ""],
  ["sittingSystolic", "sittingDiastolic", "Sentado"],
  ["lyingSystolic", "lyingDiastolic", "Acostado"],
] as const satisfies readonly (readonly [VitalId, VitalId, string])[];
const LOINC = "http://loinc.org";
const nameOfVital = (id: VitalId) => VITALS.find((one) => one.id === id)!.name;
const quantity = (value: number, code: string, unit = code) => ({
  value,
  unit,
  system: UCUM,
  code,
});

/* ───────── What was prescribed ───────── */

const TIMES: Record<Exclude<Every, "needed">, Json> = {
  once: { count: 1 },
  "4h": { frequency: 1, period: 4, periodUnit: "h" },
  "6h": { frequency: 1, period: 6, periodUnit: "h" },
  "8h": { frequency: 1, period: 8, periodUnit: "h" },
  "12h": { frequency: 1, period: 12, periodUnit: "h" },
  "24h": { frequency: 1, period: 24, periodUnit: "h" },
  "48h": { frequency: 1, period: 48, periodUnit: "h" },
  week: { frequency: 1, period: 1, periodUnit: "wk" },
  month: { frequency: 1, period: 1, periodUnit: "mo" },
};
const doseText = (one: Prescribed) =>
  [
    `${one.dose} ${one.unit}`,
    ROUTE_NAMES[one.route].toLowerCase(),
    EVERY_NAMES[one.every].toLowerCase(),
    one.days && `durante ${one.days} ${one.days === 1 ? "día" : "días"}`,
    one.note,
  ]
    .filter(Boolean)
    .join(", ");
function dosage(one: Prescribed): Json {
  const repeat = {
    ...(one.every === "needed" ? {} : TIMES[one.every]),
    ...(one.days && one.every !== "once" ? { boundsDuration: quantity(one.days, "d") } : {}),
  };
  return {
    text: doseText(one),
    timing: { repeat },
    ...(one.every === "needed" ? { asNeededBoolean: true } : {}),
    route: { text: ROUTE_NAMES[one.route] },
    doseAndRate: [{ doseQuantity: { value: one.dose, unit: one.unit } }],
  };
}

/* ───────── The notes, as they are read ───────── */

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escaped = (text: string) =>
  text.replace(/[&<>"]/g, (one) => ESCAPES[one]!).replace(/\r?\n/g, "<br/>");
type Said = readonly (string | 0 | false | null | undefined)[];
function section(title: string, said: Said) {
  const lines = said.filter((one): one is string => Boolean(one && one.trim()));
  if (!lines.length) return [];
  const div = lines.map((one) => `<p>${escaped(one)}</p>`).join("");
  return [
    {
      title,
      text: { status: "generated", div: `<div xmlns="http://www.w3.org/1999/xhtml">${div}</div>` },
    },
  ];
}
const labelled = (label: string, said: string | undefined) => said?.trim() && `${label}: ${said}`;
const measured = (take: Take) =>
  [
    ...VITALS.flatMap(({ id, name, unit }) =>
      take.values[id] === undefined ? [] : [`${name}: ${take.values[id]} ${unit}`],
    ),
    take.awareness && `Conciencia: ${AWARENESS_NAMES[take.awareness]}`,
    labelled("No se midió", take.missing),
    take.note,
  ]
    .filter(Boolean)
    .join(". ");

export function recordToFhir(source: FhirSource): { bundle: Json; gaps: FhirGaps } {
  const { patient, background, records, nursing, emergencies = [], institution, at } = source;
  const entries: Resource[] = [];
  const gaps: FhirGaps = {
    paper: false,
    centres: [],
    professionals: [],
    diagnoses: 0,
    allergies: 0,
  };
  const add = (
    resourceType: string,
    id: string,
    body: Json,
    { as, hidden }: { as?: string; hidden?: boolean } = {},
  ) => {
    entries.push({
      resourceType,
      id,
      meta: {
        ...(as ? { profile: [profile(as)] } : {}),
        ...(hidden ? { security: RESTRICTED } : {}),
      },
      ...body,
    });
    return { reference: `urn:uuid:${id}` };
  };

  const items = new Map(source.catalog.map((one) => [`${one.kind} ${one.id}`, one]));
  /** What a field says, if it still makes sense for them. */
  const said = (key: string): string => {
    const field = PATIENT_FIELDS.find((one) => one.key === key);
    return field && (field.when?.(patient) ?? true) ? saidOf(patient, field).trim() : "";
  };
  const line = (kind: CatalogKind, key: string) => items.get(`${kind} ${said(key)}`);

  /* The place, by the codes of INEC: of one that was written by hand, only its name. */
  const place = (start: string) => {
    const [province, canton, parish] = (
      [
        ["province", "Province", 2],
        ["canton", "Canton", 4],
        ["parish", "Parish", 6],
      ] as const
    ).map(([kind, end, digits]) => {
      const one = line(kind, `${start}${end}`);
      const code = one?.id === `${kind}-${one?.code}` && one.code.length === digits && one.code;
      return { name: one?.name, code: code || undefined };
    });
    const within = (one: typeof canton, over: typeof canton) =>
      one?.code && over?.code && one.code.startsWith(over.code) ? one.code : undefined;
    const codes = {
      state: province?.code,
      city: within(canton, province),
      district: within(parish, canton),
    };
    return addressOf({ state: province?.name, city: canton?.name, district: parish?.name }, codes);
  };
  const countryOf = (key: string, here: unknown) =>
    standardOf("country", line("country", key)?.code ?? "")?.code ?? (here ? "EC" : undefined);

  /* Centres and professionals. Without an identifier of the guide, they are only named. */
  const centres = new Map(
    source.centres.map((one): [string, Json] => {
      if (!one.healthCode && !one.taxId) {
        gaps.centres.push(one.name);
        return [one.id, { display: one.name }];
      }
      const phone = one.phone ? [{ system: "phone", value: one.phone, use: "work" }] : [];
      const type = TYPES.find(([id]) => id === one.type);
      const address = { line: [one.street], ...placeOfCode(one.place) };
      const reference = add(
        "Organization",
        uuidOf("centre", one.id),
        {
          extension: one.entity
            ? [extension("entidad-sistema-salud", national("entidad-sistema-salud-ec", one.entity))]
            : [],
          active: true,
          type: type
            ? [coded(`${EC}/CodeSystem/tipologia-establecimiento-ec`, type[0], type[1])]
            : [],
          telecom: phone,
          address: clean(address) ? [{ use: "work", ...address, country: "EC" }] : [],
          identifier: [
            one.healthCode && {
              type: {
                coding: [
                  { system: `${HL7}/v2-0203`, code: "FI" },
                  { system: `${EC}/CodeSystem/tipo-identificacion-ec`, code: "UNI" },
                ],
              },
              system: `${EC}/sid/unicodigo-establecimiento`,
              value: one.healthCode,
            },
            one.taxId && {
              type: {
                coding: [
                  { system: `${HL7}/v2-0203`, code: "TAX" },
                  { system: `${EC}/CodeSystem/tipo-identificacion-ec`, code: "RUC" },
                ],
              },
              system: `${EC}/sid/ruc`,
              value: one.taxId,
            },
          ].filter(Boolean),
          name: one.name,
        },
        { as: "organization-ec" },
      );
      return [one.id, { ...reference, display: one.name }];
    }),
  );
  const people = new Map<string, Json>();
  const whoDid = (record: { id: string; actor: string }): Json => {
    const one = source.professionals.get(record.id);
    const name = one?.name || record.actor;
    const card = one?.card && cardOfGuide(one.card) ? one.card : undefined;
    // Their licence says who they are as a professional: their own card is not for everybody.
    const identifier = one?.licence
      ? {
          type: {
            coding: [
              { system: `${HL7}/v2-0203`, code: "LN" },
              { system: `${EC}/CodeSystem/tipo-identificacion-ec`, code: "ACESS" },
            ],
          },
          system: `${EC}/sid/registro-profesional-acess`,
          value: one.licence,
        }
      : card && cardPaper(card);
    if (!identifier) {
      if (!gaps.professionals.includes(name)) gaps.professionals.push(name);
      return { display: name };
    }
    const key = uuidOf("professional", identifier.system, identifier.value);
    let known = people.get(key);
    if (!known) {
      known = {
        ...add(
          "Practitioner",
          key,
          {
            active: true,
            identifier: [identifier],
            name: [
              one?.given && one.family
                ? fullName(one.given, [one.family, one.family2].filter(Boolean).join(" "), [
                    one.family,
                    one.family2 ?? "",
                  ])
                : wholeName(name),
            ],
            gender: one?.sex,
            qualification:
              one?.degree || one?.degreeNumber
                ? [
                    {
                      identifier: one.degreeNumber
                        ? [{ system: `${EC}/sid/titulo-senescyt`, value: one.degreeNumber }]
                        : [],
                      code: { text: one.degree || "Título profesional" },
                    },
                  ]
                : [],
          },
          { as: "practitioner-ec" },
        ),
        display: name,
      };
      people.set(key, known);
    }
    return known;
  };

  /* The patient. */
  const known = patient.documents.map((one) => knownPaper(one, institution.name));
  gaps.paper = !known.some(Boolean);
  const telecom = (system: string, use: string | undefined, value: string) =>
    value ? [{ system, value, ...(use ? { use } : {}) }] : [];
  const nationality = standardOf("nationality", line("nationality", "nationality")?.code ?? "");
  const birth = place("birth");
  const ethnicity = listed(ETHNICITIES, said("ethnicity"));
  const people1 = listed(PEOPLES, said("people"));
  const kichwa = listed(KICHWAS, said("kichwa"));
  const disability = listed(DISABILITIES, said("disability"));
  const identity =
    IDENTITIES.find(([id]) => id === said("identity"))?.[1] ?? SEX_IDENTITIES[patient.sex];
  const recorded = said("recordedSex");
  const passed = said("dead") ? said("died") || true : undefined;
  const groups = priorityGroups(
    patient,
    background.items,
    typeof passed === "string" ? passed : instant(at).slice(0, 10),
  );
  const home = place("home");
  const lineOf = (key: string, label = "") => (said(key) ? `${label}${said(key)}` : "");
  const address = {
    extension: said("zone")
      ? [extension("zona-residencia", national("zona-residencia-ec", said("zone")))]
      : [],
    line: [
      [said("address"), said("houseNumber")].filter(Boolean).join(" "),
      lineOf("sideStreet", "y "),
      lineOf("district", "Barrio "),
      lineOf("landmark", "Referencia: "),
    ],
    ...home,
    postalCode: said("postcode"),
    country: countryOf("country", home.state),
  };
  const civil = standardOf("civil", line("civil", "civil")?.code ?? "");
  const languages = (["language", "language2"] as const).flatMap((key, index) => {
    const one = standardOf("language", line("language", key)?.code ?? "");
    return one
      ? [
          {
            language: { coding: [{ system: one.system, code: one.code }] },
            ...(index ? {} : { preferred: true }),
          },
        ]
      : [];
  });
  const relationOf = (name: string, code = "") => {
    const one = standardOf("relation", code);
    return name
      ? [{ ...(one ? { coding: [{ system: one.system, code: one.code }] } : {}), text: name }]
      : [];
  };
  const named = (name: string) =>
    source.catalog.find((one) => one.kind === "relation" && one.name === name)?.code;
  const contacts = [
    ...(said("repGiven") || said("repFamily")
      ? [
          {
            relationship: [
              ...relationOf(
                line("relation", "repRelation")?.name ?? "",
                line("relation", "repRelation")?.code,
              ),
              { text: "Representante" },
            ],
            name: fullName(said("repGiven"), said("repFamily")),
            telecom: [
              ...telecom("phone", "mobile", said("repPhone")),
              ...telecom("phone", "home", said("repPhoneHome")),
              ...telecom("phone", "work", said("repPhoneWork")),
              ...telecom("email", undefined, said("repEmail")),
            ],
            address: {
              line: [
                said("repAddress"),
                lineOf("repSideStreet", "y "),
                lineOf("repLandmark", "Referencia: "),
              ],
              ...place("rep"),
              country: countryOf("repCountry", place("rep").state),
            },
          },
        ]
      : []),
    ...patient.contacts.map((one) => ({
      relationship: relationOf(one.relation, named(one.relation)),
      name: one.name.trim() ? wholeName(one.name) : undefined,
      telecom: telecom("phone", undefined, one.phone),
      address: one.address.trim() ? { text: one.address } : undefined,
    })),
  ];
  // Worked out from an age: only as much of it as is known.
  const months = patient.born ? (at - Date.parse(patient.born)) / (30.44 * 86_400_000) : 0;
  const born =
    patient.born && (patient.bornAbout ? patient.born.slice(0, months < 24 ? 7 : 4) : patient.born);
  const insurances = (["insurance", "insurance2"] as const).flatMap((key) => {
    const one = line("insurance", key);
    return one && !UNINSURED.includes(one.id) ? [{ key, one }] : [];
  });

  const subject = add(
    "Patient",
    uuidOf("patient", patient.id),
    {
      extension: [
        nationality?.system === "urn:iso:std:iso:3166" && {
          url: `${CORE}/patient-nationality`,
          extension: [
            {
              url: "code",
              valueCodeableConcept: coded(nationality.system, nationality.code),
            },
          ],
        },
        (birth.state || said("birthPlace")) && {
          url: `${CORE}/patient-birthPlace`,
          valueAddress: {
            text: said("birthPlace"),
            ...birth,
            country: birth.state ? "EC" : undefined,
          },
        },
        ethnicity && {
          url: profile("autoidentificacion-etnica"),
          extension: [
            { url: "etnia", ...national("autoidentificacion-etnica-ec", ethnicity) },
            people1 && {
              url: "nacionalidad",
              ...national("nacionalidad-indigena-ec", people1),
            },
            kichwa && { url: "pueblo", ...national("pueblo-indigena-ec", kichwa) },
          ].filter(Boolean),
        },
        recorded && {
          url: `${CORE}/individual-recordedSexOrGender`,
          extension: [
            {
              url: "value",
              valueCodeableConcept: coded("http://hl7.org/fhir/administrative-gender", recorded),
            },
            { url: "sourceField", valueString: "SEXO" },
          ],
        },
        ...groups.map((one) =>
          extension("grupo-prioritario", national("grupo-prioritario-ec", one)),
        ),
        identity && {
          url: `${CORE}/individual-genderIdentity`,
          extension: [{ url: "value", valueCodeableConcept: { text: identity } }],
        },
        disability && {
          url: profile("discapacidad"),
          extension: [
            { url: "tipo", ...national("tipo-discapacidad-ec", disability) },
            said("disabilityPart") && {
              url: "porcentaje",
              valueInteger: Number(said("disabilityPart")),
            },
          ].filter(Boolean),
        },
      ].filter(Boolean),
      identifier: [
        ...known.map((one, index) => one ?? otherPaper(patient.documents[index]!)),
        patient.number !== null && {
          type: coded("v2-0203", "MR", "Número de historia clínica"),
          // That of each institution begins at one.
          system: `urn:uuid:${uuidOf("numbers", institution.id)}`,
          value: String(patient.number),
          assigner: { display: institution.name },
        },
      ].filter(Boolean),
      name: [
        patient.given.trim() || patient.family.trim()
          ? {
              use: "official",
              ...fullName(patient.given, patient.family, surnames(patient)),
            }
          : ABSENT,
        said("socialName") && { use: "usual", given: [said("socialName")] },
      ].filter(Boolean),
      telecom: [
        ...telecom("phone", "mobile", said("phone")),
        ...telecom("phone", "home", said("phoneHome")),
        ...telecom("phone", "work", said("phoneWork")),
        ...telecom("email", undefined, said("email")),
      ],
      active: true,
      ...(typeof passed === "string"
        ? { deceasedDateTime: passed }
        : passed
          ? { deceasedBoolean: true }
          : {}),
      gender: GENDERS[patient.sex],
      ...(born ? { birthDate: born } : { _birthDate: ABSENT }),
      address: clean(address) ? [{ use: "home", ...address }] : [],
      maritalStatus: civil && coded(civil.system, civil.code, line("civil", "civil")?.name),
      contact: contacts,
      communication: languages,
    },
    { as: "patient-ec", hidden: Boolean(identity) || groups.some((one) => PRIVATE.includes(one)) },
  );

  for (const { key, one } of insurances) {
    const [code, payor] = insuranceOf(one.id) ?? [];
    add(
      "Coverage",
      uuidOf("coverage", patient.id, key),
      {
        status: "active",
        type: code
          ? coded(`${EC}/CodeSystem/tipo-seguro-salud-ec`, code, one.name)
          : { text: one.name },
        beneficiary: subject,
        subscriberId: said(`${key}Number`),
        payor: [{ display: payor ?? one.name }],
        order: key === "insurance" ? 1 : 2,
      },
      { as: "coverage-ec" },
    );
  }

  /* What they have, beyond one attention. */
  if (background.allergies === "none")
    add(
      "AllergyIntolerance",
      uuidOf("no-allergies", patient.id),
      {
        clinicalStatus: coded("allergyintolerance-clinical", "active"),
        code: coded("http://snomed.info/sct", "716186003", "No tiene alergias conocidas"),
        patient: subject,
      },
      { as: "allergyintolerance-ec" },
    );
  if (background.blood)
    add("Observation", uuidOf("blood", patient.id), {
      status: "final",
      code: coded(LOINC, "882-1", "Grupo sanguíneo"),
      subject,
      effectiveDateTime: instant(background.blood.at),
      performer: [{ display: background.blood.actor }],
      valueCodeableConcept: { text: background.blood.type },
    });
  for (const one of background.items) addBackground(one);
  function addBackground(one: BackgroundItem) {
    const id = uuidOf("background", one.id);
    const notes = noted(one.note, labelled("Ya no es así", one.ended?.why) || undefined);
    const recorder = { display: one.actor };
    const recordedDate = instant(one.at);
    const code = one.code ? illness(one.code, one.text) : { text: one.text };
    const onset = one.since ? { onsetDateTime: one.since } : {};
    // What already happened cannot stop being so: it was written by mistake.
    const wrong = Boolean(one.ended);
    // Of before it was asked what they are to: the guide does not take them.
    if (one.kind === "allergy") {
      if (!one.allergen && !one.ended) gaps.allergies++;
      add(
        "AllergyIntolerance",
        id,
        {
          clinicalStatus: coded("allergyintolerance-clinical", one.ended ? "inactive" : "active"),
          category: one.allergen ? [one.allergen] : [],
          criticality: one.risk,
          code,
          patient: subject,
          ...onset,
          recordedDate,
          recorder,
          reaction:
            one.reaction || one.severity
              ? [
                  {
                    manifestation: [one.reaction ? { text: one.reaction } : ABSENT],
                    severity: one.severity,
                  },
                ]
              : [],
          ...notes,
        },
        one.allergen ? { as: "allergyintolerance-ec" } : {},
      );
    } else if (one.kind === "problem" || one.kind === "illness") {
      if (!one.code && !one.ended) gaps.diagnoses++;
      add(
        "Condition",
        id,
        {
          ...(one.kind === "illness" && wrong
            ? { verificationStatus: coded("condition-ver-status", "entered-in-error") }
            : {
                clinicalStatus: coded(
                  "condition-clinical",
                  one.kind === "illness" ? "resolved" : one.ended ? "inactive" : "active",
                ),
              }),
          category: [coded("condition-category", "problem-list-item")],
          ...severityOf(one.severity),
          code,
          subject,
          ...onset,
          recordedDate,
          recorder,
          ...notes,
        },
        { ...(one.code ? { as: "condition-ec" } : {}), hidden: SENSITIVE.test(one.code ?? "") },
      );
    } else if (one.kind === "surgery")
      add(
        "Procedure",
        id,
        {
          status: wrong ? "entered-in-error" : "completed",
          category: { text: "Cirugía" },
          code,
          subject,
          ...(one.since ? { performedDateTime: one.since } : { _performedDateTime: ABSENT }),
          recorder,
          ...notes,
        },
        { as: "procedure-ec" },
      );
    else if (one.kind === "medicine")
      add(
        "MedicationStatement",
        id,
        {
          status: one.ended ? "stopped" : "active",
          medicationCodeableConcept: medicine(one.text, one.atc),
          subject,
          effectivePeriod: one.since ? { start: one.since } : ABSENT,
          dateAsserted: recordedDate,
          ...notes,
        },
        { as: "medicationstatement-ec" },
      );
    else if (one.kind === "family") {
      const relative = one.relative;
      const [relation] = relative
        ? relationOf(relative.name, items.get(`relation ${relative.id}`)?.code)
        : [coded("v3-RoleCode", "FAMMEMB", "Pariente")];
      add(
        "FamilyMemberHistory",
        id,
        {
          status: wrong ? "entered-in-error" : "partial",
          patient: subject,
          date: recordedDate,
          relationship: relation,
          condition: [{ code }],
          ...notes,
        },
        { as: "familymemberhistory-ec", hidden: SENSITIVE.test(one.code ?? "") },
      );
    } else
      add(
        "Observation",
        id,
        {
          status: wrong ? "entered-in-error" : "final",
          ...(one.kind === "habit"
            ? { category: [coded("observation-category", "social-history")] }
            : {}),
          code: {
            text: {
              habit: "Hábito",
              injury: "Traumatismo",
              childhood: "Antecedente pediátrico",
              reproductive: "Salud sexual y reproductiva",
              // It goes with who they are too, where its note and its date have no place.
              priority: "Grupo de atención prioritaria",
              other: "Otro antecedente",
            }[one.kind],
          },
          subject,
          effectiveDateTime: one.since ?? recordedDate,
          performer: [recorder],
          valueString: one.text,
          ...notes,
        },
        { hidden: one.kind === "reproductive" || one.kind === "priority" },
      );
  }

  const once = new Map<string, Json>();
  /** Whoever is known, in a centre that is known: what they are there. */
  const roleOf = (record: { id: string }, performer: Json, centre: Json): Json => {
    if (!("reference" in performer) || !("reference" in centre)) return performer;
    const specialty = source.professionals.get(record.id)?.specialty;
    const key = uuidOf(
      "role",
      String(performer.reference),
      String(centre.reference),
      specialty ?? "",
    );
    const known =
      once.get(key) ??
      add(
        "PractitionerRole",
        key,
        {
          active: true,
          practitioner: performer,
          organization: centre,
          specialty: specialty ? [{ text: specialty }] : [],
        },
        { as: "practitionerrole-ec" },
      );
    once.set(key, known);
    return { ...known, display: performer.display };
  };
  const roomOf = (room: { id: string; name: string }, centre: Json): Json => {
    if (!("reference" in centre)) return { display: room.name };
    const key = uuidOf("room", String(centre.reference), room.id);
    const known =
      once.get(key) ??
      add(
        "Location",
        key,
        { status: "active", name: room.name, managingOrganization: centre },
        { as: "location-ec" },
      );
    once.set(key, known);
    return { ...known, display: room.name };
  };

  /** What others are not to see without more: what it treats of says it. */
  const isHidden = ({ data }: CareRecord): boolean =>
    data.diagnoses.some(({ code }) => SENSITIVE.test(code)) ||
    Boolean(data.urgent && isDelicate(data.urgent));
  const stays = new Map<string, Json>();

  /* Each attention, with what was measured, found, decided and done in it. */
  const begin = (
    record: Pick<CareRecord, "id" | "orgId" | "centre" | "actor" | "start" | "end"> & {
      emergencyId?: string | null;
    },
    where: NursingPlace,
    hidden: boolean,
    body: Json,
  ) => {
    const id = uuidOf("attention", record.id);
    const performer = whoDid(record);
    const centre = centres.get(record.orgId) ?? { display: record.centre };
    const outside = where.outside ? where.place : null;
    const seen = source.visits.get(record.id);
    const kind = record.emergencyId
      ? "EMER"
      : !where.outside
        ? "AMB"
        : outside?.id === "place-01"
          ? "HH"
          : outside?.id === "place-08"
            ? "VR"
            : "FLD";
    const encounter = add(
      "Encounter",
      id,
      {
        identifier: [same(id)],
        status: "finished",
        class: { system: `${HL7}/v3-ActCode`, code: kind },
        subject,
        serviceType: seen?.service ? { text: seen.service } : undefined,
        participant: [{ individual: roleOf(record, performer, centre) }],
        period: { start: instant(record.start), end: instant(record.end) },
        ...(record.emergencyId ? { partOf: stays.get(record.emergencyId) } : {}),
        ...body,
        location: outside
          ? [{ location: { display: outside.name } }]
          : seen?.room
            ? [{ location: roomOf(seen.room, centre) }]
            : [],
        serviceProvider: centre,
      },
      { as: "encounter-ec", hidden },
    );
    return { encounter, performer, centre };
  };
  type Visit = ReturnType<typeof begin> & { hidden: boolean };
  const addTakes = (
    takes: readonly Take[],
    { encounter, performer, hidden }: Pick<Visit, "encounter" | "performer" | "hidden">,
  ) => {
    for (const take of takes) {
      const observe = (key: string, body: Json, lab = false) => {
        const id = uuidOf("measure", take.id, key);
        add(
          "Observation",
          id,
          {
            identifier: [same(id)],
            status: "final",
            category: [coded("observation-category", lab ? "laboratory" : "vital-signs")],
            subject,
            encounter,
            effectiveDateTime: instant(take.at),
            performer: [performer],
            ...body,
          },
          { ...(lab ? {} : { as: "vitalsigns-ec" }), hidden },
        );
      };
      for (const [high, low, way] of PRESSURES) {
        const values = [take.values[high], take.values[low]];
        if (values.every((one) => one === undefined)) continue;
        observe(high, {
          code: coded(LOINC, "85354-9", "Presión arterial"),
          ...(way ? { method: { text: way } } : {}),
          component: (["8480-6", "8462-4"] as const).map((code, index) => ({
            code: coded(LOINC, code),
            ...(values[index] === undefined
              ? { dataAbsentReason: coded("data-absent-reason", "unknown") }
              : { valueQuantity: quantity(values[index], "mm[Hg]", "mmHg") }),
          })),
        });
      }
      for (const [key, { codes = [], unit, lab }] of Object.entries(MEASURES)) {
        const id = key as VitalId;
        const value = take.values[id];
        if (value === undefined) continue;
        observe(
          id,
          {
            code: {
              coding: codes.map((code) => ({ system: LOINC, code })),
              text: nameOfVital(id),
            },
            valueQuantity: quantity(
              value,
              unit,
              id === "pain" ? unit : VITALS.find((one) => one.id === id)!.unit,
            ),
            ...(id === "temperature" && take.way ? { method: { text: WAY_NAMES[take.way] } } : {}),
            ...(id === "height" && take.position
              ? { method: { text: POSITION_NAMES[take.position] } }
              : {}),
            ...(id === "oxygen" && take.air ? noted(AIR_NAMES[take.air]) : {}),
          },
          lab,
        );
      }
      if (take.awareness)
        observe("awareness", {
          code: coded(LOINC, "80288-4", "Estado de conciencia"),
          valueCodeableConcept: { text: AWARENESS_NAMES[take.awareness] },
        });
    }
  };
  const addNote = (
    record: Pick<CareRecord, "id" | "end" | "version">,
    [code, title]: readonly [string, string],
    { encounter, performer, centre, hidden }: Visit,
    sections: readonly unknown[],
  ) =>
    add(
      "Composition",
      uuidOf("note", record.id),
      {
        identifier: same(uuidOf("note", record.id)),
        status: "final",
        type: coded(LOINC, code, title),
        subject,
        encounter,
        date: instant(record.end),
        author: [performer],
        title,
        custodian: "reference" in centre ? centre : undefined,
        section: sections,
      },
      { hidden },
    );

  /* Each time they came to emergency: all of it, and what was seen at the door. */
  const levelSaid = (level: Level) =>
    `${LEVEL_COLORS[level]} (${LEVEL_NAMES[level].toLowerCase()})`;
  for (const one of emergencies) {
    const id = uuidOf("emergency", one.id);
    const { arrival, leaving, leftAt, level, triageList } = one;
    const hidden =
      arrival.way === "custody" ||
      records.some((record) => record.emergencyId === one.id && isHidden(record));
    const triages = [...triageList].sort((first, other) => first.turn - other.turn);
    const began = triages[0]?.at ?? one.careAt;
    const encounter = add(
      "Encounter",
      id,
      {
        identifier: [same(id)],
        status:
          leftAt !== null ? "finished" : one.careAt ? "in-progress" : level ? "triaged" : "arrived",
        // What was before the last of them: when they came, were sorted and were seen.
        statusHistory: [
          began && {
            status: "arrived",
            period: { start: instant(one.arrivedAt), end: instant(began) },
          },
          triages[0] &&
            one.careAt &&
            one.careAt >= triages[0].at && {
              status: "triaged",
              period: { start: instant(triages[0].at), end: instant(one.careAt) },
            },
          one.careAt &&
            leftAt !== null && {
              status: "in-progress",
              period: { start: instant(one.careAt), end: instant(leftAt) },
            },
        ].filter(Boolean),
        class: { system: `${HL7}/v3-ActCode`, code: "EMER" },
        type: [{ text: "Emergencia" }],
        priority: level ? { text: levelSaid(level) } : undefined,
        subject,
        period: {
          start: instant(one.arrivedAt),
          end: leftAt === null ? undefined : instant(leftAt),
        },
        reasonCode: [{ text: triages.at(-1)?.data.reason || arrival.reason || "" }],
        hospitalization: {
          admitSource: {
            text: [ARRIVAL_NAMES[arrival.way], labelled("Referido de", arrival.sentBy)]
              .filter(Boolean)
              .join(". "),
          },
          dischargeDisposition: leaving
            ? {
                text: [
                  LEAVING_NAMES[leaving.to],
                  leaving.place,
                  leaving.service,
                  leaving.state && STATE_NAMES[leaving.state],
                  leaving.days && `Reposo: ${leaving.days} ${leaving.days === 1 ? "día" : "días"}`,
                  leaving.note,
                ]
                  .filter(Boolean)
                  .join(". "),
              }
            : undefined,
        },
        serviceProvider: centres.get(one.orgId) ?? { display: one.centre },
      },
      { as: "encounter-ec", hidden },
    );
    stays.set(one.id, encounter);
    for (const triage of triages) {
      const { data } = triage;
      const performer = whoDid(triage);
      const key = uuidOf("triage", triage.id);
      const words = (name: string, text: string | undefined) =>
        text ? [{ code: { text: name }, valueCodeableConcept: { text } }] : [];
      add(
        "Observation",
        key,
        {
          identifier: [same(key)],
          status: "final",
          category: [coded("observation-category", "survey")],
          // LOINC has the first look, and no later one.
          code:
            triage.turn === 1
              ? coded(LOINC, "11283-9", "Nivel de triaje")
              : { text: `Nivel de triaje, vez ${triage.turn}` },
          subject,
          encounter,
          effectiveDateTime: instant(triage.at),
          performer: [performer],
          valueCodeableConcept: { text: levelSaid(triage.level) },
          component: [
            ...words(
              "Condición",
              data.condition &&
                [data.condition.group, data.condition.text].filter(Boolean).join(": "),
            ),
            ...words("Lista de condiciones", data.condition?.source),
            ...words("Vía aérea", AIRWAY_NAMES[data.airway]),
            ...words("Respiración", BREATHING_NAMES[data.breathing]),
            ...words("Circulación", CIRCULATION_NAMES[data.circulation]),
            ...words("Pupila derecha", data.pupils?.right && PUPIL_NAMES[data.pupils.right]),
            ...words("Pupila izquierda", data.pupils?.left && PUPIL_NAMES[data.pupils.left]),
            ...(data.glasgow
              ? (
                  [
                    ["9269-2", "Glasgow", glasgowOf(data.glasgow)],
                    ["9267-6", "Glasgow, respuesta ocular", data.glasgow.eyes],
                    ["9270-0", "Glasgow, respuesta verbal", data.glasgow.verbal],
                    ["9268-4", "Glasgow, respuesta motora", data.glasgow.motor],
                  ] as const
                ).map(([code, name, value]) => ({
                  code: coded(LOINC, code, name),
                  valueQuantity: quantity(value, "{score}"),
                }))
              : []),
            ...(data.refill === undefined
              ? []
              : [{ code: { text: "Llenado capilar" }, valueQuantity: quantity(data.refill, "s") }]),
          ],
          ...noted(data.why, labelled("No se midió", data.take.missing) || undefined),
        },
        { hidden },
      );
      addTakes([data.take], { encounter, performer, hidden });
    }
  }

  for (const record of records) {
    const { data } = record;
    const { urgent } = data;
    const hidden = isHidden(record);
    const diagnoses = [...data.diagnoses].sort(
      (one, other) => Number(other.rank === "main") - Number(one.rank === "main"),
    );
    const conditions = diagnoses.map((one) => ({
      one,
      id: uuidOf("diagnosis", record.id, one.code || one.name.trim().toLowerCase()),
    }));
    const visit = {
      ...begin(record, data.where, hidden, {
        type: data.reason.kind ? [{ text: data.reason.kind.name }] : [],
        reasonCode: [{ text: data.reason.text }],
        diagnosis: conditions.map(({ one, id }, index) => ({
          condition: one.code
            ? { reference: `urn:uuid:${id}`, display: one.name }
            : { display: one.name },
          rank: index + 1,
        })),
      }),
      hidden,
    };
    const { encounter, performer } = visit;
    const of = { subject, encounter };
    for (const { one, id } of conditions) {
      if (!one.code) gaps.diagnoses++;
      add(
        "Condition",
        id,
        {
          identifier: [same(id)],
          clinicalStatus: coded("condition-clinical", "active"),
          verificationStatus: coded(
            "condition-ver-status",
            one.certainty === "presumptive" ? "provisional" : "confirmed",
          ),
          category: [coded("condition-category", "encounter-diagnosis")],
          ...severityOf(one.severity),
          code: one.code ? illness(one.code, one.name) : { text: one.name },
          ...of,
          ...(one.since ? { onsetDateTime: one.since } : {}),
          recordedDate: instant(record.end),
          recorder: performer,
          ...noted(one.note),
        },
        { ...(one.code ? { as: "condition-ec" } : {}), hidden },
      );
    }
    addTakes(data.takes, visit);
    for (const one of data.results)
      add(
        "Observation",
        uuidOf("result", one.id),
        {
          status: "final",
          category: [
            one.study === "pathology"
              ? { text: STUDY_NAMES.pathology }
              : coded("observation-category", RESULTS[one.study]),
          ],
          code: { text: one.name },
          ...of,
          effectiveDateTime: one.day,
          valueString: one.text,
        },
        { hidden },
      );
    for (const one of data.prescription)
      add(
        "MedicationRequest",
        uuidOf("prescription", one.id),
        {
          // Whether they still take it is not written anywhere.
          status: "unknown",
          intent: "order",
          medicationCodeableConcept: medicine(one.medicine, one.atc),
          ...of,
          authoredOn: instant(record.end),
          requester: performer,
          dosageInstruction: [dosage(one)],
          dispenseRequest: { quantity: { value: one.quantity } },
        },
        { hidden },
      );
    const ask = (id: string, category: string, body: Json) =>
      add(
        "ServiceRequest",
        id,
        {
          status: "unknown",
          intent: "order",
          category: [{ text: category }],
          ...of,
          authoredOn: instant(record.end),
          requester: performer,
          ...body,
        },
        { hidden },
      );
    for (const one of data.orders)
      ask(uuidOf("order", one.id), STUDY_NAMES[one.study], {
        priority: one.priority === "urgent" ? "urgent" : "routine",
        code: { text: one.name },
        ...noted(one.priority === "control" ? "Control" : "", one.note),
      });
    for (const one of data.referrals)
      ask(uuidOf("referral", one.id), REFERRAL_NAMES[one.kind], {
        code: { text: REFERRAL_NAMES[one.kind] },
        performer: [{ display: one.to }],
        reasonCode: [{ text: one.reason }],
      });
    const { reason } = data;
    addNote(record, ["34108-1", "Atención médica"], visit, [
      ...section("Motivo de consulta", [
        `${reason.text} (${TURN_NAMES[reason.turn].toLowerCase()})`,
        reason.companion && `Acompañante: ${reason.companion}, ${reason.relation?.name ?? ""}`,
      ]),
      ...section("Enfermedad actual", [reason.illness]),
      ...(urgent
        ? [
            ...section("Emergencia", [
              urgent.coming && `Condición de llegada: ${COMING_NAMES[urgent.coming].toLowerCase()}`,
              urgent.cause && `Causa: ${CAUSE_NAMES[urgent.cause].toLowerCase()}`,
              urgent.noSigns && "Sin constantes vitales",
              urgent.trauma && `Examen de trauma o crítico: ${urgent.trauma}`,
            ]),
            ...section("Accidente, violencia o intoxicación", urgentText.event(urgent)),
            ...section("Lesiones", urgentText.injuries(urgent)),
            ...section("Embarazo y parto", urgentText.pregnancy(urgent)),
          ]
        : []),
      ...section("Signos vitales", data.takes.map(measured)),
      ...section(
        "Revisión de órganos y sistemas",
        data.organs.map((one) => `${ORGAN_NAMES[one.organ]}: ${one.note}`),
      ),
      ...section(
        "Examen físico",
        data.exam.map((one) =>
          [`${REGION_NAMES[one.region]}: ${FINDING_NAMES[one.finding].toLowerCase()}`, one.note]
            .filter(Boolean)
            .join(". "),
        ),
      ),
      ...section(
        "Resultados",
        data.results.map((one) => `${one.day}, ${one.name}: ${one.text}`),
      ),
      ...section(
        "Diagnósticos",
        diagnoses.map((one) =>
          [
            [shownCode("icd10", one.code), one.name].filter(Boolean).join(" "),
            RANK_NAMES[one.rank],
            CERTAINTY_NAMES[one.certainty],
            TURN_NAMES[one.turn],
            AIM_NAMES[one.aim],
            COURSE_NAMES[one.course],
            one.note,
          ]
            .filter(Boolean)
            .join(". "),
        ),
      ),
      ...section(
        "Receta",
        data.prescription.map((one) => `${one.medicine}: ${doseText(one)}`),
      ),
      ...section(
        "Pedidos",
        data.orders.map((one) => [one.name, one.note].filter(Boolean).join(". ")),
      ),
      ...section(
        "Referencias",
        data.referrals.map((one) => `${REFERRAL_NAMES[one.kind]}, ${one.to}: ${one.reason}`),
      ),
      ...section("Indicaciones", [
        ...data.advice.map(({ name }) => name),
        data.instructions,
        labelled("Signos de alarma", data.alarm),
        data.back && `Volver en ${data.back} ${data.back === 1 ? "día" : "días"}`,
      ]),
      ...section("Evolución", [data.evolution]),
    ]);
  }

  for (const record of nursing) {
    const { data } = record;
    const hidden = Boolean(data.delivery);
    const visit = {
      ...begin(record, data.where, hidden, {
        type: [{ text: "Enfermería" }],
        reasonCode: [{ text: REASON_NAMES[record.reason] }],
      }),
      hidden,
    };
    const { encounter, performer } = visit;
    addTakes(data.takes, visit);
    const suppliesOf = (one: (typeof data.procedures)[number]) =>
      one.supplies.map(({ name, quantity: many }) => `${name}: ${many}`).join(", ");
    data.procedures.forEach((one, index) => {
      const id = uuidOf("procedure", record.id, String(index));
      add(
        "Procedure",
        id,
        {
          identifier: [same(id)],
          status: "completed",
          code: { text: one.name },
          subject,
          encounter,
          performedDateTime: instant(record.start),
          performer: [{ actor: performer }],
          ...noted(one.note, labelled("Insumos", suppliesOf(one)) || undefined),
        },
        { as: "procedure-ec", hidden },
      );
    });
    if (data.delivery)
      add(
        "SupplyDelivery",
        uuidOf("delivery", record.id),
        {
          status: "completed",
          patient: subject,
          suppliedItem: {
            quantity: { value: data.delivery.quantity },
            itemCodeableConcept: { text: data.delivery.name },
          },
          occurrenceDateTime: instant(record.end),
          supplier: performer,
        },
        { hidden },
      );
    addNote(record, ["34746-8", "Atención de enfermería"], visit, [
      ...section("Signos vitales", data.takes.map(measured)),
      ...section(
        "Procedimientos",
        data.procedures.map((one) =>
          [one.name, one.note, labelled("Insumos", suppliesOf(one))].filter(Boolean).join(". "),
        ),
      ),
      ...section("Anticonceptivos", [
        data.delivery &&
          [
            `${data.delivery.name}: ${data.delivery.quantity}, entrega ${data.delivery.number}`,
            data.delivery.note,
          ]
            .filter(Boolean)
            .join(". "),
      ]),
      ...section(
        "Recomendaciones",
        data.advice.map(({ name }) => name),
      ),
    ]);
  }

  return {
    gaps,
    bundle: clean({
      resourceType: "Bundle",
      // All of it together is of the most private of what is in it, and a note may say anything.
      meta: { security: RESTRICTED },
      type: "collection",
      timestamp: instant(at),
      entry: entries.map((resource) => ({ fullUrl: `urn:uuid:${resource.id}`, resource })),
    }) as Json,
  };
}
