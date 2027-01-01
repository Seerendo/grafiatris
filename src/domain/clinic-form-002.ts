import {
  allergiesOf,
  BACKGROUND_NAMES,
  BOXES,
  boxOf,
  EVERY_NAMES,
  PRIORITY_NAMES,
  REFERRAL_NAMES,
  REGION_NAMES,
  ROUTE_NAMES,
  STUDY_NAMES,
  type Background,
  type BackgroundItem,
  type BackgroundKind,
  type Box,
  type CareRecord,
  type Organ,
  type Region,
} from "./clinic-care.ts";
import type { CatalogDetails } from "./clinic-agenda.ts";
import { shownCode } from "./clinic-codes.ts";
import { ageOn, SEX_NAMES, type Patient } from "./clinic.ts";
import { surnames } from "./clinic-fields.ts";
import { bodyMass, monthsOn, type NursingRecord, type Take } from "./clinic-nursing.ts";
import { isCard } from "./clinic-papers.ts";

/**
 * Form `SNS-MSP/HCU-form.002/2021`, of outpatients (docs/OUTPATIENT.md): what goes in each of its
 * blocks. It is an official one of Ecuador, so its words are in Spanish whatever the language.
 */

/** Of G, by its number. Ours are finer: two of them share a box. */
export const SYSTEMS_002: readonly (readonly [name: string, of: readonly Organ[]])[] = [
  ["PIEL - ANEXOS", ["skin"]],
  ["ÓRGANOS DE LOS SENTIDOS", ["senses"]],
  ["RESPIRATORIO", ["respiratory"]],
  ["CARDIO - VASCULAR", ["heart"]],
  ["DIGESTIVO", ["digestive"]],
  ["GENITO - URINARIO", ["genital", "urinary"]],
  ["MÚSCULO - ESQUELÉTICO", ["bones", "muscles"]],
  ["ENDOCRINO", ["glands"]],
  ["HEMO - LINFÁTICO", ["blood"]],
  ["NERVIOSO", ["nerves"]],
];
/** Of H: fifteen by region (R) and ten by system (S). */
export const REGIONAL_002: readonly (readonly [name: string, of: Region])[] = [
  ["PIEL - FANERAS", "skin"],
  ["CABEZA", "head"],
  ["OJOS", "eyes"],
  ["OÍDOS", "ears"],
  ["NARIZ", "nose"],
  ["BOCA", "mouth"],
  ["OROFARINGE", "throat"],
  ["CUELLO", "neck"],
  ["AXILAS - MAMAS", "breasts"],
  ["TÓRAX", "chest"],
  ["ABDOMEN", "abdomen"],
  ["COLUMNA VERTEBRAL", "spine"],
  ["INGLE-PERINÉ", "pelvis"],
  ["MIEMBROS SUPERIORES", "arms"],
  ["MIEMBROS INFERIORES", "legs"],
];
export const SYSTEMIC_002: readonly (readonly [name: string, of: Region])[] = [
  ["ÓRGANOS DE LOS SENTIDOS", "senses"],
  ["RESPIRATORIO", "respiratory"],
  ["CARDIO - VASCULAR", "heart"],
  ["DIGESTIVO", "digestive"],
  ["GENITAL", "genitals"],
  ["URINARIO", "urinary"],
  ["MÚSCULO - ESQUELÉTICO", "muscles"],
  ["ENDÓCRINO", "glands"],
  ["HEMO - LINFÁTICO", "blood"],
  ["NEUROLÓGICO", "neurological"],
];
/** Where each region goes, as the form numbers it. */
const REGION_NUMBERS = new Map<Region, string>([
  ...REGIONAL_002.map(([, of], at) => [of, `${at + 1}R`] as const),
  ...SYSTEMIC_002.map(([, of], at) => [of, `${at + 1}S`] as const),
]);

export type Form002Source = {
  record: CareRecord;
  /** When it was last written: what was known of the patient later is not of it. */
  written: number;
  patient: Patient;
  background: Background;
  nursing: readonly NursingRecord[];
  institution: string;
  healthCode: string;
  /** Who did it, by the catalogue of its centre. */
  professional: Pick<CatalogDetails, "given" | "family" | "family2" | "card"> | null;
};
type Clock = { day: (at: number) => string; time: (at: number) => string };
type Sign = { day: string; time: string; values: string[] };
export type Form002 = {
  institution: string;
  healthCode: string;
  centre: string;
  history: string;
  file: string;
  names: [family: string, family2: string, given: string, given2: string];
  sex: string;
  age: string;
  reason: string;
  first: boolean;
  personal: { boxes: Box[]; lines: string[] };
  family: { boxes: Box[]; lines: string[] };
  illness: string;
  /** Temperature, pressure, pulse, breathing, weight, height, mass, waist, hemoglobin, glucose, oxygen. */
  signs: Sign[];
  /** By the number of its box. */
  organs: { marked: number[]; lines: string[] };
  exam: { marked: string[]; lines: string[] };
  diagnoses: { name: string; code: string; definitive: boolean }[];
  plan: string[];
  day: string;
  time: string;
  professional: { given: string; family: string; family2: string; card: string; signs: string };
  gaps: ("centre" | "patient" | "professional")[];
};

const join = (parts: readonly (string | undefined | false | null)[], by = ". ") =>
  parts.filter(Boolean).join(by);
const numbered = (box: Box) => BOXES.indexOf(box) + 1;
/** «2020-05-03» as it is written. */
const written = (since: string) => since.split("-").reverse().join("/");
const itemText = (one: BackgroundItem) =>
  join([
    join(
      [
        one.relative && `${one.relative.name}:`,
        one.text,
        one.code && `(${shownCode("icd10", one.code)})`,
        one.since && `desde ${written(one.since)}`,
      ],
      " ",
    ),
    one.reaction,
    one.note,
  ]);

/** Those with a box first, in its order, and then the rest with what they are. */
function boxed(items: readonly BackgroundItem[], kinds: readonly BackgroundKind[]) {
  const said = items
    .filter((one) => kinds.includes(one.kind))
    .map((one) => ({ one, box: one.box ?? boxOf(one.code) ?? ("other" as const) }))
    .sort((a, b) => numbered(a.box) - numbered(b.box));
  return {
    boxes: [...new Set(said.map(({ box }) => box))],
    lines: said.map(({ one, box }) => `${numbered(box)}. ${itemText(one)}`),
  };
}
/** Which of the rest block C asks: of surgery, of obstetrics, of allergies, and what they take. */
const BESIDES: readonly BackgroundKind[] = [
  "allergy",
  "surgery",
  "reproductive",
  "medicine",
  "habit",
];

function signOf({ at, values, position }: Take, months: number | null, clock: Clock): Sign {
  const high = values.systolic ?? values.sittingSystolic ?? values.lyingSystolic;
  const low = values.diastolic ?? values.sittingDiastolic ?? values.lyingDiastolic;
  return {
    day: clock.day(at),
    time: clock.time(at),
    values: [
      values.temperature,
      high !== undefined || low !== undefined ? `${high ?? ""}/${low ?? ""}` : undefined,
      values.pulse,
      values.breaths,
      values.weight,
      values.height,
      bodyMass({ values, position }, months),
      values.waist,
      values.hemoglobin,
      values.glucose,
      values.oxygen,
    ].map((one) => String(one ?? "")),
  };
}

/** What nursing measured for that visit: of its appointment, or that day when there was none. */
const measuredFor = (
  { appointmentId, orgId, start, end }: CareRecord,
  nursing: readonly NursingRecord[],
  clock: Clock,
) =>
  nursing.filter((one) =>
    appointmentId
      ? one.appointmentId === appointmentId
      : !one.appointmentId &&
        one.orgId === orgId &&
        one.start <= end &&
        clock.day(one.start) === clock.day(start),
  );

function planOf({ data }: CareRecord): string[] {
  const { orders, referrals, prescription, advice, instructions, alarm, back } = data;
  return [
    ...orders.map(
      (one) =>
        `Diagnóstico: ${join([`${STUDY_NAMES[one.study]}, ${one.name} (${PRIORITY_NAMES[one.priority].toLowerCase()})`, one.note])}`,
    ),
    ...prescription.map(
      (one) =>
        `Terapéutico: ${join([
          join(
            [
              `${one.medicine}: ${one.dose} ${one.unit}`,
              ROUTE_NAMES[one.route].toLowerCase(),
              EVERY_NAMES[one.every].toLowerCase(),
              one.days ? (one.days === 1 ? "1 día" : `${one.days} días`) : "",
              `cantidad ${one.quantity}`,
            ],
            ", ",
          ),
          one.note,
        ])}`,
    ),
    ...referrals.map((one) => `${REFERRAL_NAMES[one.kind]}: ${join([one.to, one.reason])}`),
    ...(advice.length ? [`Educacional: ${advice.map(({ name }) => name).join("; ")}`] : []),
    ...(instructions ? [`Indicaciones: ${instructions}`] : []),
    ...(alarm ? [`Volver de inmediato si: ${alarm}`] : []),
    ...(back ? [`Próximo control: en ${back === 1 ? "1 día" : `${back} días`}`] : []),
  ];
}

export function form002(source: Form002Source, clock: Clock): Form002 {
  const { record, patient, professional, background } = source;
  const { data } = record;
  const day = clock.day(record.start);
  // As it was known then: nothing that was written later, and what had not ended yet.
  const items = background.items
    .filter((one) => one.at <= source.written)
    .filter(({ ended }) => !ended || ended.at > source.written)
    .map(({ ended: _, ...one }): BackgroundItem => one);
  const personal = boxed(items, ["problem", "illness", "other"]);
  const noAllergy =
    background.allergies === "none" && !allergiesOf({ ...background, items }).length;
  const [family, family2] = surnames(patient);
  const [given = "", ...given2] = patient.given.trim().split(/\s+/);
  const card = patient.documents.find(isCard)?.number ?? "";
  const number = patient.number === null ? "" : String(patient.number);
  const months = monthsOn(patient.born, day);
  const age = patient.born && patient.born <= day ? ageOn(patient.born, day) : null;
  const takes = [
    ...measuredFor(record, source.nursing, clock).flatMap((one) => one.data.takes),
    ...data.takes,
  ].sort((one, other) => one.at - other.at);
  const organs = SYSTEMS_002.flatMap(([, of], at) =>
    data.organs.filter(({ organ }) => of.includes(organ)).map(({ note }) => ({ at: at + 1, note })),
  );
  const order = [...REGION_NUMBERS.keys()];
  const exam = [...data.exam].sort(
    (one, other) => order.indexOf(one.region) - order.indexOf(other.region),
  );
  return {
    institution: source.institution,
    healthCode: source.healthCode,
    centre: record.centre,
    history: card || patient.documents[0]?.number || number,
    file: patient.more.file || number,
    names: [family, family2, given, given2.join(" ")],
    sex: SEX_NAMES[patient.sex],
    age: age
      ? String(age.unit === "y" ? age.count : age.unit === "m" ? Math.floor(age.count / 12) : 0)
      : "",
    reason: data.reason.text,
    first: data.reason.turn === "first",
    personal: {
      boxes: personal.boxes,
      lines: [
        ...personal.lines,
        ...(noAllergy ? ["Alergia: no tiene alergias conocidas"] : []),
        ...BESIDES.flatMap((kind) =>
          items
            .filter((one) => one.kind === kind)
            .map((one) => `${BACKGROUND_NAMES[kind]}: ${itemText(one)}`),
        ),
        ...(items.some((one) => one.group === "embarazada") ? ["Embarazada"] : []),
      ],
    },
    family: boxed(items, ["family"]),
    illness: data.reason.illness,
    signs: takes.map((take) => signOf(take, months, clock)),
    organs: {
      marked: [...new Set(organs.map(({ at }) => at))],
      lines: organs.map(({ at, note }) => `${at}. ${note}`),
    },
    exam: {
      marked: exam.flatMap(({ region, finding }) =>
        finding === "abnormal" ? (REGION_NUMBERS.get(region) ?? []) : [],
      ),
      lines: exam.map(({ region, finding, note }) =>
        join([
          `${REGION_NUMBERS.get(region) ?? REGION_NAMES[region]}: ${note || (finding === "normal" ? "normal" : "")}`,
        ]),
      ),
    },
    diagnoses: [...data.diagnoses]
      .sort((one, other) => Number(other.rank === "main") - Number(one.rank === "main"))
      .map((one) => ({
        name: join([one.name, one.note]),
        code: one.code ? shownCode("icd10", one.code) : "",
        definitive: one.certainty !== "presumptive",
      })),
    plan: planOf(record),
    day,
    time: clock.time(record.start),
    professional: {
      given: professional?.given?.trim().split(/\s+/)[0] ?? "",
      family: professional?.family ?? "",
      family2: professional?.family2 ?? "",
      card: professional?.card ?? "",
      signs: record.actor,
    },
    gaps: [
      ...(source.healthCode ? [] : (["centre"] as const)),
      ...(card ? [] : (["patient"] as const)),
      ...(professional?.given && professional.family && professional.card
        ? []
        : (["professional"] as const)),
    ],
  };
}
