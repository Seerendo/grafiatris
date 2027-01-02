import { foldText } from "./search-text.ts";

/** The words and the rules that server and browser share (docs/DESIGN.md). */
export const SEXES = ["female", "male", "transfemale", "transmale", "other", "unknown"] as const;
export type Sex = (typeof SEXES)[number];
export const SEX_NAMES: Record<Sex, string> = {
  female: "Mujer",
  male: "Hombre",
  transfemale: "Transfemenino",
  transmale: "Transmasculino",
  other: "Otro",
  unknown: "No consta",
};

/**
 * `type` is one of the catalogue (domain/clinic-agenda.ts). What it was called is kept with it, so
 * it is still said when that changes.
 */
export type PatientDocument = {
  type: string;
  number: string;
  name?: string;
  code?: string;
  /** Who gave a passport, by its code of ISO 3166. */
  country?: string;
};
const OLD_NAMES: Record<string, [name: string, code: string]> = {
  national: ["Documento nacional", "NI"],
  passport: ["Pasaporte", "PPN"],
  other: ["Otro documento", "U"],
};
/** Those of before HL7's, still kept with whoever was registered then. */
const OLD_CODES: Record<string, string> = {
  "national CED": "NI",
  "national DN": "NI",
  "passport PAS": "PPN",
  "visa VIS": "VS",
  "other OTR": "U",
};
export const documentName = ({ type, name }: PatientDocument): string =>
  name ?? OLD_NAMES[type]?.[0] ?? "Documento";
export const documentCode = ({ type, code }: PatientDocument): string =>
  OLD_CODES[`${type} ${code}`] ?? code ?? OLD_NAMES[type]?.[1] ?? "";

export type PatientContact = { name: string; relation: string; phone: string; address: string };
/** Who a patient is: all of it is sealed. */
export type PatientData = {
  /** Nobody knows yet who they are. */
  unidentified: boolean;
  given: string;
  family: string;
  sex: Sex;
  /** YYYY-MM-DD. */
  born: string | null;
  /** The date was worked out from an age, or is not certain. */
  bornAbout: boolean;
  documents: PatientDocument[];
  phone: string;
  email: string;
  address: string;
  /** Who to call. */
  contacts: PatientContact[];
  /** The rest, by the names of domain/clinic-fields.ts. Of a catalogue, the id of its line. */
  more: Record<string, string>;
};
export type Patient = PatientData & {
  id: string;
  /** Of their record. Without one they are only a person: every patient is one too. */
  number: number | null;
  version: number;
  createdAt: number;
  updatedAt: number;
};
/** Somebody of the family of another, as they are named there. */
export type Relative = { id: string; number: number | null; name: string };
/** Once it was written by hand. What says none of them stays as it was written. */
const DISABILITIES = [
  /^(discapacidad )?fisic/,
  /^(discapacidad )?intelect/,
  /^(discapacidad )?auditi/,
  /^(discapacidad )?visual/,
  /^(discapacidad )?psicosoc/,
];
function withDisability(more: Record<string, string>): Record<string, string> {
  const said = foldText(more.disability ?? "").trim();
  // Of two of them, none is chosen for whoever wrote it.
  const at = / (y|e) |[,;/+]/.test(said) ? -1 : DISABILITIES.findIndex((one) => one.test(said));
  return at < 0 ? more : { ...more, disability: `disability-0${at + 1}` };
}
/** What was kept, with what there was not when it was written. */
export function readPatientData(text: string): PatientData {
  const { contactName, contactRelation, contactPhone, ...data } = JSON.parse(
    text,
  ) as PatientData & {
    contactName?: string;
    contactRelation?: string;
    contactPhone?: string;
  };
  const old = {
    name: contactName ?? "",
    relation: contactRelation ?? "",
    phone: contactPhone ?? "",
  };
  return {
    ...data,
    contacts:
      data.contacts ?? (old.name || old.relation || old.phone ? [{ ...old, address: "" }] : []),
    more: withDisability(data.more ?? {}),
  };
}
export const PATIENT_ORDERS = ["-updated", "updated", "number", "-number"] as const;
export type PatientOrder = (typeof PATIENT_ORDERS)[number];

/** Where people are cared for, and the institution its patients are of. */
export type ClinicCentre = { id: string; name: string; institution: string };

/** What the log of accesses says was done. */
export const ACCESS_NAMES: Record<string, string> = {
  list: "Lo vio en una lista",
  search: "Lo vio al buscar",
  open: "Abrió sus datos",
  accesses: "Vio quién lo ha visto",
  visits: "Vio sus atenciones",
  person: "Lo registró como persona",
  create: "Lo registró como paciente",
  match: "Lo encontró al registrar su documento",
  change: "Cambió sus datos",
  arrive: "Registró una llegada",
  move: "Cambió el estado de una atención",
  edit: "Cambió los datos de una atención",
  agenda: "Vio sus citas",
  book: "Le dio una cita",
  rebook: "Cambió su cita",
  nursing: "Vio lo que hizo enfermería",
  nurse: "Registró una atención de enfermería",
  renurse: "Corrigió una atención de enfermería",
  emergency: "Vio su paso por emergencia",
  triage: "Registró un triaje",
  audit: "Revisó un triaje suyo",
  reason: "Escribió un motivo para ver su historia",
  record: "Vio su historia clínica",
  export: "Exportó su historia clínica",
  print: "Imprimió el formulario de su atención",
  found: "Otro sistema preguntó si es paciente",
  missed: "Otro sistema preguntó por su documento con otra fecha de nacimiento",
  sent: "Otro sistema recibió su historia clínica",
  foreign: "Le añadió una historia de otro sistema",
  unforeign: "Quitó una historia de otro sistema",
  pair: "Propuso unir sus historias",
  different: "Dijo que son dos personas distintas",
  join: "Unió sus historias",
  part: "Separó sus historias",
  draft: "Escribió en una atención médica sin terminar",
  practise: "Terminó una atención médica",
  repractise: "Corrigió una atención médica",
};
/** Why somebody opens the record of a patient they are not attending. */
export const REASON_KINDS = ["walkin", "emergency", "opinion", "results", "other"] as const;
export type ReasonKind = (typeof REASON_KINDS)[number];
export const REASON_NAMES: Record<ReasonKind, string> = {
  walkin: "Vino sin cita",
  emergency: "Urgencia",
  opinion: "Me pidieron una opinión",
  results: "Seguimiento o resultados",
  other: "Otro motivo",
};
/** They say it by themselves, and there may be no time to write more. */
export const NOTELESS: readonly ReasonKind[] = ["walkin", "emergency"];
export const REASON_REVIEWS = ["right", "wrong"] as const;
export type ReasonReview = (typeof REASON_REVIEWS)[number];
export const REVIEW_NAMES: Record<ReasonReview, string> = {
  right: "Justificado",
  wrong: "No justificado",
};
export type AccessReason = {
  seq: number;
  id: string;
  patient: Patient;
  kind: ReasonKind;
  note: string;
  actor: string;
  /** Written by who looks at it: somebody else reviews it. */
  mine: boolean;
  at: number;
  /** Whether they attended the patient while it lasted. */
  attended: boolean;
  review: ReasonReview | null;
  reviewer: string;
};

export type ClinicAccess = {
  seq: number;
  action: string;
  actor: string;
  at: number;
  centre: string;
};

export const fullName = ({ given, family }: Pick<PatientData, "given" | "family">): string =>
  [given, family].filter(Boolean).join(" ");

/** Whether a date of birth exists and is of somebody who may be alive. */
export function validBirth(born: string, today = new Date().toISOString().slice(0, 10)): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(born)) return false;
  const date = new Date(`${born}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== born) return false;
  return born <= today && Number(today.slice(0, 4)) - Number(born.slice(0, 4)) <= 130;
}

/** The age on a day: days in the first month, months until two years, and then years. */
export function ageOn(born: string, today: string): { count: number; unit: "d" | "m" | "y" } {
  const [y, m, d] = born.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = today.split("-").map(Number) as [number, number, number];
  const months = (ty - y) * 12 + (tm - m) - (td < d ? 1 : 0);
  if (months < 1)
    return {
      count: Math.max(0, Math.round((Date.parse(today) - Date.parse(born)) / 86_400_000)),
      unit: "d",
    };
  return months < 24 ? { count: months, unit: "m" } : { count: Math.floor(months / 12), unit: "y" };
}

const words = (text: string): string[] => foldText(text).match(/[\p{L}\p{N}]+/gu) ?? [];
export const documentKey = (number: string): string => words(number).join("");

const SHORTEST = 2;
const LONGEST = 20;
const starts = (word: string): string[] => {
  const found: string[] = [];
  for (let size = SHORTEST; size <= Math.min(word.length, LONGEST); size++)
    found.push(word.slice(0, size));
  return found;
};

/** What a patient is found by, before the digest: how each word and document starts, and the date. */
export function patientTerms(data: PatientData): string[] {
  const names = words(`${fullName(data)} ${data.more.socialName ?? ""}`);
  const terms = [
    ...names.flatMap((word) => starts(word).map((start) => `n:${start}`)),
    ...names.map((word) => `w:${word.slice(0, LONGEST)}`),
    ...data.documents.flatMap(({ number }) => starts(documentKey(number)).map((one) => `n:${one}`)),
    ...(data.born ? [`b:${data.born}`] : []),
  ];
  return [...new Set(terms)];
}

/** Of what is written to search, what each patient has to have; null if it is too little. */
export function searchTerms(query: string): string[] | null {
  let rest = query.trim();
  const terms: string[] = [];
  rest = rest
    .replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (_, y, m, d) => (terms.push(`b:${y}-${m}-${d}`), " "))
    .replace(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/g, (_, d, m, y) => {
      terms.push(`b:${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
      return " ";
    });
  for (const part of rest.split(/\s+/)) {
    // With digits it may be a document, written with its dashes or without them.
    const list = /\d/.test(part) ? [documentKey(part)] : words(part);
    for (const word of list) if (word.length >= SHORTEST) terms.push(`n:${word.slice(0, LONGEST)}`);
  }
  return terms.length ? [...new Set(terms)] : null;
}
