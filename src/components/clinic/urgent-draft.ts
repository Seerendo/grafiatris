import {
  numberFits,
  PREGNANCY_ANSWERS,
  PREGNANCY_NUMBERS,
  PREGNANCY_TEXTS,
  type Area,
  type Cause,
  type Coming,
  type EventKind,
  type InjuryKind,
  type PregnancyAnswer,
  type PregnancyNumber,
  type PregnancyText,
  type Side,
  type Urgent,
} from "@/domain/clinic-urgent";
import { readNumber } from "@/domain/clinic-nursing";
import { uuid } from "@/lib/uuid";
import { today } from "./text";

/** What the attention of an emergency says besides, as it is being written. */
export type Answer = "" | "yes" | "no";
export type InjuryDraft = {
  id: string;
  kind: InjuryKind | "";
  area: Area | "";
  side: Side;
  note: string;
};
export type UrgentDraft = {
  coming: Coming | "";
  cause: Cause | "";
  event: {
    /** Null while what is written is not a day. */
    day: string | null;
    time: string;
    place: string;
    address: string;
    kinds: EventKind[];
    custody: Answer;
    notified: Answer;
    breath: boolean;
    alcohol: string;
    note: string;
  };
  noSigns: boolean;
  noHistory: boolean;
  trauma: string;
  injuries: InjuryDraft[];
  /** Whether it applies to them. */
  pregnant: Answer;
  numbers: Partial<Record<PregnancyNumber, string>>;
  answers: Partial<Record<PregnancyAnswer, Answer>>;
  texts: Partial<Record<PregnancyText, string>>;
  last: string | null;
  pregnancyNote: string;
};

export const newInjury = (): InjuryDraft => ({
  id: uuid(),
  kind: "",
  area: "",
  side: "front",
  note: "",
});
const answer = (one: boolean | undefined): Answer => (one === undefined ? "" : one ? "yes" : "no");
const answered = (one: Answer | undefined) => (one ? one === "yes" : undefined);

export function urgentDraftOf(data?: Urgent): UrgentDraft {
  const { event, pregnancy } = data ?? {};
  return {
    coming: data?.coming ?? "",
    cause: data?.cause ?? "",
    event: {
      day: event?.day ?? "",
      time: event?.time ?? "",
      place: event?.place ?? "",
      address: event?.address ?? "",
      kinds: event?.kinds ?? [],
      custody: answer(event?.custody),
      notified: answer(event?.notified),
      breath: event?.breath ?? false,
      alcohol: event?.alcohol ?? "",
      note: event?.note ?? "",
    },
    noSigns: data?.noSigns ?? false,
    noHistory: data?.noHistory ?? false,
    trauma: data?.trauma ?? "",
    injuries: data?.injuries ?? [],
    pregnant: pregnancy ? "yes" : pregnancy === null ? "no" : "",
    numbers: Object.fromEntries(
      PREGNANCY_NUMBERS.flatMap(([id]) => {
        const value = pregnancy?.numbers[id];
        return value === undefined ? [] : [[id, String(value)]];
      }),
    ),
    answers: Object.fromEntries(
      PREGNANCY_ANSWERS.map(([id]) => [id, answer(pregnancy?.answers[id])]),
    ),
    texts: { ...pregnancy?.texts },
    last: pregnancy?.last ?? "",
    pregnancyNote: pregnancy?.note ?? "",
  };
}

/** One that was added and never written is not there. */
export const writtenInjuries = (list: readonly InjuryDraft[]) =>
  list.filter((one) => one.kind || one.area || one.note.trim());
export const injuryRight = (one: InjuryDraft): boolean => one.kind !== "" && one.area !== "";
export const numberRight = (id: PregnancyNumber, text: string | undefined): boolean => {
  const value = readNumber(text ?? "");
  return value === undefined || (value !== null && numberFits(id, value));
};
const dayRight = (day: string | null) => day !== null && day <= today();

/** What of it is not right, by where it is written. */
export const urgentWrong = (draft: UrgentDraft) => ({
  event: !dayRight(draft.event.day),
  injuries: writtenInjuries(draft.injuries).some((one) => !injuryRight(one)),
  pregnancy:
    draft.pregnant === "yes" &&
    (!dayRight(draft.last) ||
      PREGNANCY_NUMBERS.some(([id]) => !numberRight(id, draft.numbers[id]))),
});

/** What it means, once nothing in it is wrong. */
export function urgentOf(draft: UrgentDraft): Urgent {
  const { event, pregnant } = draft;
  const happened =
    event.kinds.length > 0 ||
    event.breath ||
    [
      event.day,
      event.time,
      event.place,
      event.address,
      event.custody,
      event.notified,
      event.alcohol,
      event.note,
    ].some((one) => one?.trim());
  const given: Urgent = {
    ...(draft.coming ? { coming: draft.coming } : {}),
    ...(draft.cause ? { cause: draft.cause } : {}),
    ...(happened
      ? {
          event: {
            ...event,
            day: event.day || undefined,
            time: event.time || undefined,
            custody: answered(event.custody),
            notified: answered(event.notified),
          },
        }
      : {}),
    noSigns: draft.noSigns,
    noHistory: draft.noHistory,
    trauma: draft.trauma,
    injuries: writtenInjuries(draft.injuries).map((one) => ({
      ...one,
      kind: one.kind as InjuryKind,
      area: one.area as Area,
    })),
  };
  if (pregnant === "no") return { ...given, pregnancy: null };
  if (pregnant === "") return given;
  return {
    ...given,
    pregnancy: {
      numbers: Object.fromEntries(
        PREGNANCY_NUMBERS.flatMap(([id]) => {
          const value = readNumber(draft.numbers[id] ?? "");
          return value === undefined || value === null ? [] : [[id, value]];
        }),
      ),
      answers: Object.fromEntries(
        PREGNANCY_ANSWERS.flatMap(([id]) => {
          const value = answered(draft.answers[id]);
          return value === undefined ? [] : [[id, value]];
        }),
      ),
      texts: Object.fromEntries(
        PREGNANCY_TEXTS.flatMap(([id]) =>
          draft.texts[id]?.trim() ? [[id, draft.texts[id]!.trim()]] : [],
        ),
      ),
      last: draft.last || undefined,
      note: draft.pregnancyNote,
    },
  };
}
