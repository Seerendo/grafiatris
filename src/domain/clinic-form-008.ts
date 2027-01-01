import {
  BACKGROUND_NAMES,
  EVERY_NAMES,
  PRIORITY_NAMES,
  ROUTE_NAMES,
  TEST_NAMES,
  TESTS,
  type BackgroundItem,
  type Region,
} from "./clinic-care.ts";
import {
  AIRWAY_NAMES,
  glasgowOf,
  LEAVING_NAMES,
  LEVEL_COLORS,
  LEVEL_NAMES,
  PUPIL_NAMES,
  type Arrival,
  type Leaving,
  type LeavingTo,
  type Triage,
} from "./clinic-emergency.ts";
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
import { REGIONAL_002 } from "./clinic-form-002.ts";
import { type NursingRecord, type Take, type VitalId, WAY_NAMES } from "./clinic-nursing.ts";
import { isCard, isPassport } from "./clinic-papers.ts";
import { GROUP_NAMES, priorityGroups } from "./clinic-priority.ts";
import {
  CAUSE_NAMES,
  injuryNumber,
  urgentText,
  type Coming,
  type EventKind,
  type Injury,
  type Pregnancy,
} from "./clinic-urgent.ts";

/**
 * Form `SNS-MSP/HCU-form.008/2021`, of emergency (docs/EMERGENCY.md): what goes in each of its
 * blocks. `extra` is what that of 2008 asked and this one does not: it is not of the official one.
 */

export type Form008Source = FormSource & {
  nursing: readonly NursingRecord[];
  /** What each field of the patient says, with the names of the catalogues. */
  said: Record<string, string>;
  emergency: {
    arrivedAt: number;
    /** Who wrote that they came. */
    admittedBy: string;
    observedAt: number | null;
    leftAt: number | null;
    arrival: Omit<Arrival, "reason">;
    leaving: Leaving | null;
    triageList: readonly Triage[];
  };
};

/** The ten of E, by their number. */
export const HISTORY_008 = [
  "ALÉRGICOS",
  "CLÍNICOS",
  "GINECOLÓGICOS",
  "TRAUMATOLÓGICOS",
  "PEDIÁTRICOS",
  "QUIRÚRGICOS",
  "FARMACOLÓGICOS",
  "HÁBITOS",
  "FAMILIARES",
  "OTROS",
] as const;
/** By the kind it was written as, and a health problem also by its code of ICD-10. */
const historyOf = ({ kind, code = "" }: BackgroundItem): number => {
  const of = {
    allergy: 1,
    problem: 2,
    illness: 2,
    reproductive: 3,
    injury: 4,
    childhood: 5,
    surgery: 6,
    medicine: 7,
    habit: 8,
    family: 9,
    priority: 10,
    other: 10,
  }[kind];
  return of !== 2
    ? of
    : /^[ST]/.test(code)
      ? 4
      : /^P/.test(code)
        ? 5
        : /^(O|N[789])/.test(code)
          ? 3
          : 2;
};
/** The same fifteen regions as form 002, with no letter. */
const REGION_NUMBERS = new Map<Region, string>(
  REGIONAL_002.map(([, of], at) => [of, String(at + 1)]),
);
const CONSULTATION = 15;
const OTHER_TEST = 16;

export const CIVIL_008 = ["SOL", "CAS", "DIV", "VIU", "UN", "U-H", "NA"] as const;
const CIVIL_RULES: readonly (readonly [(typeof CIVIL_008)[number], RegExp])[] = [
  ["SOL", /^solter/i],
  ["CAS", /^casad/i],
  ["DIV", /^divorciad/i],
  ["VIU", /^viud/i],
  ["UN", /^unid/i],
  ["U-H", /unión/i],
  ["NA", /^no /i],
];
export const PAPERS_008 = ["CC/CI", "PAS", "CARNÉ", "S/D"] as const;
export const INSURANCES_008 = ["IESS-G", "IESS-C", "ISSPOL", "ISSFA", "PRIV", "NING"] as const;
/** The first that is true. What may be of the army or of the police is of neither. */
const INSURANCE_RULES: readonly (readonly [(typeof INSURANCES_008)[number] | "", RegExp])[] = [
  ["IESS-C", /campesino/i],
  ["IESS-G", /^IESS/i],
  ["", /FF\. AA\. o ISSPOL/i],
  ["ISSPOL", /ISSPOL/i],
  ["ISSFA", /ISSFA|^FF\. AA\./i],
  ["PRIV", /privad/i],
  ["NING", /^(no aporta|ningun)/i],
];
const ruled = <Id extends string>(
  rules: readonly (readonly [Id, RegExp])[],
  text: string,
): Id | "" => (text ? (rules.find(([, is]) => is.test(text))?.[0] ?? "") : "");

/** What is marked in O. */
export type Left = "alive" | "stable" | "unstable" | "observation" | LeavingTo;
type Row = { name: string; code: string };
export type Form008 = FormHead & {
  admission: {
    day: string;
    by: string;
    /** Whether there already was a record of them. */
    had: boolean;
    paper: (typeof PAPERS_008)[number] | "";
    civil: string;
    sex: string;
    phoneHome: string;
    phone: string;
    born: string;
    birthPlace: string;
    nationality: string;
    age: string;
    ageUnit: "D" | "M" | "A" | "";
    priority?: boolean;
    groups: string;
    ethnicity: string;
    people: string;
    kichwa: string;
    schooling: string;
    schooled: string;
    employer: string;
    occupation: string;
    insurance: string;
    home: { province: string; canton: string; parish: string; district: string };
    street: { main: string; side: string; landmark: string };
    contact: { name: string; relation: string; address: string; phone: string };
    way: "walking" | "ambulance" | "other";
    source: string;
    broughtBy: string;
    broughtPhone: string;
  };
  start: { day: string; time: string; coming?: Coming; reason: string };
  event: {
    day: string;
    time: string;
    place: string;
    address: string;
    kinds: readonly EventKind[];
    custody?: boolean;
    notified?: boolean;
    breath: boolean;
    note: string;
  };
  history: string;
  background: { marked: number[]; none: boolean; lines: string[] };
  illness: string;
  signs: Record<
    | "pressure"
    | "pulse"
    | "breaths"
    | "oxygen"
    | "head"
    | "weight"
    | "height"
    | "glucose"
    | "eyes"
    | "verbal"
    | "motor"
    | "right"
    | "left"
    | "refill",
    string
  > & { none: boolean };
  exam: { marked: string[]; lines: string[] };
  trauma: string;
  /** `null`: it does not apply; nothing, that it was not said. */
  pregnancy?: Pregnancy | null;
  tests: { marked: number[]; none: boolean; lines: string[] };
  presumptive: Row[];
  definitive: Row[];
  medicines: { name: string; route: string; dose: string; every: string; days: string }[];
  plan: string[];
  leaving: { marked: Left[]; place: string; lines: string[]; days: string };
  day: string;
  time: string;
  extra: {
    zone: string;
    schoolYear: string;
    workplace: string;
    sentBy: string;
    cause: string;
    blood: string;
    alcohol: string;
    mind: string;
    airway: string;
    injuries: Injury[];
    injuryLines: string[];
    /** Time, and then temperature, pressure, pulse, breathing and oxygen. */
    takes: string[][];
    triages: string[];
    service: string;
    death: string;
  };
  missing: ("coming" | "leaving" | "insurance")[];
};

const pressureOf = ({ values }: Take) => {
  const high = values.systolic ?? values.sittingSystolic ?? values.lyingSystolic;
  const low = values.diastolic ?? values.sittingDiastolic ?? values.lyingDiastolic;
  return high === undefined && low === undefined ? "" : `${high ?? ""}/${low ?? ""}`;
};
/** What was measured since they came until they left, the first one first. */
function takesOf({ record, emergency, nursing }: Form008Source): Take[] {
  const until = Math.max(record.end, emergency.leftAt ?? 0);
  return [
    ...emergency.triageList.map(({ data }) => data.take),
    ...nursing
      .filter(
        (one) =>
          !one.appointmentId &&
          one.orgId === record.orgId &&
          one.start >= emergency.arrivedAt &&
          one.start <= until,
      )
      .flatMap(({ data }) => data.takes),
    ...record.data.takes,
  ].sort((one, other) => one.at - other.at);
}

function leavingOf({ leaving, observedAt }: Form008Source["emergency"], clock: Clock) {
  const marked: Left[] = observedAt === null ? [] : ["observation"];
  const lines =
    observedAt === null
      ? []
      : [`En observación desde ${clock.day(observedAt)} ${clock.time(observedAt)}`];
  if (!leaving) return { marked, place: "", lines, days: "" };
  const { to, state, place, note, days } = leaving;
  // There is no box for who leaves against advice: it is written.
  const boxed = to !== "against" && to !== "unseen" && to !== "mistake";
  return {
    marked: [
      ...marked,
      ...(to === "died" ? [] : (["alive"] as const)),
      ...(state ? [state] : []),
      ...(boxed ? [to] : []),
    ],
    place,
    lines: [
      ...lines,
      ...(boxed ? [] : [LEAVING_NAMES[to]]),
      ...(note ? [to === "died" ? `Causa: ${note}` : note] : []),
    ],
    days: days ? String(days) : "",
  };
}

export function form008(source: Form008Source, clock: Clock): Form008 {
  const { record, patient, emergency, background, said } = source;
  const { data } = record;
  const { urgent } = data;
  const { arrival, leaving, triageList } = emergency;
  const of = (key: string) => said[key] ?? "";
  const came = clock.day(emergency.arrivedAt);
  const age = patient.born && patient.born <= came ? ageOn(patient.born, came) : null;
  const { items, noAllergy } = knownThen(source);
  const groups = priorityGroups(patient, items, came);
  // Whoever is pregnant is of one of them, whether or not it was also written there.
  if (urgent?.pregnancy?.numbers.weeks !== undefined && !groups.includes("embarazada"))
    groups.push("embarazada");
  const history = items
    .map((one) => ({ at: historyOf(one), one }))
    .sort((one, other) => one.at - other.at);
  const paper = patient.documents[0];
  const insurance = ruled(INSURANCE_RULES, of("insurance"));
  const contact = patient.contacts[0];
  const takes = takesOf(source);
  // «Inicial»: each thing, as it was first measured.
  const first = (id: VitalId) =>
    String(takes.find(({ values }) => values[id] !== undefined)?.values[id] ?? "");
  const triages = [...triageList].sort((one, other) => one.turn - other.turn);
  const glasgow = triages.find((one) => one.data.glasgow)?.data.glasgow;
  const pupil = (side: "left" | "right") => {
    const seen = triages.find((one) => one.data.pupils?.[side])?.data.pupils?.[side];
    return seen ? PUPIL_NAMES[seen] : "";
  };
  const tests = [
    ...data.orders.map((one) => ({
      at: one.test ? TESTS.indexOf(one.test) + 1 : OTHER_TEST,
      text: join([
        `${one.test && one.name !== TEST_NAMES[one.test] ? `${TEST_NAMES[one.test]}: ` : ""}${one.name} (${PRIORITY_NAMES[one.priority].toLowerCase()})`,
        one.note,
      ]),
    })),
    ...data.referrals
      .filter(({ kind }) => kind === "inside")
      .map((one) => ({ at: CONSULTATION, text: referralText(one) })),
  ].sort((one, other) => one.at - other.at);
  const diagnoses = diagnosesOf(data.diagnoses);
  const rows = (definitive: boolean) =>
    diagnoses
      .filter((one) => one.definitive === definitive)
      .map(({ name, code }): Row => ({ name, code }));
  const event = urgent?.event;
  return {
    ...headOf(source),
    admission: {
      day: came,
      by: emergency.admittedBy,
      had: patient.createdAt < emergency.arrivedAt,
      paper:
        !paper || patient.unidentified
          ? "S/D"
          : patient.documents.some(isCard)
            ? "CC/CI"
            : patient.documents.some(isPassport)
              ? "PAS"
              : ["refugee", "visa"].includes(paper.type)
                ? "CARNÉ"
                : "",
      civil: ruled(CIVIL_RULES, of("civil")),
      sex: SEX_NAMES[patient.sex],
      phoneHome: of("phoneHome"),
      phone: patient.phone,
      born: patient.born ?? "",
      birthPlace:
        join([of("birthParish"), of("birthCanton"), of("birthProvince")], ", ") || of("birthPlace"),
      nationality: of("nationality"),
      age: age ? String(age.count) : "",
      ageUnit: age ? ({ d: "D", m: "M", y: "A" } as const)[age.unit] : "",
      // Without an age nobody knows that they are of none.
      ...(groups.length ? { priority: true } : age ? { priority: false } : {}),
      groups: groups.map((one) => GROUP_NAMES[one] ?? one).join("; "),
      ethnicity: of("ethnicity"),
      people: of("people"),
      kichwa: of("kichwa"),
      schooling: of("schooling"),
      schooled: of("schooled"),
      employer: of("employer"),
      occupation: join([of("occupation"), of("profession")], " / "),
      insurance,
      home: {
        province: of("homeProvince"),
        canton: of("homeCanton"),
        parish: of("homeParish"),
        district: of("district"),
      },
      street: {
        main: join([patient.address, of("houseNumber")], " "),
        side: of("sideStreet"),
        landmark: of("landmark"),
      },
      contact: {
        name: contact?.name ?? "",
        relation: contact?.relation ?? "",
        address: contact?.address ?? "",
        phone: contact?.phone ?? "",
      },
      way: arrival.way === "walking" || arrival.way === "ambulance" ? arrival.way : "other",
      source: arrival.source ?? "",
      broughtBy: arrival.broughtBy,
      broughtPhone: arrival.phone,
    },
    start: {
      day: clock.day(record.start),
      time: clock.time(record.start),
      ...(urgent?.coming ? { coming: urgent.coming } : {}),
      reason: data.reason.text,
    },
    event: {
      day: event?.day ?? "",
      time: event?.time ?? "",
      place: event?.place ?? "",
      address: event?.address ?? "",
      kinds: event?.kinds ?? [],
      custody: event?.custody ?? (arrival.way === "custody" ? true : undefined),
      notified: event?.notified,
      breath: event?.breath ?? false,
      note: event?.note ?? "",
    },
    background: {
      marked: [...new Set(history.map(({ at }) => at))],
      none: !history.length && Boolean(urgent?.noHistory),
      lines: [
        ...(noAllergy ? ["1. No tiene alergias conocidas"] : []),
        ...history.map(({ at, one }) =>
          at === 10 && one.kind !== "other"
            ? `${at}. ${BACKGROUND_NAMES[one.kind]}: ${itemText(one)}`
            : `${at}. ${itemText(one)}`,
        ),
      ],
    },
    illness: join(
      [
        data.reason.illness,
        data.evolution && `Evolución: ${data.evolution}`,
        ...data.results.map((one) => `Resultado, ${one.day}, ${one.name}: ${one.text}`),
      ],
      "\n",
    ),
    signs: {
      none: Boolean(urgent?.noSigns),
      pressure: takes.map(pressureOf).find(Boolean) ?? "",
      pulse: first("pulse"),
      breaths: first("breaths"),
      oxygen: first("oxygen"),
      head: first("head"),
      weight: first("weight"),
      height: first("height"),
      glucose: first("glucose"),
      eyes: String(glasgow?.eyes ?? ""),
      verbal: String(glasgow?.verbal ?? ""),
      motor: String(glasgow?.motor ?? ""),
      right: pupil("right"),
      left: pupil("left"),
      refill: String(triages.find((one) => one.data.refill !== undefined)?.data.refill ?? ""),
    },
    exam: examOf(data.exam, REGION_NUMBERS),
    trauma: urgent?.trauma ?? "",
    pregnancy: urgent?.pregnancy,
    tests: {
      marked: [...new Set(tests.map(({ at }) => at))],
      none: !tests.length,
      lines: tests.map(({ at, text }) => `${at}. ${text}`),
    },
    presumptive: rows(false),
    definitive: rows(true),
    medicines: data.prescription.map((one) => ({
      name: one.medicine,
      route: ROUTE_NAMES[one.route],
      dose: `${one.dose} ${one.unit}`,
      every: join([EVERY_NAMES[one.every], one.note]),
      days: one.days ? String(one.days) : "",
    })),
    plan: [
      ...data.referrals.filter(({ kind }) => kind !== "inside").map(referralText),
      ...toldOf(data),
    ],
    leaving: leavingOf(emergency, clock),
    day: clock.day(record.end),
    time: clock.time(record.end),
    extra: {
      zone: of("zone"),
      schoolYear: of("schoolYear"),
      workplace: of("workplace"),
      sentBy: arrival.sentBy ?? "",
      cause: urgent?.cause ? CAUSE_NAMES[urgent.cause] : "",
      blood: background.blood && background.blood.at <= source.written ? background.blood.type : "",
      alcohol: event?.alcohol ?? "",
      mind: items
        .filter((one) => one.kind !== "family" && (one.box === "mind" || /^F/.test(one.code ?? "")))
        .map(itemText)
        .join("; "),
      airway: triages[0] ? AIRWAY_NAMES[triages[0].data.airway] : "",
      injuries: urgent?.injuries ?? [],
      injuryLines: urgent
        ? urgentText
            .injuries(urgent)
            .map((text, at) => `${injuryNumber(urgent.injuries[at]!.kind)}. ${text}`)
        : [],
      takes: takes
        .filter(({ values }) => Object.values(values).some((value) => value !== undefined))
        .map((one) => [
          `${clock.day(one.at)} ${clock.time(one.at)}`,
          one.values.temperature === undefined
            ? ""
            : join([String(one.values.temperature), one.way && WAY_NAMES[one.way]], " · "),
          pressureOf(one),
          ...(["pulse", "breaths", "oxygen"] as const).map((id) => String(one.values[id] ?? "")),
        ]),
      triages: triages.map(({ at, level, actor, data: { why, glasgow: scale } }) =>
        join([
          `${clock.day(at)} ${clock.time(at)}, ${LEVEL_COLORS[level]} (${LEVEL_NAMES[level].toLowerCase()}), ${actor}`,
          why,
          scale && `Glasgow ${glasgowOf(scale)}`,
        ]),
      ),
      service: leaving?.service ?? "",
      death: leaving?.to === "died" ? leaving.note : "",
    },
    missing: [
      ...(urgent?.coming ? [] : (["coming"] as const)),
      ...(leaving ? [] : (["leaving"] as const)),
      ...(insurance ? [] : (["insurance"] as const)),
    ],
  };
}
