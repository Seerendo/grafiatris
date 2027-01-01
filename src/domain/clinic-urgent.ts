import type { LeavingState } from "./clinic-emergency.ts";

/**
 * What the attention of an emergency says besides that of any other (docs/EMERGENCY.md): what form
 * 008 of Ecuador asks. All of it may be left unsaid, and whatever was written before has none.
 */

const pairs = <Id extends string>(list: readonly (readonly [Id, string])[]) => ({
  ids: list.map(([id]) => id) as [Id, ...Id[]],
  names: Object.fromEntries(list) as Record<Id, string>,
});

/** How they were when they came. */
export const { ids: COMINGS, names: COMING_NAMES } = pairs<LeavingState | "dead">([
  ["stable", "Estable"],
  ["unstable", "Inestable"],
  ["dead", "Sin vida"],
]);
export type Coming = (typeof COMINGS)[number];
export const { ids: CAUSES, names: CAUSE_NAMES } = pairs([
  ["trauma", "Trauma"],
  ["clinical", "Causa clínica"],
  ["obstetric", "Causa gineco-obstétrica"],
  ["surgical", "Causa quirúrgica"],
  ["other", "Otra"],
]);
export type Cause = (typeof CAUSES)[number];

/** In the order of form 008: eight, seven and eight. */
export const { ids: EVENT_KINDS, names: EVENT_KIND_NAMES } = pairs([
  ["traffic", "Accidente de tránsito"],
  ["fall", "Caída"],
  ["burn", "Quemadura"],
  ["bite", "Mordedura"],
  ["drowning", "Ahogamiento"],
  ["object", "Cuerpo extraño"],
  ["crush", "Aplastamiento"],
  ["accident", "Otro accidente"],
  ["gun", "Violencia por arma de fuego"],
  ["blade", "Violencia por arma cortopunzante"],
  ["fight", "Violencia por riña"],
  ["family", "Violencia familiar"],
  ["physical", "Presunta violencia física"],
  ["psychological", "Presunta violencia psicológica"],
  ["sexual", "Presunta violencia sexual"],
  ["alcohol", "Intoxicación alcohólica"],
  ["food", "Intoxicación alimentaria"],
  ["drugs", "Intoxicación por drogas"],
  ["gas", "Inhalación de gases"],
  ["intoxication", "Otra intoxicación"],
  ["sting", "Picadura"],
  ["poison", "Envenenamiento"],
  ["anaphylaxis", "Anafilaxia"],
]);
export type EventKind = (typeof EVENT_KINDS)[number];
/** What other systems are told apart, for it harms whoever it is said of. */
const DELICATE: readonly EventKind[] = [
  "gun",
  "blade",
  "fight",
  "family",
  "physical",
  "psychological",
  "sexual",
  "alcohol",
  "drugs",
];

/** An accident, violence or poisoning. */
export type HappenedEvent = {
  /** YYYY-MM-DD and HH:MM, as much as is known. */
  day?: string;
  time?: string;
  place: string;
  address: string;
  kinds: EventKind[];
  custody?: boolean;
  /** Whether whoever has to know was told. */
  notified?: boolean;
  /** Their breath smells of alcohol, and what was measured of it. */
  breath: boolean;
  alcohol: string;
  note: string;
};

/** Numbered as form 008 of 2008 does. */
export const { ids: INJURIES, names: INJURY_NAMES } = pairs([
  ["penetrating", "Herida penetrante"],
  ["cut", "Herida cortante"],
  ["open", "Fractura expuesta"],
  ["closed", "Fractura cerrada"],
  ["object", "Cuerpo extraño"],
  ["bleeding", "Hemorragia"],
  ["bite", "Mordedura"],
  ["sting", "Picadura"],
  ["scrape", "Excoriación"],
  ["lump", "Deformidad o masa"],
  ["bruise", "Hematoma"],
  ["redness", "Eritema o inflamación"],
  ["sprain", "Luxación o esguince"],
  ["burn", "Quemadura"],
  ["other", "Otra"],
]);
export type InjuryKind = (typeof INJURIES)[number];
export const injuryNumber = (kind: InjuryKind): number => INJURIES.indexOf(kind) + 1;
/** Where, on a drawing 100 wide and 220 high seen from the front: their right is on the left. */
const PLACES = [
  ["head", "Cabeza", 50, 15],
  ["neck", "Cuello", 50, 34],
  ["shoulder-right", "Hombro derecho", 29, 44],
  ["shoulder-left", "Hombro izquierdo", 71, 44],
  ["chest-right", "Tórax, lado derecho", 41, 56],
  ["chest-left", "Tórax, lado izquierdo", 59, 56],
  ["abdomen", "Abdomen", 50, 80],
  ["pelvis", "Pelvis", 50, 102],
  ["arm-right", "Brazo derecho", 24, 62],
  ["arm-left", "Brazo izquierdo", 76, 62],
  ["forearm-right", "Antebrazo derecho", 18, 86],
  ["forearm-left", "Antebrazo izquierdo", 82, 86],
  ["hand-right", "Mano derecha", 13, 109],
  ["hand-left", "Mano izquierda", 87, 109],
  ["thigh-right", "Muslo derecho", 40, 128],
  ["thigh-left", "Muslo izquierdo", 60, 128],
  ["knee-right", "Rodilla derecha", 40, 154],
  ["knee-left", "Rodilla izquierda", 60, 154],
  ["leg-right", "Pierna derecha", 40, 179],
  ["leg-left", "Pierna izquierda", 60, 179],
  ["foot-right", "Pie derecho", 38, 209],
  ["foot-left", "Pie izquierdo", 62, 209],
] as const;
export const { ids: AREAS, names: AREA_NAMES } = pairs(
  PLACES.map(([id, name]) => [id, name] as const),
);
export type Area = (typeof PLACES)[number][0];
export const { ids: SIDES, names: SIDE_NAMES } = pairs([
  ["front", "Por delante"],
  ["back", "Por detrás"],
]);
export type Side = (typeof SIDES)[number];
/** Seen from behind, their right is on the right. */
export function spotOf(area: Area, side: Side): { x: number; y: number } {
  const [, , x, y] = PLACES.find(([id]) => id === area)!;
  return { x: side === "front" ? x : 100 - x, y };
}
export type Injury = { id: string; kind: InjuryKind; area: Area; side: Side; note: string };

/** What is counted or measured of a pregnancy, and between what it can be. */
export const PREGNANCY_NUMBERS = [
  ["pregnancies", "Gestas", 0, 30, 0],
  ["births", "Partos", 0, 30, 0],
  ["abortions", "Abortos", 0, 30, 0],
  ["caesareans", "Cesáreas", 0, 15, 0],
  ["weeks", "Semanas de gestación", 0, 45, 1],
  ["heart", "Frecuencia cardíaca fetal", 0, 300, 0],
  ["fundus", "Altura del fondo uterino (cm)", 0, 60, 1],
  ["dilation", "Dilatación (cm)", 0, 10, 1],
  ["effacement", "Borramiento (%)", 0, 100, 0],
  ["score", "Score mamá", 0, 50, 0],
] as const satisfies readonly (readonly [string, string, number, number, number])[];
export type PregnancyNumber = (typeof PREGNANCY_NUMBERS)[number][0];
export const PREGNANCY_ANSWERS = [
  ["movement", "Movimiento fetal"],
  ["membranes", "Ruptura de membranas"],
  ["pelvis", "Pelvis viable"],
  ["bleeding", "Sangrado vaginal"],
  ["contractions", "Contracciones"],
] as const;
export type PregnancyAnswer = (typeof PREGNANCY_ANSWERS)[number][0];
export const PREGNANCY_TEXTS = [
  ["since", "Tiempo desde la ruptura", 60],
  ["presentation", "Presentación", 60],
  ["station", "Plano", 40],
] as const;
export type PregnancyText = (typeof PREGNANCY_TEXTS)[number][0];
export type Pregnancy = {
  numbers: Partial<Record<PregnancyNumber, number>>;
  answers: Partial<Record<PregnancyAnswer, boolean>>;
  texts: Partial<Record<PregnancyText, string>>;
  /** The first day of the last period. */
  last?: string;
  note: string;
};

export type Urgent = {
  coming?: Coming;
  cause?: Cause;
  event?: HappenedEvent;
  /** They were looked for, and there were none. */
  noSigns: boolean;
  /** They were asked, and there is nothing to write. */
  noHistory: boolean;
  /** The examination of a trauma or of somebody critical. */
  trauma: string;
  injuries: Injury[];
  /** `null`: it does not apply to them. */
  pregnancy?: Pregnancy | null;
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const realDay = (day: string, today: string) =>
  /^(19|20)\d{2}-\d{2}-\d{2}$/.test(day) &&
  new Date(`${day}T00:00:00Z`).toJSON()?.startsWith(day) === true &&
  day <= today;
export const numberFits = (id: PregnancyNumber, value: number): boolean => {
  const [, , least, most, decimals] = PREGNANCY_NUMBERS.find(([one]) => one === id)!;
  return value >= least && value <= most && Number(value.toFixed(decimals)) === value;
};
/** Whether it may be kept: no day to come, and no number that cannot be. */
export const urgentRight = ({ event, pregnancy }: Urgent, today: string): boolean =>
  (!event?.day || realDay(event.day, today)) &&
  (!event?.time || TIME.test(event.time)) &&
  (!pregnancy?.last || realDay(pregnancy.last, today)) &&
  Object.entries(pregnancy?.numbers ?? {}).every(
    ([id, value]) => value === undefined || numberFits(id as PregnancyNumber, value),
  );
export const isDelicate = ({ event, pregnancy }: Urgent): boolean =>
  Boolean(pregnancy) ||
  Boolean(event && (event.breath || event.alcohol || event.custody)) ||
  (event?.kinds ?? []).some((one) => DELICATE.includes(one));

const yes = (one: boolean | undefined) => (one === undefined ? "" : one ? "sí" : "no");
const told = (list: readonly (readonly [string, string | number | undefined])[]): string[] =>
  list.flatMap(([name, value]) => (value === undefined || value === "" ? [] : `${name}: ${value}`));
/** In words, for a document that has no boxes. It is in Spanish, as all of the record. */
export const urgentText = {
  event: ({ event }: Urgent): string[] =>
    event
      ? [
          event.kinds.map((one) => EVENT_KIND_NAMES[one]).join("; "),
          ...told([
            ["Cuándo", [event.day, event.time].filter(Boolean).join(" ")],
            ["Lugar", event.place],
            ["Dirección", event.address],
            ["Custodia policial", yes(event.custody)],
            ["Notificación", yes(event.notified)],
            ["Aliento alcohólico", event.breath ? "sí" : ""],
            ["Alcocheck", event.alcohol],
          ]),
          event.note,
        ].filter(Boolean)
      : [],
  injuries: ({ injuries }: Urgent): string[] =>
    injuries.map(({ kind, area, side, note }) =>
      [
        `${INJURY_NAMES[kind]}: ${AREA_NAMES[area].toLowerCase()}, ${SIDE_NAMES[side].toLowerCase()}`,
        note,
      ]
        .filter(Boolean)
        .join(". "),
    ),
  pregnancy: ({ pregnancy }: Urgent): string[] =>
    pregnancy
      ? [
          ...told([
            ...PREGNANCY_NUMBERS.map(([id, name]) => [name, pregnancy.numbers[id]] as const),
            ["Fecha de última menstruación", pregnancy.last],
            ...PREGNANCY_ANSWERS.map(([id, name]) => [name, yes(pregnancy.answers[id])] as const),
            ...PREGNANCY_TEXTS.map(([id, name]) => [name, pregnancy.texts[id]] as const),
          ]),
          pregnancy.note,
        ].filter(Boolean)
      : [],
};
