/** Data for studies, without identity (docs/STUDIES.md). */

/**
 * In how many patients, at least, each combination of what may recognise somebody is. With eleven,
 * whoever knows all of that about a person is right at most once in eleven times (0.09).
 */
export const FEWEST = 11;
/** In a group, how many of its patients may share a diagnosis before it tells that of all. */
export const MOST_ALIKE = 0.8;
/** Of the attentions, how many may be left out before less detail is given instead. */
export const MOST_LEFT = 0.05;
export const MOST_MONTHS = 60;
/** For how many days a file waits to be reviewed, and then to be taken. */
export const LASTS_DAYS = 30;

/** What may recognise somebody, from the finest to nothing, with what is lost in each step. */
export const TRAITS = {
  age: {
    name: "Edad",
    levels: [
      ["five", "De cinco en cinco años", 0],
      ["ten", "De diez en diez años", 1],
      ["stage", "Menor, adulto o mayor", 2],
      ["none", "No sale", 4],
    ],
  },
  period: {
    name: "Cuándo fue",
    levels: [
      ["month", "Mes", 0],
      ["quarter", "Trimestre", 1],
      ["year", "Año", 2],
      ["none", "No sale", 4],
    ],
  },
  sex: {
    name: "Sexo",
    levels: [
      ["shown", "Sale", 0],
      ["none", "No sale", 3],
    ],
  },
  province: {
    name: "Provincia donde vive",
    levels: [
      ["shown", "Sale", 0],
      ["none", "No sale", 3],
    ],
  },
  zone: {
    name: "Zona donde vive",
    levels: [
      ["shown", "Sale", 0],
      ["none", "No sale", 2],
    ],
  },
} as const;
export type Trait = keyof typeof TRAITS;
export const TRAIT_IDS = Object.keys(TRAITS) as [Trait, ...Trait[]];

/** What is studied. None of it is written by hand. */
export const FACTS = {
  diagnosis: "Diagnóstico principal (CIE-10)",
  certainty: "Certeza del diagnóstico",
  course: "Agudo o crónico",
  turn: "Primera vez o subsecuente",
} as const;
export type Fact = keyof typeof FACTS;
export const FACT_IDS = Object.keys(FACTS) as [Fact, ...Fact[]];

export type StudyReport = {
  /** Those of the file. */
  patients: number;
  rows: number;
  /** Left out, since they could be recognised. */
  leftPatients: number;
  leftRows: number;
  /** The patients of the smallest group, and how many groups there are. */
  smallest: number;
  groups: number;
  /** How much detail was left of each trait that was asked for. */
  detail: Partial<Record<Trait, string>>;
  facts: Fact[];
  /** Attentions whose diagnosis says only its chapter, or only that it is a rare one. */
  blurred: number;
};
/** How probable it is to be right about who somebody is: of the easiest one, and of any of them. */
export const highestRisk = ({ smallest }: StudyReport): number => 1 / smallest;
export const averageRisk = ({ groups, patients }: StudyReport): number =>
  Math.min(1, groups / patients);

export type StudyReview = "approved" | "refused";
export type StudyState = "waiting" | StudyReview | "over";
export const STATE_NAMES: Record<StudyState, string> = {
  waiting: "Por revisar",
  approved: "Aprobado",
  refused: "Rechazado",
  over: "Caducado",
};
export type Study = {
  seq: number;
  id: string;
  title: string;
  purpose: string;
  from: string;
  to: string;
  report: StudyReport;
  actor: string;
  /** Asked for by who looks at it: somebody else reviews it. */
  mine: boolean;
  at: number;
  until: number;
  state: StudyState;
  note: string;
  reviewer: string;
  /** Others approved of the same centre that share a month with it: together they may tell more. */
  overlaps: number;
};

export const monthOf = (day: string): string => day.slice(0, 7);
export const monthsBetween = (from: string, to: string): number => {
  const count = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5));
  return count(to) - count(from) + 1;
};
