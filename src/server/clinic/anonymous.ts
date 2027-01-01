import { ageOn, type Sex } from "@/domain/clinic";
import { cleanCode, validCode } from "@/domain/clinic-codes";
import {
  FEWEST,
  MOST_ALIKE,
  MOST_LEFT,
  TRAIT_IDS,
  TRAITS,
  type Fact,
  type StudyReport,
  type Trait,
} from "@/domain/studies";

/**
 * Attentions without who they are of (docs/STUDIES.md). What is not named here does not go out:
 * nothing written by hand, no number, no exact date, no centre, nor that two rows are of the same
 * patient. What is left is grouped until nobody is alone, and whoever still is, is left out.
 */
export type Attended = {
  /** Who it is of, only to count them. */
  patient: string;
  /** `YYYY-MM-DD`, where it was. */
  day: string;
  born: string;
  sex: Sex;
  /** Two digits of INEC. */
  province: string;
  zone: string;
  diagnosis: string;
  certainty: string;
  course: string;
  turn: string;
};

const UNSAID = "Sin dato";
const RARE = "Poco frecuente";
const UNCODED = "Sin código";

/** Written as `00-04`, in order. Over the last one they are all together. */
const band = (age: number, size: number, last: number): string => {
  if (age >= last) return `${last}+`;
  const from = Math.floor(age / size) * size;
  const two = (one: number) => String(one).padStart(2, "0");
  return `${two(from)}-${two(from + size - 1)}`;
};
function ageAt(level: string, { born, day }: Attended): string {
  if (!born || born > day) return UNSAID;
  const { count, unit } = ageOn(born, day);
  const age = unit === "y" ? count : Math.floor((unit === "m" ? count : 0) / 12);
  if (level === "five") return band(age, 5, 85);
  if (level === "ten") return band(age, 10, 80);
  return age < 18 ? "00-17" : age < 65 ? "18-64" : "65+";
}
function periodAt(level: string, { day }: Attended): string {
  const year = day.slice(0, 4);
  if (level === "month") return day.slice(0, 7);
  return level === "quarter" ? `${year}-T${Math.ceil(Number(day.slice(5, 7)) / 3)}` : year;
}
const AT: Record<Trait, (level: string, one: Attended) => string> = {
  age: ageAt,
  period: periodAt,
  sex: (_, { sex }) => (sex === "unknown" ? UNSAID : sex),
  province: (_, { province }) => province || UNSAID,
  zone: (_, { zone }) => zone || UNSAID,
};

/** The chapters of ICD-10 by the last code of each one. */
const CHAPTERS =
  "A00-B99 C00-D48 D50-D89 E00-E90 F00-F99 G00-G99 H00-H59 H60-H95 I00-I99 J00-J99 K00-K93 L00-L99 M00-M99 N00-N99 O00-O99 P00-P96 Q00-Q99 R00-R99 S00-T98 U00-U99 V01-Y98 Z00-Z99".split(
    " ",
  );
const chapterOf = (category: string): string =>
  CHAPTERS.find((one) => category >= one.slice(0, 3) && category <= one.slice(4)) ?? RARE;
const categoryOf = (said: string): string => {
  const code = cleanCode("icd10", said);
  return validCode("icd10", code) ? code.slice(0, 3) : UNCODED;
};

/** How many patients each thing is of. */
function counted(rows: readonly number[], what: readonly string[], who: readonly number[]) {
  const seen = new Map<string, Set<number>>();
  for (const at of rows) {
    const had = seen.get(what[at]!);
    if (had) had.add(who[at]!);
    else seen.set(what[at]!, new Set([who[at]!]));
  }
  return seen;
}

/** A diagnosis that few have says its chapter, and if that is rare too, only that it is. */
function blur(rows: readonly number[], categories: readonly string[], who: readonly number[]) {
  const said = [...categories];
  for (const wider of [chapterOf, () => RARE]) {
    const of = counted(rows, said, who);
    for (const at of rows) {
      const one = said[at]!;
      if (one !== UNCODED && one !== RARE && of.get(one)!.size < FEWEST)
        said[at] = wider(categories[at]!);
    }
  }
  return said;
}

type Kept = { rows: number[]; diagnoses: string[]; groups: Map<string, Set<number>> };

/** Takes out who could be recognised until nobody can: each one that goes may uncover others. */
function keep(
  all: readonly number[],
  keys: readonly string[],
  who: readonly number[],
  categories: readonly string[] | null,
): Kept {
  let rows = [...all];
  for (;;) {
    const diagnoses = categories ? blur(rows, categories, who) : [];
    const groups = counted(rows, keys, who);
    const bad = new Set<string>();
    for (const [key, patients] of groups) if (patients.size < FEWEST) bad.add(key);
    if (categories) {
      // That everybody of a group has the same tells it of each of them, without finding who is who.
      const inside = new Map<string, number[]>();
      for (const at of rows) {
        const had = inside.get(keys[at]!);
        if (had) had.push(at);
        else inside.set(keys[at]!, [at]);
      }
      for (const [key, list] of inside)
        for (const [one, patients] of counted(list, diagnoses, who))
          if (one !== RARE && one !== UNCODED && patients.size > MOST_ALIKE * groups.get(key)!.size)
            bad.add(key);
    }
    if (!bad.size) return { rows, diagnoses, groups };
    rows = rows.filter((at) => !bad.has(keys[at]!));
  }
}

/** The ways of telling those traits, the one that loses least first. */
function waysOf(traits: readonly Trait[]) {
  let ways: { levels: Partial<Record<Trait, string>>; loss: number }[] = [{ levels: {}, loss: 0 }];
  for (const trait of traits)
    ways = ways.flatMap(({ levels, loss }) =>
      TRAITS[trait].levels.map(([id, , cost]) => ({
        levels: { ...levels, [trait]: id },
        loss: loss + cost,
      })),
    );
  return ways.sort((one, other) => one.loss - other.loss);
}

const pause = () => new Promise<void>((done) => setImmediate(done));
const cell = (text: string) => (/[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text);

export type Words = {
  heads: Record<Trait | Fact, string>;
  /** How a value is written in the file; what is not here goes as it is. */
  said: Partial<Record<Trait | Fact, Readonly<Record<string, string>>>>;
};

/** The file and what was measured of it, or nothing when it cannot be without telling of somebody. */
export async function withoutIdentity(
  attended: readonly Attended[],
  asked: { traits: readonly Trait[]; facts: readonly Fact[] },
  { heads, said }: Words,
): Promise<{ file: string; report: StudyReport } | null> {
  const traits = TRAIT_IDS.filter((one) => asked.traits.includes(one));
  const numbers = new Map<string, number>();
  const who = attended.map(({ patient }) => {
    const had = numbers.get(patient) ?? numbers.size;
    numbers.set(patient, had);
    return had;
  });
  if (numbers.size < FEWEST) return null;
  const all = attended.map((_, at) => at);
  const categories = asked.facts.includes("diagnosis")
    ? attended.map(({ diagnosis }) => categoryOf(diagnosis))
    : null;
  const told = new Map<string, string[]>();
  const tell = (trait: Trait, level: string): string[] => {
    const id = `${trait}:${level}`;
    const had = told.get(id) ?? attended.map((one) => AT[trait](level, one));
    told.set(id, had);
    return had;
  };

  let best: (Kept & { levels: Partial<Record<Trait, string>> }) | null = null;
  for (const { levels } of waysOf(traits)) {
    // It may be long, and others are working.
    await pause();
    const shown = traits.filter((trait) => levels[trait] !== "none");
    const columns = shown.map((trait) => tell(trait, levels[trait]!));
    const keys = all.map((at) => columns.map((column) => column[at]).join("|"));
    const kept = keep(all, keys, who, categories);
    if (!best || kept.rows.length > best.rows.length) best = { ...kept, levels };
    if (all.length - kept.rows.length <= MOST_LEFT * all.length) break;
  }
  if (!best?.rows.length) return null;

  const { rows, levels, diagnoses, groups } = best;
  const shown = traits.filter((trait) => levels[trait] !== "none");
  const facts = (Object.keys(heads) as (Trait | Fact)[]).filter((one): one is Fact =>
    (asked.facts as readonly string[]).includes(one),
  );
  const write = (column: Trait | Fact, value: string) => said[column]?.[value] ?? value;
  const lines = rows.map((at) =>
    [
      ...shown.map((trait) => write(trait, tell(trait, levels[trait]!)[at]!)),
      ...facts.map((fact) =>
        write(fact, fact === "diagnosis" ? diagnoses[at]! : attended[at]![fact] || UNSAID),
      ),
    ]
      .map(cell)
      .join(","),
  );
  // In the order they were written it could be told which was which.
  lines.sort();
  const patients = new Set(rows.map((at) => who[at]!)).size;
  return {
    file: `\uFEFF${[[...shown, ...facts].map((one) => cell(heads[one])).join(","), ...lines].join("\r\n")}\r\n`,
    report: {
      patients,
      rows: rows.length,
      leftPatients: numbers.size - patients,
      leftRows: all.length - rows.length,
      smallest: Math.min(...[...groups.values()].map((one) => one.size)),
      groups: groups.size,
      detail: levels,
      facts,
      blurred: categories ? rows.filter((at) => diagnoses[at] !== categories[at]).length : 0,
    },
  };
}
