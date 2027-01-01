import type { Urgent } from "./clinic-urgent.ts";
import type { Named, NursingPlace, Take } from "./clinic-nursing.ts";

/** Atención médica: the clinical record of a patient (docs/DESIGN.md). */

const pairs = <Id extends string>(list: readonly (readonly [Id, string])[]) => ({
  ids: list.map(([id]) => id) as [Id, ...Id[]],
  names: Object.fromEntries(list) as Record<Id, string>,
});

/** What is true of a patient beyond one attention. */
export const { ids: BACKGROUNDS, names: BACKGROUND_NAMES } = pairs([
  ["allergy", "Alergia"],
  ["problem", "Problema de salud"],
  ["illness", "Enfermedad pasada"],
  ["surgery", "Cirugía"],
  ["injury", "Traumatismo"],
  ["childhood", "Antecedente pediátrico"],
  ["medicine", "Medicación habitual"],
  ["habit", "Hábito"],
  ["family", "Antecedente familiar"],
  ["reproductive", "Salud sexual y reproductiva"],
  ["priority", "Grupo de atención prioritaria"],
  ["other", "Otro"],
]);
export type BackgroundKind = (typeof BACKGROUNDS)[number];

/** What an allergy is to, which is the first thing another system asks of it. */
export const { ids: ALLERGENS, names: ALLERGEN_NAMES } = pairs([
  ["medication", "Medicamento"],
  ["food", "Alimento"],
  ["environment", "Ambiente"],
  ["biologic", "Producto biológico"],
]);
export type Allergen = (typeof ALLERGENS)[number];
/** How much harm another contact may do. */
export const { ids: RISKS, names: RISK_NAMES } = pairs([
  ["low", "Bajo"],
  ["high", "Alto"],
  ["unable-to-assess", "No se puede valorar"],
]);
export type Risk = (typeof RISKS)[number];
export const { ids: SEVERITIES, names: SEVERITY_NAMES } = pairs([
  ["mild", "Leve"],
  ["moderate", "Moderada"],
  ["severe", "Grave"],
]);
export type Severity = (typeof SEVERITIES)[number];
/** Those of article 35 of the Constitution of Ecuador that are of their health. */
export const { ids: PRIORITY_GROUPS, names: PRIORITY_GROUP_NAMES } = pairs([
  ["embarazada", "Mujer embarazada"],
  ["enfermedad-catastrofica", "Enfermedad catastrófica o de alta complejidad"],
  ["victima-violencia", "Víctima de violencia doméstica, sexual o maltrato infantil"],
]);
export type PriorityGroup = (typeof PRIORITY_GROUPS)[number];

/** The ten boxes of form 002 of Ecuador for what they or their family have had. */
export const { ids: BOXES, names: BOX_NAMES } = pairs([
  ["heart", "Cardiopatía"],
  ["pressure", "Hipertensión"],
  ["brain", "Enfermedad cerebrovascular"],
  ["glands", "Endócrino metabólico"],
  ["cancer", "Cáncer"],
  ["tuberculosis", "Tuberculosis"],
  ["mind", "Enfermedad mental"],
  ["infection", "Enfermedad infecciosa"],
  ["malformation", "Malformación"],
  ["other", "Otro"],
]);
export type Box = (typeof BOXES)[number];
/** By the chapters and blocks of ICD-10. The first that has it. */
const BOX_CODES: readonly (readonly [Box, RegExp])[] = [
  ["pressure", /^I1[0-5]/],
  ["brain", /^(I6\d|G4[56])/],
  ["heart", /^I([034]\d|2\d|5[012])/],
  ["glands", /^E/],
  ["cancer", /^(C|D0)/],
  ["tuberculosis", /^(A1[5-9]|B90)/],
  ["mind", /^F/],
  ["infection", /^[AB]/],
  ["malformation", /^Q/],
];
/** The one a diagnosis goes in, which whoever writes it may change. */
export const boxOf = (code: string | undefined): Box | undefined =>
  code ? (BOX_CODES.find(([, has]) => has.test(code))?.[0] ?? "other") : undefined;

/** What each kind says besides its words. What was written before any of it has none. */
export type BackgroundDetails = {
  allergen?: Allergen;
  risk?: Risk;
  reaction?: string;
  severity?: Severity;
  /** Of ICD-10. */
  code?: string;
  /** Since when, as much as is known: a year, a month or a day. */
  since?: string;
  /** Of ATC: what the medicine is made of. */
  atc?: string;
  group?: PriorityGroup;
  box?: Box;
};
export type BackgroundDetail = keyof BackgroundDetails;
export const DETAILS_OF: Record<BackgroundKind, readonly BackgroundDetail[]> = {
  allergy: ["allergen", "risk", "reaction", "severity", "since"],
  problem: ["code", "box", "severity", "since"],
  illness: ["code", "box", "since"],
  surgery: ["since"],
  injury: ["since"],
  childhood: ["since"],
  medicine: ["atc", "since"],
  habit: [],
  family: ["code", "box"],
  reproductive: [],
  priority: ["group", "since"],
  other: [],
};
/** Only what is of its kind, and is said. */
export const detailsOf = (one: BackgroundDetails & { kind: BackgroundKind }): BackgroundDetails =>
  Object.fromEntries(DETAILS_OF[one.kind].flatMap((key) => (one[key] ? [[key, one[key]]] : [])));

/** A year, a month or a day, and none that is to come. */
export const validSince = (said: string, today: string): boolean =>
  /^(19|20)\d{2}(-(0[1-9]|1[0-2])(-\d{2})?)?$/.test(said) &&
  (said.length < 10 || new Date(`${said}T00:00:00Z`).toJSON()?.startsWith(said) === true) &&
  said <= today.slice(0, said.length);
/** The one of a substance, or of its group where that is all there is. */
export const validAtc = (code: string): boolean => /^[A-Z]\d{2}[A-Z]{2}(\d{2})?$/.test(code);
/** What is wrong with what is added, if anything. */
export function detailsFault(
  one: BackgroundDetails & { kind: BackgroundKind },
  today: string,
): string | undefined {
  if (one.kind === "allergy" && !one.allergen) return "Elige a qué es la alergia.";
  if (one.kind === "priority" && !one.group) return "Elige el grupo de atención prioritaria.";
  if (one.since && !validSince(one.since, today))
    return "Escribe desde cuándo como año, mes/año o día/mes/año.";
  if (one.atc && !validAtc(one.atc)) return "El código ATC no es válido.";
  return undefined;
}

export type BackgroundItem = BackgroundDetails & {
  id: string;
  kind: BackgroundKind;
  text: string;
  note: string;
  /** Of whom in their family. */
  relative: Named | null;
  /** Who said it, and when it was written. */
  actor: string;
  at: number;
  /** It is no longer so, and why. Nothing is taken away. */
  ended?: { why: string; actor: string; at: number };
};
/** «None» is an answer, which is not the same as not having asked. */
export const { ids: ALLERGY_ANSWERS, names: ALLERGY_NAMES } = pairs([
  ["none", "No tiene alergias conocidas"],
  ["unknown", "No se pudo saber"],
]);
export type AllergyAnswer = (typeof ALLERGY_ANSWERS)[number];
export const BLOODS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export type Blood = (typeof BLOODS)[number];
export type Background = {
  allergies: AllergyAnswer | null;
  /** Their blood group, with who wrote it. */
  blood: { type: Blood; actor: string; at: number } | null;
  items: BackgroundItem[];
};
export const NO_BACKGROUND: Background = { allergies: null, blood: null, items: [] };
export type BackgroundChange = {
  allergies?: AllergyAnswer;
  blood?: Blood;
  add: (BackgroundDetails & {
    id: string;
    kind: BackgroundKind;
    text: string;
    note: string;
    relativeId?: string;
  })[];
  end: { id: string; why: string }[];
};
export const allergiesOf = ({ items }: Background): BackgroundItem[] =>
  items.filter((one) => one.kind === "allergy" && !one.ended);
/** Whether somebody has asked about allergies. */
export const allergiesKnown = (background: Background): boolean =>
  background.allergies !== null || allergiesOf(background).length > 0;

/** Applied over what there is by now: two people adding at once both stay. */
export function changeBackground(
  had: Background,
  change: BackgroundChange,
  by: { actor: string; at: number },
  relative: (id: string) => Named,
): Background {
  const known = new Set(had.items.map(({ id }) => id));
  const ends = new Map(change.end.map(({ id, why }) => [id, why]));
  const items: BackgroundItem[] = [
    ...had.items.map((one) => {
      const why = ends.get(one.id);
      return why === undefined || one.ended ? one : { ...one, ended: { why, ...by } };
    }),
    // The same one sent twice is one.
    ...change.add
      .filter(({ id }) => !known.has(id))
      .map(({ id, kind, text, note, relativeId, ...details }) => ({
        id,
        kind,
        text,
        note,
        ...detailsOf({ kind, ...details }),
        relative: kind === "family" && relativeId ? relative(relativeId) : null,
        ...by,
      })),
  ];
  const next = {
    allergies: change.allergies ?? had.allergies,
    blood:
      change.blood && change.blood !== had.blood?.type ? { type: change.blood, ...by } : had.blood,
    items,
  };
  // With an allergy that was written, «none» is no longer an answer.
  return allergiesOf(next).length ? { ...next, allergies: null } : next;
}

export const { ids: ORGANS, names: ORGAN_NAMES } = pairs([
  ["senses", "Órganos de los sentidos"],
  ["respiratory", "Respiratorio"],
  ["heart", "Cardiovascular"],
  ["digestive", "Digestivo"],
  ["genital", "Genital"],
  ["urinary", "Urinario"],
  ["bones", "Óseo y articular"],
  ["muscles", "Muscular"],
  ["nerves", "Nervioso"],
  ["glands", "Endocrino"],
  ["blood", "Sangre y linfático"],
  ["skin", "Piel y anexos"],
]);
export type Organ = (typeof ORGANS)[number];
export const { ids: REGIONS, names: REGION_NAMES } = pairs([
  ["general", "Estado general"],
  ["skin", "Piel y faneras"],
  ["head", "Cabeza"],
  ["eyes", "Ojos"],
  ["ears", "Oídos"],
  ["nose", "Nariz"],
  ["mouth", "Boca"],
  ["throat", "Orofaringe"],
  ["neck", "Cuello"],
  ["chest", "Tórax"],
  ["breasts", "Axilas y mamas"],
  ["abdomen", "Abdomen"],
  ["pelvis", "Pelvis, ingle y periné"],
  ["genitals", "Genitales"],
  ["spine", "Columna"],
  ["arms", "Extremidades superiores"],
  ["legs", "Extremidades inferiores"],
  ["senses", "Órganos de los sentidos"],
  ["respiratory", "Sistema respiratorio"],
  ["heart", "Sistema cardiovascular"],
  ["digestive", "Sistema digestivo"],
  ["urinary", "Sistema urinario"],
  ["muscles", "Sistema músculo-esquelético"],
  ["glands", "Sistema endócrino"],
  ["blood", "Sistema hemolinfático"],
  ["neurological", "Neurológico"],
]);
export type Region = (typeof REGIONS)[number];
export const { ids: FINDINGS, names: FINDING_NAMES } = pairs([
  ["normal", "Normal"],
  ["abnormal", "Con hallazgos"],
]);
export type Finding = (typeof FINDINGS)[number];

/** Whether they come for this for the first time. */
export const { ids: TURNS, names: TURN_NAMES } = pairs([
  ["first", "Primera vez"],
  ["later", "Subsecuente"],
]);
export type Turn = (typeof TURNS)[number];
export const { ids: STUDIES, names: STUDY_NAMES } = pairs([
  ["lab", "Laboratorio"],
  ["image", "Imagen"],
  ["pathology", "Anatomía patológica"],
  ["procedure", "Procedimiento diagnóstico"],
]);
export type Study = (typeof STUDIES)[number];
/** Those that form 008 has a box for, in its order; the next ones are interconsultation and others. */
const TEST_LIST = [
  ["blood", "Biometría", "lab"],
  ["urine", "Uroanálisis", "lab"],
  ["chemistry", "Química sanguínea", "lab"],
  ["electrolytes", "Electrolitos", "lab"],
  ["gases", "Gasometría", "lab"],
  ["ecg", "Electrocardiograma", "procedure"],
  ["endoscopy", "Endoscopia", "procedure"],
  ["xray-chest", "Radiografía de tórax", "image"],
  ["xray-abdomen", "Radiografía de abdomen", "image"],
  ["xray-bone", "Radiografía ósea", "image"],
  ["echo-abdomen", "Ecografía de abdomen", "image"],
  ["echo-pelvis", "Ecografía pélvica", "image"],
  ["ct", "Tomografía", "image"],
  ["mri", "Resonancia", "image"],
] as const satisfies readonly (readonly [string, string, Study])[];
export const { ids: TESTS, names: TEST_NAMES } = pairs(
  TEST_LIST.map(([id, name]) => [id, name] as const),
);
export type Test = (typeof TEST_LIST)[number][0];
export const studyOf = (test: Test): Study => TEST_LIST.find(([id]) => id === test)![2];
export const { ids: PRIORITIES, names: PRIORITY_NAMES } = pairs([
  ["routine", "Rutina"],
  ["control", "Control"],
  ["urgent", "Urgente"],
]);
export type Priority = (typeof PRIORITIES)[number];
export const { ids: REFERRALS, names: REFERRAL_NAMES } = pairs([
  ["inside", "Interconsulta"],
  ["out", "Referencia a otro centro"],
  ["back", "Contrarreferencia"],
]);
export type Referral = (typeof REFERRALS)[number];

export const { ids: RANKS, names: RANK_NAMES } = pairs([
  ["main", "Principal"],
  ["other", "Secundario"],
]);
export type Rank = (typeof RANKS)[number];
export const { ids: CERTAINTIES, names: CERTAINTY_NAMES } = pairs([
  ["presumptive", "Presuntivo"],
  ["definitive", "Definitivo"],
  ["proven", "Definitivo, confirmado por laboratorio"],
]);
export type Certainty = (typeof CERTAINTIES)[number];
export const { ids: AIMS, names: AIM_NAMES } = pairs([
  ["illness", "Morbilidad"],
  ["prevention", "Prevención"],
]);
export type Aim = (typeof AIMS)[number];
export const { ids: COURSES, names: COURSE_NAMES } = pairs([
  ["acute", "Agudo"],
  ["chronic", "Crónico"],
]);
export type Course = (typeof COURSES)[number];
export const MOST_OF: Record<Rank, number> = { main: 3, other: 5 };

export const { ids: ROUTES, names: ROUTE_NAMES } = pairs([
  ["mouth", "Oral"],
  ["tongue", "Sublingual"],
  ["vein", "Intravenosa"],
  ["muscle", "Intramuscular"],
  ["under-skin", "Subcutánea"],
  ["breath", "Inhalada"],
  ["skin", "En la piel"],
  ["eye", "En el ojo"],
  ["ear", "En el oído"],
  ["nose", "Nasal"],
  ["rectum", "Rectal"],
  ["vagina", "Vaginal"],
  ["other", "Otra"],
]);
export type Route = (typeof ROUTES)[number];
export const { ids: EVERY, names: EVERY_NAMES } = pairs([
  ["once", "Una sola vez"],
  ["4h", "Cada 4 horas"],
  ["6h", "Cada 6 horas"],
  ["8h", "Cada 8 horas"],
  ["12h", "Cada 12 horas"],
  ["24h", "Cada 24 horas"],
  ["48h", "Cada 48 horas"],
  ["week", "Una vez por semana"],
  ["month", "Una vez al mes"],
  ["needed", "Si lo necesita"],
]);
export type Every = (typeof EVERY)[number];

export type Diagnosis = {
  /** Empty only where no list of diagnoses is loaded. */
  code: string;
  name: string;
  rank: Rank;
  certainty: Certainty;
  turn: Turn;
  aim: Aim;
  course: Course;
  severity?: Severity;
  /** When it began, as much as is known. */
  since?: string;
  note: string;
};
/** Medicine, dose, unit, route, how often and how long, each on its own. */
export type Prescribed = {
  id: string;
  /** What it is, with its strength and its form. */
  medicine: string;
  /** What it is made of, by its code of ATC. */
  atc?: string;
  dose: number;
  unit: string;
  route: Route;
  every: Every;
  /** For how many days; none, when it goes on or is given once. */
  days: number | null;
  /** How much is handed out. */
  quantity: number;
  note: string;
};
export type Result = { id: string; study: Study; name: string; day: string; text: string };
export type Order = {
  id: string;
  study: Study;
  /** One of the common ones. */
  test?: Test;
  name: string;
  priority: Priority;
  note: string;
};
export type Referred = { id: string; kind: Referral; to: string; reason: string };

export type CareData = {
  reason: {
    kind: Named | null;
    turn: Turn;
    /** In the words of the patient, or of who comes with them. */
    text: string;
    illness: string;
    /** Who came with them, and what they are of theirs. */
    companion: string;
    relation: Named | null;
  };
  takes: Take[];
  organs: { organ: Organ; note: string }[];
  exam: { region: Region; finding: Finding; note: string }[];
  results: Result[];
  diagnoses: Diagnosis[];
  prescription: Prescribed[];
  orders: Order[];
  referrals: Referred[];
  advice: Named[];
  /** What to do, when to come back at once, and in how many days otherwise. */
  instructions: string;
  alarm: string;
  back: number | null;
  evolution: string;
  where: NursingPlace;
  /** Of who came to emergency. */
  urgent?: Urgent;
};
export type CareStatus = "draft" | "done";
export type CareRecord = {
  id: string;
  orgId: string;
  centre: string;
  appointmentId: string | null;
  /** The time they came to emergency it is of. */
  emergencyId: string | null;
  status: CareStatus;
  start: number;
  end: number;
  actor: string;
  /** Whether whoever asks wrote it. */
  mine: boolean;
  version: number;
  data: CareData;
};

/** What an attention cannot end without. */
export const CARE_NEEDS = ["reason", "allergies", "diagnoses", "where"] as const;
export type CareNeed = (typeof CARE_NEEDS)[number];
export const CARE_MISSING: Record<CareNeed, string> = {
  reason: "Escribe el motivo de consulta.",
  allergies: "Pregunta por las alergias y anota la respuesta.",
  diagnoses: "Registra al menos un diagnóstico principal.",
  where: "Elige el lugar de atención.",
};
export function careMissing(
  data: {
    reason: { text: string };
    diagnoses: readonly { rank: Rank }[];
    where: { outside: boolean; place: unknown };
  },
  asked: boolean,
): CareNeed[] {
  const has: Record<CareNeed, boolean> = {
    reason: Boolean(data.reason.text.trim()),
    allergies: asked,
    diagnoses: data.diagnoses.some((one) => one.rank === "main"),
    where: !data.where.outside || Boolean(data.where.place),
  };
  return CARE_NEEDS.filter((need) => !has[need]);
}
/** More of a kind of diagnosis than there may be, or the same one twice. */
export const tooMany = (diagnoses: readonly { rank: Rank }[]): Rank | undefined =>
  RANKS.find((rank) => diagnoses.filter((one) => one.rank === rank).length > MOST_OF[rank]);
export const sameDiagnosis = (
  one: { code: string; name: string },
  other: { code: string; name: string },
): boolean =>
  one.code || other.code
    ? one.code === other.code
    : one.name.trim().toLowerCase() === other.name.trim().toLowerCase();
