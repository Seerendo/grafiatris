import { addDays } from "./clinic-agenda.ts";

/** How a centre goes, in numbers and of nobody (docs/DESIGN.md). */
export const PERIODS = [
  ["today", "Hoy"],
  ["week", "Últimos 7 días"],
  ["days", "Últimos 30 días"],
  ["month", "Este mes"],
  ["last", "Mes anterior"],
  ["year", "Últimos 12 meses"],
] as const;
export type PeriodId = (typeof PERIODS)[number][0];
export const PERIOD_IDS = PERIODS.map(([id]) => id) as [PeriodId, ...PeriodId[]];

/** The same day of another month, or its last one if it has none. */
export function inMonths(day: string, count: number): string {
  const [year, month, date] = day.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(year, month + count, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + count, Math.min(date, last)))
    .toISOString()
    .slice(0, 10);
}

/** From a day until the one before `end`. */
export type Days = { from: string; end: string };
export type Period = Days & {
  /** The first day of each column. */
  starts: string[];
  by: "day" | "month";
  /** What it is compared with: as many days, or the same part of the month or of the year. */
  before: Days;
};
export function periodOf(id: PeriodId, today: string): Period {
  const tomorrow = addDays(today, 1);
  const first = `${today.slice(0, 7)}-01`;
  const daily = (from: string, end: string, before: Days): Period => {
    const starts: string[] = [];
    for (let day = from; day < end; day = addDays(day, 1)) starts.push(day);
    return { from, end, starts, by: "day", before };
  };
  const last = (days: number) => {
    const from = addDays(tomorrow, -days);
    return daily(from, tomorrow, { from: addDays(from, -days), end: from });
  };
  if (id === "today") return last(1);
  if (id === "week") return last(7);
  if (id === "days") return last(30);
  if (id === "month")
    return daily(first, tomorrow, {
      from: inMonths(first, -1),
      end: addDays(inMonths(today, -1), 1),
    });
  if (id === "last")
    return daily(inMonths(first, -1), first, {
      from: inMonths(first, -2),
      end: inMonths(first, -1),
    });
  const from = inMonths(first, -11);
  return {
    from,
    end: tomorrow,
    starts: Array.from({ length: 12 }, (_, at) => inMonths(from, at)),
    by: "month",
    before: { from: inMonths(from, -12), end: addDays(inMonths(today, -12), 1) },
  };
}

/** What is counted by day, and how many there were in the period before. */
export type Counted = { total: number; before: number; columns: number[] };
/** What became of the appointments. */
export type Outcomes = {
  fulfilled: number;
  arrived: number;
  noshow: number;
  cancelled: number;
  /** Their time passed and nobody said what happened. */
  open: number;
  ahead: number;
};
/** What is of a part that is off is not there. */
export type Overview = {
  period: Period;
  appointments:
    | (Counted & {
        outcomes: Outcomes;
        services: { name: string; total: number; noshow: number; expected: number }[];
      })
    | null;
  care: (Counted & { people: number; emergency: number }) | null;
  nursing: { total: number; before: number } | null;
  patients: Counted | null;
  emergency: Counted | null;
};

/** The top of the scale: a round number that is not under the largest, and can be halved. */
export function topOf(largest: number): number {
  if (largest <= 2) return 2;
  const ten = 10 ** Math.floor(Math.log10(largest));
  for (const step of [1, 2, 4, 6, 8, 10])
    if (step * ten >= largest && (step * ten) % 2 === 0) return step * ten;
  return 10 * ten;
}
