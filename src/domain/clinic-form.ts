import {
  allergiesOf,
  REFERRAL_NAMES,
  REGION_NAMES,
  type Background,
  type BackgroundItem,
  type CareData,
  type CareRecord,
  type Diagnosis,
  type Region,
} from "./clinic-care.ts";
import type { CatalogDetails } from "./clinic-agenda.ts";
import { shownCode } from "./clinic-codes.ts";
import { surnames } from "./clinic-fields.ts";
import type { Patient } from "./clinic.ts";
import { isCard } from "./clinic-papers.ts";

/**
 * What the official forms of Ecuador have in common (docs/OUTPATIENT.md, docs/EMERGENCY.md). Their
 * words are in Spanish whatever the language.
 */

export type FormSource = {
  record: CareRecord;
  /** When it was last written: what was known of the patient later is not of it. */
  written: number;
  patient: Patient;
  background: Background;
  institution: string;
  healthCode: string;
  /** Who did it, by the catalogue of its centre. */
  professional: Pick<CatalogDetails, "given" | "family" | "family2" | "card"> | null;
};
export type Clock = { day: (at: number) => string; time: (at: number) => string };

export const join = (parts: readonly (string | undefined | false | null)[], by = ". ") =>
  parts.filter(Boolean).join(by);
/** What a box has when it is chosen. */
export const mark = (on: boolean) => (on ? "X" : "");
/** «2020-05-03» as it is written. */
const spelled = (since: string) => since.split("-").reverse().join("/");
export const itemText = (one: BackgroundItem) =>
  join([
    join(
      [
        one.relative && `${one.relative.name}:`,
        one.text,
        one.code && `(${shownCode("icd10", one.code)})`,
        one.since && `desde ${spelled(one.since)}`,
      ],
      " ",
    ),
    one.reaction,
    one.note,
  ]);

/** As it was known then: nothing that was written later, and what had not ended yet. */
export function knownThen({ background, written }: Pick<FormSource, "background" | "written">) {
  const items = background.items
    .filter((one) => one.at <= written)
    .filter(({ ended }) => !ended || ended.at > written)
    .map(({ ended: _, ...one }): BackgroundItem => one);
  return {
    items,
    noAllergy: background.allergies === "none" && !allergiesOf({ ...background, items }).length,
  };
}

/** Of whom, where and by whom it is. */
export function headOf({ record, patient, professional, ...source }: FormSource) {
  const [family, family2] = surnames(patient);
  const [given = "", ...given2] = patient.given.trim().split(/\s+/);
  const card = patient.documents.find(isCard)?.number ?? "";
  const number = patient.number === null ? "" : String(patient.number);
  return {
    institution: source.institution,
    healthCode: source.healthCode,
    centre: record.centre,
    history: card || patient.documents[0]?.number || number,
    file: patient.more.file || number,
    names: [family, family2, given, given2.join(" ")] as [string, string, string, string],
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
export type FormHead = ReturnType<typeof headOf>;

/** Each region with its number in the form, or with its name if it has none there. */
export function examOf(exam: CareData["exam"], numbers: ReadonlyMap<Region, string>) {
  const order = [...numbers.keys()];
  const sorted = [...exam].sort(
    (one, other) => order.indexOf(one.region) - order.indexOf(other.region),
  );
  return {
    marked: sorted.flatMap(({ region, finding }) =>
      finding === "abnormal" ? (numbers.get(region) ?? []) : [],
    ),
    lines: sorted.map(
      ({ region, finding, note }) =>
        `${numbers.get(region) ?? REGION_NAMES[region]}: ${note || (finding === "normal" ? "normal" : "")}`,
    ),
  };
}
export const diagnosesOf = (diagnoses: readonly Diagnosis[]) =>
  [...diagnoses]
    .sort((one, other) => Number(other.rank === "main") - Number(one.rank === "main"))
    .map((one) => ({
      name: join([one.name, one.note]),
      code: one.code ? shownCode("icd10", one.code) : "",
      definitive: one.certainty !== "presumptive",
    }));
export const referralText = (one: CareData["referrals"][number]) =>
  `${REFERRAL_NAMES[one.kind]}: ${join([one.to, one.reason])}`;
/** What the patient is told to do. */
export const toldOf = ({ advice, instructions, alarm, back }: CareData): string[] => [
  ...(advice.length ? [`Educacional: ${advice.map(({ name }) => name).join("; ")}`] : []),
  ...(instructions ? [`Indicaciones: ${instructions}`] : []),
  ...(alarm ? [`Volver de inmediato si: ${alarm}`] : []),
  ...(back ? [`Próximo control: en ${back === 1 ? "1 día" : `${back} días`}`] : []),
];
