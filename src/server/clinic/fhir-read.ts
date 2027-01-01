import { COUNTRIES, longCountry } from "@/domain/clinic-standards";

/**
 * Reads the record of a patient that another system wrote in HL7 FHIR R4. Nothing of it is taken
 * for ours: it is turned into lines to be read, each with what its system said of it. What is not
 * understood is counted, and a file with things of two people is not taken.
 */
export type ForeignPaper = {
  type: "national" | "passport" | "other";
  number: string;
  country: string;
  name: string;
};
export type ForeignWho = {
  given: string;
  family: string;
  born: string;
  /** As FHIR says it. */
  gender: string;
  papers: ForeignPaper[];
};
export type ForeignLine = {
  text: string;
  when: string;
  more: string[];
  /** It says «no», or it is not sure. */ care: boolean;
};
export type ForeignPart = { id: string; lines: ForeignLine[] };
export type ForeignRecord = {
  who: ForeignWho;
  /** When the other system wrote it. */
  written: string;
  parts: ForeignPart[];
  /** Of what kinds there is something that is not shown, and how many. */
  unread: { kind: string; count: number }[];
};
export class UnreadableFile extends Error {}

const MOST_ENTRIES = 5_000;
const MOST_TEXT = 2_000;
const MOST_NOTE = 8_000;
type Json = Record<string, unknown>;

const isJson = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const at = (value: unknown, ...path: (string | number)[]): unknown =>
  path.reduce<unknown>(
    (one, key) =>
      typeof key === "number"
        ? Array.isArray(one)
          ? one[key]
          : undefined
        : isJson(one) && Object.hasOwn(one, key)
          ? one[key]
          : undefined,
    value,
  );
const list = (value: unknown, ...path: (string | number)[]): unknown[] => {
  const found = at(value, ...path);
  return Array.isArray(found) ? found : found === undefined ? [] : [found];
};
const cut = (text: string, most: number): string =>
  text.length > most ? `${text.slice(0, most)}…` : text;
/** A text, a number or a yes, without what is not written. */
const said = (value: unknown, ...path: (string | number)[]): string => {
  const found = at(value, ...path);
  if (typeof found === "number" || typeof found === "boolean") return String(found);
  return typeof found === "string"
    ? cut(found.replace(/[^\P{C}\t\n]/gu, "").trim(), MOST_TEXT)
    : "";
};
/** What a code says: its words, and the code when it is one that people read. */
const concept = (value: unknown): string => {
  const codings = list(value, "coding");
  const words =
    said(value, "text") || codings.map((one) => said(one, "display")).find(Boolean) || "";
  const code = codings
    .filter((one) => /icd-10|icd-11|atc|cvx/i.test(said(one, "system")))
    .map((one) => said(one, "code"))
    .find(Boolean);
  const any = codings.map((one) => said(one, "code")).find(Boolean) ?? "";
  return [code && !words.startsWith(code) ? code : "", words || (code ? "" : any)]
    .filter(Boolean)
    .join(" ");
};
const statusOf = (value: unknown): string =>
  said(value, "coding", 0, "code") ||
  said(value, "text") ||
  (typeof value === "string" ? value : "");
const quantity = (value: unknown): string =>
  [said(value, "comparator"), said(value, "value"), said(value, "unit") || said(value, "code")]
    .filter(Boolean)
    .join(" ");
const valueOf = (one: unknown): string =>
  quantity(at(one, "valueQuantity")) ||
  concept(at(one, "valueCodeableConcept")) ||
  ["valueString", "valueInteger", "valueBoolean", "valueDateTime", "valueTime"]
    .map((key) => said(one, key))
    .find(Boolean) ||
  "";
const nameOf = (value: unknown): string => said(value, "display") || said(value, "reference");
const notes = (one: unknown): string[] => list(one, "note").map((note) => said(note, "text"));
/** Only the words of what was written to be seen in a browser. */
const wordsOf = (html: unknown): string => {
  if (typeof html !== "string") return "";
  const words = html
    .slice(0, 5 * MOST_NOTE)
    .replace(/<(br|\/p|\/li|\/tr|\/div|\/h\d)[^<>]*>/gi, "\n")
    .replace(/<[^<>]*>/g, " ")
    .replace(
      /&(lt|gt|quot|apos|nbsp|#39);/g,
      (_, name: string) =>
        ({ lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" })[name]!,
    )
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .replace(/[^\P{C}\t\n]/gu, "")
    .trim();
  return cut(words, MOST_NOTE);
};

/** What it says of a line that changes what it means, in the words of HL7, translated here. */
const MEANS: Record<string, string> = {
  inactive: "Ya no está activo",
  resolved: "Resuelto",
  remission: "En remisión",
  refuted: "Descartado",
  unconfirmed: "Sin confirmar",
  provisional: "Presuntivo",
  differential: "Diagnóstico diferencial",
  stopped: "Suspendido",
  cancelled: "Cancelado",
  "on-hold": "En pausa",
  "not-taken": "No lo toma",
  "not-done": "No se hizo",
  preliminary: "Resultado preliminar",
  registered: "Resultado pendiente",
  completed: "",
  active: "",
  final: "",
  confirmed: "",
  finished: "",
  amended: "Corregido",
  corrected: "Corregido",
  high: "Riesgo alto",
  low: "",
  "unable-to-assess": "",
  unknown: "",
};
const meaning = (code: string): string => (code ? (MEANS[code] ?? code) : "");
/** Those that change what is done with it. */
const CAREFUL = new Set([
  "refuted",
  "unconfirmed",
  "stopped",
  "cancelled",
  "not-taken",
  "not-done",
  "preliminary",
  "registered",
]);

type Draft = {
  text: string;
  when?: string;
  more?: (string | false)[];
  states?: string[];
  care?: string;
};
const dosage = (one: unknown): string[] =>
  list(one, "dosageInstruction")
    .concat(list(one, "dosage"))
    .map((dose) => said(dose, "text"));
const medicine = (one: unknown): string =>
  concept(at(one, "medicationCodeableConcept")) || nameOf(at(one, "medicationReference"));
const when = (one: unknown, ...keys: string[]): string =>
  keys.map((key) => said(one, key) || said(one, key, "start")).find(Boolean) ?? "";

const READ: Record<string, { part: string; line: (one: Json) => Draft }> = {
  AllergyIntolerance: {
    part: "allergies",
    line: (one) => ({
      text: concept(one.code),
      when: when(one, "onsetDateTime", "recordedDate"),
      states: [
        statusOf(one.clinicalStatus),
        statusOf(one.verificationStatus),
        said(one, "criticality"),
      ],
      more: [
        ...list(one, "reaction").flatMap((reaction) =>
          list(reaction, "manifestation").map(concept),
        ),
        ...notes(one),
      ],
    }),
  },
  Condition: {
    part: "conditions",
    line: (one) => ({
      text: concept(one.code),
      when: when(one, "onsetDateTime", "onsetPeriod", "recordedDate"),
      states: [statusOf(one.clinicalStatus), statusOf(one.verificationStatus)],
      more: [concept(one.severity), nameOf(one.recorder), ...notes(one)],
    }),
  },
  MedicationStatement: {
    part: "medicines",
    line: (one) => ({
      text: medicine(one),
      when: when(one, "effectiveDateTime", "effectivePeriod", "dateAsserted"),
      states: [said(one, "status")],
      more: [...dosage(one), ...notes(one)],
    }),
  },
  MedicationRequest: {
    part: "medicines",
    line: (one) => ({
      text: medicine(one),
      when: when(one, "authoredOn"),
      states: [said(one, "status")],
      care: one.doNotPerform === true ? "Dice que NO se dé" : "",
      more: [...dosage(one), nameOf(one.requester), ...notes(one)],
    }),
  },
  Immunization: {
    part: "vaccines",
    line: (one) => ({
      text: concept(one.vaccineCode),
      when: when(one, "occurrenceDateTime") || said(one, "occurrenceString"),
      states: [said(one, "status")],
      more: notes(one),
    }),
  },
  Procedure: {
    part: "procedures",
    line: (one) => ({
      text: concept(one.code),
      when: when(one, "performedDateTime", "performedPeriod"),
      states: [said(one, "status")],
      more: notes(one),
    }),
  },
  Observation: {
    part: "results",
    line: (one) => ({
      text: [concept(one.code), valueOf(one)].filter(Boolean).join(": "),
      when: when(one, "effectiveDateTime", "effectivePeriod", "issued"),
      states: [said(one, "status")],
      more: [
        ...list(one, "component").map((part) =>
          [concept(at(part, "code")), valueOf(part)].filter(Boolean).join(": "),
        ),
        concept(at(one, "interpretation", 0)),
        concept(one.dataAbsentReason),
        ...notes(one),
      ],
    }),
  },
  DiagnosticReport: {
    part: "results",
    line: (one) => ({
      text: [concept(one.code), said(one, "conclusion")].filter(Boolean).join(": "),
      when: when(one, "effectiveDateTime", "effectivePeriod", "issued"),
      states: [said(one, "status")],
    }),
  },
  FamilyMemberHistory: {
    part: "family",
    line: (one) => ({
      text: [
        concept(one.relationship),
        list(one, "condition")
          .map((of) => concept(at(of, "code")))
          .join(", "),
      ]
        .filter(Boolean)
        .join(": "),
      when: said(one, "date"),
      more: notes(one),
    }),
  },
  Encounter: {
    part: "attentions",
    line: (one) => ({
      text:
        [...list(one, "reasonCode").map(concept), ...list(one, "type").map(concept)]
          .filter(Boolean)
          .join(" · ") ||
        said(one, "class", "display") ||
        said(one, "class", "code"),
      when: when(one, "period"),
      states: [said(one, "status")],
      more: [
        nameOf(one.serviceProvider),
        ...list(one, "diagnosis").map((of) => said(of, "condition", "display")),
      ],
    }),
  },
  Composition: {
    part: "notes",
    line: (one) => ({
      text: said(one, "title") || concept(one.type),
      when: said(one, "date"),
      states: [said(one, "status")],
      more: list(one, "section").map((part) =>
        [said(part, "title"), wordsOf(at(part, "text", "div"))].filter(Boolean).join(": "),
      ),
    }),
  },
};
/** In the order they are read: what may harm goes first. */
const ORDER = [
  "allergies",
  "conditions",
  "medicines",
  "vaccines",
  "procedures",
  "results",
  "family",
  "attentions",
  "notes",
];
/** They are of who wrote it and where, and it is said in each line. */
const AROUND = new Set([
  "Patient",
  "Organization",
  "Practitioner",
  "PractitionerRole",
  "Location",
  "Medication",
]);

const PAPERS = new Map(COUNTRIES.map((code) => [longCountry(code), code]));
function paperOf(one: unknown): ForeignPaper[] {
  const number = said(one, "value");
  if (!number || number.length > 60) return [];
  const system = said(one, "system").toLowerCase();
  const code = list(one, "type", "coding").map((type) => said(type, "code"));
  const name = said(one, "type", "text") || code.find(Boolean) || "";
  const passport = /passport-([a-z]{3})$/.exec(system)?.[1]?.toUpperCase();
  if (passport) return [{ type: "passport", number, country: PAPERS.get(passport) ?? "", name }];
  if (system.endsWith("/sid/cedula")) return [{ type: "national", number, country: "", name }];
  return [{ type: "other", number, country: "", name }];
}

export function readForeign(text: string): ForeignRecord {
  let bundle: unknown;
  try {
    bundle = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new UnreadableFile("El archivo no es HL7 FHIR en JSON.");
  }
  if (said(bundle, "resourceType") !== "Bundle")
    throw new UnreadableFile("El archivo no es HL7 FHIR en JSON.");
  const entries = list(bundle, "entry");
  if (entries.length > MOST_ENTRIES) throw new UnreadableFile("El archivo es demasiado grande.");
  const resources = entries.flatMap((entry) => {
    const resource = at(entry, "resource");
    return isJson(resource) ? [{ url: said(entry, "fullUrl"), resource }] : [];
  });
  const patients = resources.filter(({ resource }) => resource.resourceType === "Patient");
  if (!patients.length) throw new UnreadableFile("El archivo no dice de qué paciente es.");
  if (patients.length > 1) throw new UnreadableFile("El archivo es de más de un paciente.");
  const [{ url, resource: patient }] = patients as [(typeof patients)[0]];
  const own = new Set([url, `Patient/${said(patient, "id")}`, `urn:uuid:${said(patient, "id")}`]);

  const parts = new Map<string, ForeignLine[]>();
  const unread = new Map<string, number>();
  const skip = (kind: string) => unread.set(kind, (unread.get(kind) ?? 0) + 1);
  for (const { resource } of resources) {
    for (const key of ["subject", "patient", "beneficiary"]) {
      const to = said(resource, key, "reference");
      if (to && !own.has(to) && !own.has(to.split("/").slice(-2).join("/")))
        throw new UnreadableFile("El archivo es de más de un paciente.");
    }
    const kind = said(resource, "resourceType")
      .replace(/[^A-Za-z]/g, "")
      .slice(0, 60);
    if (AROUND.has(kind)) continue;
    const how = Object.hasOwn(READ, kind) ? READ[kind] : undefined;
    const draft = how?.line(resource);
    const states = draft?.states ?? [];
    // What its own system says was written by mistake is not shown.
    if (
      !how ||
      !draft?.text ||
      [...states, said(resource, "status")].includes("entered-in-error")
    ) {
      skip(kind || "?");
      continue;
    }
    // By the standard, what carries one of these may mean the opposite to who does not know it.
    const strange =
      list(resource, "modifierExtension").length > 0 || said(resource, "implicitRules") !== "";
    const line: ForeignLine = {
      text: draft.text.slice(0, MOST_TEXT),
      when: draft.when ?? "",
      more: [
        draft.care ?? "",
        strange
          ? "Lleva una salvedad que Grafiatris no entiende: confírmalo con quien lo escribió"
          : "",
        ...states.map(meaning),
        ...(draft.more ?? []).map((one) => one || ""),
      ].filter((one, index, all) => one && all.indexOf(one) === index),
      care: strange || Boolean(draft.care) || states.some((one) => CAREFUL.has(one)),
    };
    const had = parts.get(how.part);
    if (had) had.push(line);
    else parts.set(how.part, [line]);
  }

  const names = list(patient, "name");
  const name = names.find((one) => said(one, "use") === "official") ?? names[0];
  const given = list(name, "given")
    .map((one) => said(one))
    .filter(Boolean)
    .join(" ");
  const family = said(name, "family");
  return {
    who: {
      given: given || (family ? "" : said(name, "text")),
      family,
      born: /^\d{4}-\d{2}-\d{2}$/.test(said(patient, "birthDate"))
        ? said(patient, "birthDate")
        : "",
      gender: said(patient, "gender"),
      papers: list(patient, "identifier").flatMap(paperOf).slice(0, 20),
    },
    written: said(bundle, "timestamp"),
    parts: ORDER.flatMap((id) => {
      const lines = parts.get(id);
      return lines
        ? [{ id, lines: lines.sort((one, other) => other.when.localeCompare(one.when)) }]
        : [];
    }),
    unread: [...unread].map(([kind, count]) => ({ kind, count })),
  };
}
