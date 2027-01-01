import {
  BACKGROUND_NAMES,
  BOXES,
  boxOf,
  EVERY_NAMES,
  PRIORITY_NAMES,
  ROUTE_NAMES,
  STUDY_NAMES,
  type BackgroundItem,
  type BackgroundKind,
  type Box,
  type CareRecord,
  type Organ,
  type Region,
} from "./clinic-care.ts";
import { ageOn, SEX_NAMES } from "./clinic.ts";
import {
  diagnosesOf,
  examOf,
  headOf,
  itemText,
  join,
  knownThen,
  referralText,
  toldOf,
  type Clock,
  type FormHead,
  type FormSource,
} from "./clinic-form.ts";
import { bodyMass, monthsOn, type NursingRecord, type Take } from "./clinic-nursing.ts";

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

export type Form002Source = FormSource & { nursing: readonly NursingRecord[] };
type Sign = { day: string; time: string; values: string[] };
export type Form002 = FormHead & {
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
};

const numbered = (box: Box) => BOXES.indexOf(box) + 1;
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
  "injury",
  "childhood",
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
  const { orders, referrals, prescription } = data;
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
    ...referrals.map(referralText),
    ...toldOf(data),
  ];
}

export function form002(source: Form002Source, clock: Clock): Form002 {
  const { record, patient } = source;
  const { data } = record;
  const day = clock.day(record.start);
  const { items, noAllergy } = knownThen(source);
  const personal = boxed(items, ["problem", "illness", "other"]);
  const months = monthsOn(patient.born, day);
  const age = patient.born && patient.born <= day ? ageOn(patient.born, day) : null;
  const takes = [
    ...measuredFor(record, source.nursing, clock).flatMap((one) => one.data.takes),
    ...data.takes,
  ].sort((one, other) => one.at - other.at);
  const organs = SYSTEMS_002.flatMap(([, of], at) =>
    data.organs.filter(({ organ }) => of.includes(organ)).map(({ note }) => ({ at: at + 1, note })),
  );
  return {
    ...headOf(source),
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
    exam: examOf(data.exam, REGION_NUMBERS),
    diagnoses: diagnosesOf(data.diagnoses),
    plan: planOf(record),
    day,
    time: clock.time(record.start),
  };
}
