import {
  DETAILS_OF,
  detailsOf,
  ORGANS,
  PRIORITY_GROUP_NAMES,
  REGIONS,
  validAtc,
  validSince,
  type Allergen,
  type AllergyAnswer,
  type BackgroundKind,
  type Blood,
  type Box,
  type CareRecord,
  type Diagnosis,
  type Every,
  type Finding,
  type Organ,
  type Priority,
  type PriorityGroup,
  type Referral,
  type Region,
  type Risk,
  type Route,
  type Severity,
  type Study,
  type Test,
  type Turn,
} from "@/domain/clinic-care";
import type { Appointment } from "@/domain/clinic-agenda";
import { readNumber } from "@/domain/clinic-nursing";
import { uuid } from "@/lib/uuid";
import type { CareInput } from "@/server/clinic/care";
import type { WhereDraft } from "./attention-parts";
import { takeDraft, timeOf, type TakeDraft } from "./nursing-draft";
import { today } from "./text";
import { urgentDraftOf, urgentOf, type UrgentDraft } from "./urgent-draft";
import { dayAt } from "./when";

/** An attention of a physician as it is being written: what a field says, and not yet what it means. */
export type ResultDraft = {
  id: string;
  study: Study;
  name: string;
  /** Null while what is written is not a day. */
  day: string | null;
  text: string;
};
/** When it began, as it is written. */
export type DiagnosisDraft = Omit<Diagnosis, "since"> & { since: string };
export type PrescribedDraft = {
  id: string;
  medicine: string;
  atc: string;
  dose: string;
  unit: string;
  route: Route | "";
  every: Every | "";
  days: string;
  quantity: string;
  note: string;
};
export type OrderDraft = {
  id: string;
  study: Study;
  test?: Test;
  name: string;
  priority: Priority;
  note: string;
};
export type ReferredDraft = { id: string; kind: Referral; to: string; reason: string };
export type BackgroundDraft = {
  id: string;
  kind: BackgroundKind;
  text: string;
  note: string;
  relativeId: string;
  allergen: Allergen | "";
  risk: Risk | "";
  reaction: string;
  severity: Severity | "";
  code: string;
  /** What that code is called. */
  codeName: string;
  /** As it is written: 2020, 5/2020 or 3/5/2020. */
  since: string;
  atc: string;
  group: PriorityGroup | "";
  box: Box | "";
};
/** What is said of the patient, over what was known of them: nursing and physicians write it. */
export type KnownDraft = {
  allergies: AllergyAnswer | "";
  blood: Blood | "";
  add: BackgroundDraft[];
  /** Of those that were there: why it is no longer so. */
  end: Record<string, string>;
};
export const NOTHING_SAID: KnownDraft = { allergies: "", blood: "", add: [], end: {} };
export type CareDraft = WhereDraft &
  KnownDraft & {
    reason: {
      kind: string;
      turn: Turn;
      text: string;
      illness: string;
      companion: string;
      relation: string;
    };
    takes: TakeDraft[];
    organs: Partial<Record<Organ, string>>;
    exam: Partial<Record<Region, { finding: Finding; note: string }>>;
    results: ResultDraft[];
    diagnoses: DiagnosisDraft[];
    prescription: PrescribedDraft[];
    orders: OrderDraft[];
    referrals: ReferredDraft[];
    advice: string[];
    instructions: string;
    alarm: string;
    back: string;
    evolution: string;
    urgent: UrgentDraft;
  };

export const newResult = (): ResultDraft => ({
  id: uuid(),
  study: "lab",
  name: "",
  day: today(),
  text: "",
});
export const newPrescribed = (): PrescribedDraft => ({
  id: uuid(),
  medicine: "",
  atc: "",
  dose: "",
  unit: "",
  route: "mouth",
  every: "",
  days: "",
  quantity: "",
  note: "",
});
export const newOrder = (): OrderDraft => ({
  id: uuid(),
  study: "lab",
  name: "",
  priority: "routine",
  note: "",
});
export const newReferred = (): ReferredDraft => ({
  id: uuid(),
  kind: "inside",
  to: "",
  reason: "",
});
export const newBackground = (kind: BackgroundKind): BackgroundDraft => ({
  id: uuid(),
  kind,
  text: "",
  note: "",
  relativeId: "",
  allergen: "",
  risk: "",
  reaction: "",
  severity: "",
  code: "",
  codeName: "",
  since: "",
  atc: "",
  group: "",
  box: "",
});
export const newDiagnosis = (code: string, name: string, main: boolean): DiagnosisDraft => ({
  code,
  name,
  rank: main ? "main" : "other",
  certainty: "presumptive",
  turn: "first",
  aim: "illness",
  course: "acute",
  since: "",
  note: "",
});

export function careDraftOf(
  record: CareRecord | undefined,
  start: number,
  asked?: Pick<Appointment, "reason">,
): CareDraft {
  const data = record?.data;
  const from = record?.start ?? start;
  return {
    day: dayAt(from),
    from: timeOf(from),
    to: record?.status === "done" ? timeOf(record.end) : "",
    outside: data?.where.outside ?? false,
    placeId: data?.where.place?.id ?? "",
    reason: {
      kind: data?.reason.kind?.id ?? "",
      turn: data?.reason.turn ?? "first",
      // What was said when the appointment was made is a beginning.
      text: data?.reason.text ?? asked?.reason ?? "",
      illness: data?.reason.illness ?? "",
      companion: data?.reason.companion ?? "",
      relation: data?.reason.relation?.id ?? "",
    },
    ...NOTHING_SAID,
    takes: data?.takes.map(takeDraft) ?? [],
    organs: Object.fromEntries(data?.organs.map(({ organ, note }) => [organ, note]) ?? []),
    exam: Object.fromEntries(
      data?.exam.map(({ region, finding, note }) => [region, { finding, note }]) ?? [],
    ),
    results: data?.results ?? [],
    diagnoses: data?.diagnoses.map((one) => ({ ...one, since: writeSince(one.since ?? "") })) ?? [],
    prescription:
      data?.prescription.map((one) => ({
        ...one,
        atc: one.atc ?? "",
        dose: String(one.dose),
        days: one.days === null ? "" : String(one.days),
        quantity: String(one.quantity),
      })) ?? [],
    orders: data?.orders ?? [],
    referrals: data?.referrals ?? [],
    advice: data?.advice.map(({ id }) => id) ?? [],
    instructions: data?.instructions ?? "",
    alarm: data?.alarm ?? "",
    back: data?.back ? String(data.back) : "",
    evolution: data?.evolution ?? "",
    urgent: urgentDraftOf(data?.urgent),
  };
}

const said = (text: string) => text.trim() !== "";
/** «3/5/2020», «5/2020» or «2020» as they are kept; null when it is none of them. */
export function readSince(text: string): string | null {
  const parts = text.trim().split(/[/.-]/);
  if (!said(text)) return "";
  if (parts.length > 3 || parts.some((one) => !/^\d+$/.test(one))) return null;
  const since = parts
    .reverse()
    .map((one) => one.padStart(2, "0"))
    .join("-");
  return validSince(since, today()) ? since : null;
}
export const writeSince = (since: string): string => since.split("-").reverse().join("/");
const atcRight = (text: string) => !said(text) || validAtc(text.trim().toUpperCase());
/** Those that were added and never written are not there. */
export const written = {
  add: (list: readonly BackgroundDraft[]) =>
    list.filter((one) => said(one.text) || said(one.note) || Boolean(one.group)),
  results: (list: readonly ResultDraft[]) => list.filter((one) => said(one.name) || said(one.text)),
  prescription: (list: readonly PrescribedDraft[]) =>
    list.filter(
      (one) => said(one.medicine) || said(one.dose) || said(one.quantity) || said(one.note),
    ),
  orders: (list: readonly OrderDraft[]) => list.filter((one) => said(one.name) || said(one.note)),
  referrals: (list: readonly ReferredDraft[]) =>
    list.filter((one) => said(one.to) || said(one.reason)),
};
/** What a number of a prescription is; null while it is none. */
export const amountOf = (text: string): number | null => {
  const value = readNumber(text);
  return value && value > 0 && value < 10_000 ? value : null;
};
/** Whole days; undefined for none, null while it is not a number of them. */
export const daysOf = (text: string): number | null | undefined => {
  const value = readNumber(text);
  return value === undefined
    ? undefined
    : value !== null && Number.isInteger(value) && value > 0 && value < 1_000
      ? value
      : null;
};
export const lineRight = {
  add: (one: BackgroundDraft) =>
    (said(one.text) || one.kind === "priority") &&
    (one.kind !== "allergy" || one.allergen !== "") &&
    (one.kind !== "priority" || one.group !== "") &&
    (!DETAILS_OF[one.kind].includes("since") || readSince(one.since) !== null) &&
    (one.kind !== "medicine" || atcRight(one.atc)),
  atc: atcRight,
  diagnosis: (one: DiagnosisDraft) => readSince(one.since) !== null,
  results: (one: ResultDraft) =>
    said(one.name) && said(one.text) && Boolean(one.day) && one.day! <= today(),
  prescription: (one: PrescribedDraft) =>
    said(one.medicine) &&
    atcRight(one.atc) &&
    said(one.unit) &&
    amountOf(one.dose) !== null &&
    amountOf(one.quantity) !== null &&
    one.route !== "" &&
    one.every !== "" &&
    daysOf(one.days) !== null,
  orders: (one: OrderDraft) => said(one.name),
  referrals: (one: ReferredDraft) => said(one.to) && said(one.reason),
};

export const knownWrong = ({ add, end }: KnownDraft): boolean =>
  written.add(add).some((one) => !lineRight.add(one)) ||
  Object.values(end).some((why) => !why.trim());
export const knownInput = ({
  allergies,
  blood,
  add,
  end,
}: KnownDraft): CareInput["background"] => ({
  ...(allergies ? { allergies } : {}),
  ...(blood ? { blood } : {}),
  add: written.add(add).map(({ relativeId, codeName: _, ...one }) => ({
    id: one.id,
    kind: one.kind,
    text: one.kind === "priority" && one.group ? PRIORITY_GROUP_NAMES[one.group] : one.text,
    note: one.note,
    ...detailsOf({
      kind: one.kind,
      allergen: one.allergen || undefined,
      risk: one.risk || undefined,
      reaction: one.reaction.trim(),
      severity: one.severity || undefined,
      code: one.code,
      since: readSince(one.since) ?? "",
      atc: one.atc.trim().toUpperCase(),
      group: one.group || undefined,
      box: one.box || undefined,
    }),
    ...(one.kind === "family" && relativeId ? { relativeId } : {}),
  })),
  end: Object.entries(end).map(([id, why]) => ({ id, why })),
});

/** What it means, once nothing in it is wrong. */
export function careInput(
  draft: CareDraft,
  takes: CareInput["data"]["takes"],
  /** Whether it is of an emergency. */
  urgent: boolean,
): Pick<CareInput, "background" | "data" | "day"> {
  return {
    day: draft.day,
    background: knownInput(draft),
    data: {
      reason: {
        ...draft.reason,
        kind: draft.reason.kind ? { id: draft.reason.kind } : null,
        relation: draft.reason.relation ? { id: draft.reason.relation } : null,
      },
      takes,
      organs: ORGANS.flatMap((organ) =>
        draft.organs[organ] === undefined ? [] : [{ organ, note: draft.organs[organ] }],
      ),
      exam: REGIONS.flatMap((region) =>
        draft.exam[region] ? [{ region, ...draft.exam[region] }] : [],
      ),
      results: written.results(draft.results).map((one) => ({ ...one, day: one.day! })),
      diagnoses: draft.diagnoses.map((one) => ({
        ...one,
        since: readSince(one.since) || undefined,
      })),
      prescription: written.prescription(draft.prescription).map((one) => ({
        ...one,
        atc: one.atc.trim().toUpperCase() || undefined,
        dose: amountOf(one.dose)!,
        quantity: amountOf(one.quantity)!,
        days: daysOf(one.days) ?? null,
        route: one.route as Route,
        every: one.every as Every,
      })),
      orders: written.orders(draft.orders),
      referrals: written.referrals(draft.referrals),
      advice: draft.advice,
      instructions: draft.instructions,
      alarm: draft.alarm,
      back: daysOf(draft.back) ?? null,
      evolution: draft.evolution,
      where: {
        outside: draft.outside,
        ...(draft.outside && draft.placeId ? { placeId: draft.placeId } : {}),
      },
      ...(urgent ? { urgent: urgentOf(draft.urgent) } : {}),
    },
  };
}
