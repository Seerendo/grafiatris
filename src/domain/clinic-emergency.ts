import type { ChosenCondition } from "./clinic-triage-list.ts";
import { fits, VITALS, type Take, type Vital, type VitalId } from "./clinic-nursing.ts";

/** Emergencia: who came, how urgent they are, and how they left (docs/EMERGENCY.md). */

const pairs = <Id extends string>(list: readonly (readonly [Id, string])[]) => ({
  ids: list.map(([id]) => id) as [Id, ...Id[]],
  names: Object.fromEntries(list) as Record<Id, string>,
});

/** The colours and their order are the same everywhere; the minutes are of each centre. */
export const LEVELS = [1, 2, 3, 4, 5] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_NAMES: Record<Level, string> = {
  1: "Inmediato",
  2: "Muy urgente",
  3: "Urgente",
  4: "Normal",
  5: "No urgente",
};
export const LEVEL_COLORS: Record<Level, string> = {
  1: "Rojo",
  2: "Naranja",
  3: "Amarillo",
  4: "Verde",
  5: "Azul",
};
export type Scale = {
  /** Until they are seen, by level, since they arrived. */
  minutes: number[];
  /** Until they have a level. */
  triage: number;
  /** How long they may be seen, and then be under observation. */
  boxes: number;
  observation: number;
  /** The places of the service, by their names. */
  areas: string[];
  version: number;
};
/**
 * Of Acuerdo 5169, but for the fifth, who goes to outpatients with no time given, and for that of
 * the triage.
 */
export const FIRST_SCALE: Scale = {
  minutes: [0, 10, 60, 120, 240],
  triage: 10,
  boxes: 240,
  observation: 720,
  areas: ["Reanimación", "Atención inmediata", "Observación", "Primer contacto"],
  version: 0,
};
export const MOST_MINUTES = 1_440;
/** Less than 23 hours, whatever the centre says. */
export const LONGEST_STAY = 1_380;
export const MOST_AREAS = 30;
export const MOST_AREA = 60;
const stayRight = (one: number) => Number.isInteger(one) && one >= 30 && one <= LONGEST_STAY;
export const scaleRight = ({
  minutes,
  triage,
  boxes,
  observation,
  areas,
}: Omit<Scale, "version">): boolean =>
  stayRight(boxes) &&
  stayRight(observation) &&
  areas.length <= MOST_AREAS &&
  areas.every((one) => one.trim() === one && one !== "" && one.length <= MOST_AREA) &&
  new Set(areas.map((one) => one.toLowerCase())).size === areas.length &&
  minutes.length === LEVELS.length &&
  minutes.every(
    (one, at) =>
      Number.isInteger(one) && one >= (minutes[at - 1] ?? 0) && one >= 0 && one <= MOST_MINUTES,
  ) &&
  Number.isInteger(triage) &&
  triage >= 1 &&
  triage <= 60;

export const { ids: ARRIVALS, names: ARRIVAL_NAMES } = pairs([
  ["walking", "Por sus medios"],
  ["ambulance", "Ambulancia"],
  ["transport", "Otro transporte"],
  ["custody", "Custodia policial"],
]);
export type ArrivalWay = (typeof ARRIVALS)[number];
export type Arrival = {
  /** What tells them from the rest while nobody knows who they are. */
  label: string;
  way: ArrivalWay;
  /** Who brought them, and how to call them. */
  broughtBy: string;
  phone: string;
  /** Who tells it: them, who came with them, a paper. */
  source?: string;
  /** Where they were sent from. */
  sentBy?: string;
  /** What they say it is. */
  reason: string;
};

export const { ids: AIRWAYS, names: AIRWAY_NAMES } = pairs([
  ["clear", "Libre"],
  ["blocked", "Obstruida"],
]);
export const { ids: BREATHINGS, names: BREATHING_NAMES } = pairs([
  ["normal", "Sin dificultad"],
  ["distress", "Con dificultad"],
  ["none", "No respira"],
]);
export const { ids: CIRCULATIONS, names: CIRCULATION_NAMES } = pairs([
  ["normal", "Sin compromiso"],
  ["bleeding", "Hemorragia profusa"],
  ["shock", "Signos de choque"],
  ["none", "Sin pulso"],
]);
export const { ids: PUPILS, names: PUPIL_NAMES } = pairs([
  ["reactive", "Reactiva"],
  ["slow", "Lenta"],
  ["fixed", "No reactiva"],
]);
export type Airway = (typeof AIRWAYS)[number];
export type Breathing = (typeof BREATHINGS)[number];
export type Circulation = (typeof CIRCULATIONS)[number];
export type Pupil = (typeof PUPILS)[number];

/** The Glasgow scale, by its parts: how much the best answer of each is. */
export const GLASGOW = { eyes: 4, verbal: 5, motor: 6 } as const;
export type Glasgow = Record<keyof typeof GLASGOW, number>;
export const GLASGOW_NAMES: Record<keyof typeof GLASGOW, string> = {
  eyes: "Respuesta ocular",
  verbal: "Respuesta verbal",
  motor: "Respuesta motora",
};
export const glasgowOf = ({ eyes, verbal, motor }: Glasgow): number => eyes + verbal + motor;

/** What is measured at the door, at any age: weight and height wait. */
const MEASURED: readonly VitalId[] = [
  "systolic",
  "diastolic",
  "pulse",
  "breaths",
  "temperature",
  "oxygen",
  "pain",
  "glucose",
];
export const TRIAGE_VITALS: readonly Vital[] = MEASURED.map((id) =>
  VITALS.find((one) => one.id === id)!,
);

export type TriageData = {
  reason: string;
  airway: Airway;
  breathing: Breathing;
  circulation: Circulation;
  take: Take;
  glasgow?: Glasgow;
  pupils?: { left?: Pupil; right?: Pupil };
  /** Of the capillaries, in seconds. */
  refill?: number;
  /** The one of the list of the centre that gave the level, if it has one. */
  condition?: ChosenCondition;
  /** Why that level, in the words of who chose it. */
  why: string;
};
/** Without a condition that says it, or against it, the level has to be explained. */
export const needsWhy = (level: Level, condition?: { level: Level }): boolean =>
  condition?.level !== level;
/** What is wrong with what was measured; nothing measured needs its reason, but in the first level. */
export function triageFaults(take: Take, level: Level | null) {
  const { systolic, diastolic } = take.values;
  const known = new Set<string>(MEASURED);
  return {
    wrong: TRIAGE_VITALS.filter((one) => {
      const value = take.values[one.id];
      return value !== undefined && !fits(one, value);
    }).map(({ id }) => id),
    strange: Object.keys(take.values).some((id) => !known.has(id)),
    over: systolic !== undefined && diastolic !== undefined && diastolic >= systolic,
    empty:
      level !== 1 &&
      !take.missing &&
      !Object.values(take.values).some((value) => value !== undefined),
  };
}
export const triageRight = (take: Take, level: Level): boolean => {
  const { wrong, strange, over, empty } = triageFaults(take, level);
  return !wrong.length && !strange && !over && !empty;
};
export type Triage = {
  id: string;
  turn: number;
  level: Level;
  at: number;
  actor: string;
  data: TriageData;
};

export const { ids: LEAVINGS, names: LEAVING_NAMES } = pairs([
  ["home", "Domicilio"],
  ["outpatient", "Consulta externa"],
  ["ward", "Hospitalización"],
  ["referral", "Referencia a otro establecimiento"],
  ["back", "Referencia inversa a otro establecimiento"],
  ["derivation", "Derivación a otro establecimiento"],
  ["against", "Se retira contra la indicación médica"],
  ["died", "Falleció"],
  ["unseen", "Se fue sin ser atendido"],
  ["mistake", "Registrado por error"],
]);
export type LeavingTo = (typeof LEAVINGS)[number];
/** They go to another place, which is to be said. */
export const AWAY: readonly LeavingTo[] = ["referral", "back", "derivation"];
/** To be cared for somewhere, by a service that may be said. */
export const TO_SERVICE: readonly LeavingTo[] = ["ward", "outpatient", ...AWAY];
/** Of who was never seen: whoever is at the door may say it. */
export const UNSEEN: readonly LeavingTo[] = ["unseen", "mistake"];
export const STATES = ["stable", "unstable"] as const;
export type LeavingState = (typeof STATES)[number];
export const STATE_NAMES: Record<LeavingState, string> = {
  stable: "Estable",
  unstable: "Inestable",
};
export type Leaving = {
  to: LeavingTo;
  state?: LeavingState;
  /** Where they are referred to. */
  place: string;
  /** Of there, which one receives them. */
  service?: string;
  /** Of what they died, or what there is to say. */
  note: string;
  /** Off work. */
  days: number | null;
};
export const asksState = (to: LeavingTo): boolean => to !== "died" && !UNSEEN.includes(to);
/** What is missing to let them go; empty when nothing is. */
export function leavingFaults(one: Omit<Leaving, "to"> & { to: LeavingTo | "" }) {
  return {
    to: !one.to,
    state: one.to !== "" && asksState(one.to) && !one.state,
    place: one.to !== "" && AWAY.includes(one.to) && !one.place.trim(),
    note: one.to === "died" && !one.note.trim(),
  };
}

export type EmergencyStatus = "waiting" | "care" | "left";
/** What their place in the list comes from. */
export type Waits = {
  status: EmergencyStatus;
  arrivedAt: number;
  level: Level | null;
  triagedAt: number | null;
};
/** When they are to be seen at the latest; without a level, when they are to have one. */
export const dueAt = ({ arrivedAt, level }: Waits, { minutes, triage }: Scale): number =>
  arrivedAt + (level ? minutes[level - 1]! : triage) * 60_000;
/** Once their time is over they are looked at again, and then each time as much goes by. */
export const againAt = (one: Waits, scale: Scale): number | null =>
  one.status === "waiting" && one.level && one.level > 1 && one.triagedAt !== null
    ? Math.max(dueAt(one, scale), one.triagedAt + scale.minutes[one.level - 1]! * 60_000)
    : null;
/** Until when they may stay where they are being seen, or under observation. */
export const stayUntil = (
  one: { status: EmergencyStatus; careAt: number | null; observedAt: number | null },
  scale: Scale,
): number | null =>
  one.status !== "care"
    ? null
    : one.observedAt !== null
      ? one.observedAt + scale.observation * 60_000
      : one.careAt === null
        ? null
        : one.careAt + scale.boxes * 60_000;
/** Whoever has no level goes first, for nobody knows; then by level, and then who came before. */
export const byUrgency = (one: Waits, other: Waits): number =>
  (one.level ?? 0) - (other.level ?? 0) || one.arrivedAt - other.arrivedAt;

/** How late an arrival may be written, and a leaving taken back. */
export const ARRIVAL_LATE_MS = 86_400_000;

export const EVENTS: Record<string, string> = {
  arrived: "Llegó",
  changed: "Se corrigieron los datos de llegada",
  identified: "Se dijo quién es",
  triaged: "Triaje",
  attended: "Empezó la atención",
  released: "Volvió a la espera",
  placed: "Cambió de área",
  observed: "Pasó a observación",
  unobserved: "Se quitó de observación",
  left: "Egreso",
  reopened: "Se anuló el egreso",
};

/** What each answer of the scale is, the best one first. */
export const GLASGOW_ANSWERS: Record<keyof typeof GLASGOW, readonly string[]> = {
  eyes: ["Espontánea", "Al llamarle", "Al presionar", "No abre los ojos"],
  verbal: ["Orientada", "Confusa", "Palabras sueltas", "Solo sonidos", "No responde"],
  motor: [
    "Obedece órdenes",
    "Localiza el estímulo",
    "Retira",
    "Flexión anormal",
    "Extensión",
    "No se mueve",
  ],
};
