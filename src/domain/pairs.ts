import { documentKey, fullName, type Patient, type PatientData } from "./clinic.ts";
import { foldText } from "./search-text.ts";

/** Two records that may be of one person (docs/INTEROPERABILITY.md). It says why, and not that they are. */
export const WHYS = {
  document: "Tienen el mismo número de documento",
  name: "Se llaman igual",
  likeName: "Se llaman casi igual",
  born: "Nacieron el mismo día",
  likeBorn: "Sus fechas de nacimiento se parecen",
  unborn: "De uno no se sabe cuándo nació",
} as const;
export type Why = keyof typeof WHYS;

/** What tells that they may be two. */
export const DIFFERENCES = {
  document: "Sus documentos son distintos",
  name: "Sus nombres son distintos",
  born: "Nacieron en días distintos",
  sex: "El sexo es distinto",
} as const;
export type Difference = keyof typeof DIFFERENCES;

export type PairStatus = "asked" | "joined" | "different" | "parted";
/** One side, with how much there is of them: never what it is. */
export type PairSide = { patient: Patient; attentions: number; appointments: number };
export type Pair = {
  /** Of one that somebody has decided on; the others have only the two. */
  id: string | null;
  status: PairStatus | null;
  keep: PairSide;
  join: PairSide;
  whys: Why[];
  differences: Difference[];
  actor: string;
  /** Asked for by who looks at it: somebody else approves it. */
  mine: boolean;
  at: number;
  reviewer: string;
};

export const nameWords = (data: Pick<PatientData, "given" | "family">): string[] => [
  ...new Set(
    (foldText(fullName(data)).match(/[\p{L}\p{N}]+/gu) ?? []).filter((one) => one.length > 1),
  ),
];

/** One letter more, less, or another one, or two of them swapped. */
export function almost(one: string, other: string): boolean {
  if (one === other) return true;
  if (Math.min(one.length, other.length) < 4 || Math.abs(one.length - other.length) > 1)
    return false;
  let at = 0;
  while (one[at] === other[at]) at += 1;
  const rest = (text: string, skip: number) => text.slice(at + skip);
  return (
    rest(one, 1) === rest(other, 1) ||
    rest(one, 0) === rest(other, 1) ||
    rest(one, 1) === rest(other, 0) ||
    (one[at] === other[at + 1] && one[at + 1] === other[at] && rest(one, 2) === rest(other, 2))
  );
}
/** Whether all the words of the one with fewer are in the other: a surname may not be written. */
function named(one: readonly string[], other: readonly string[]): "name" | "likeName" | null {
  const [few, many] = one.length <= other.length ? [one, other] : [other, one];
  if (few.length < 2) return null;
  if (few.every((word) => many.includes(word)))
    return few.length === many.length ? "name" : "likeName";
  return few.every((word) => many.some((had) => almost(word, had))) ? "likeName" : null;
}
/** A day and a month the other way round, or one digit. */
function likeBorn(one: string, other: string): boolean {
  const [y, m, d] = one.split("-");
  if (other === `${y}-${d}-${m}`) return true;
  return [...one].filter((digit, at) => digit !== other[at]).length === 1;
}
const numbersOf = (data: Pick<PatientData, "documents">): string[] =>
  data.documents.map(({ number }) => documentKey(number)).filter((one) => one.length > 4);

type Known = Pick<PatientData, "given" | "family" | "born" | "sex" | "documents">;
/** What is compared of somebody, made once: each one is beside many. */
type Traits = { words: string[]; numbers: string[]; born: string | null };
const traitsOf = (one: Known): Traits => ({
  words: nameWords(one),
  numbers: numbersOf(one),
  born: one.born,
});
/** What is alike in two, if it is enough to look at them. */
function alikeIn(one: Traits, other: Traits): Why[] {
  const document = one.numbers.some((number) => other.numbers.includes(number));
  const born: Why | null =
    !one.born || !other.born
      ? "unborn"
      : one.born === other.born
        ? "born"
        : likeBorn(one.born, other.born)
          ? "likeBorn"
          : null;
  // Most are left here, before their names are looked at.
  if (!document && !born) return [];
  const name = named(one.words, other.words);
  if (!document && !name) return [];
  return [
    ...(document ? (["document"] as const) : []),
    ...(name ? [name] : []),
    ...(born ? [born] : []),
  ];
}
export const whysOf = (one: Known, other: Known): Why[] => alikeIn(traitsOf(one), traitsOf(other));
export function differencesOf(one: Known, other: Known): Difference[] {
  const shared = numbersOf(one).some((number) => numbersOf(other).includes(number));
  // A card and a passport are never the same number: only two of one kind say something.
  const both = one.documents.some((mine) =>
    other.documents.some(
      (theirs) => mine.type === theirs.type && (mine.country ?? "") === (theirs.country ?? ""),
    ),
  );
  return [
    ...(both && !shared ? (["document"] as const) : []),
    ...(named(nameWords(one), nameWords(other)) ? [] : (["name"] as const)),
    ...(one.born && other.born && one.born !== other.born ? (["born"] as const) : []),
    ...(one.sex !== "unknown" && other.sex !== "unknown" && one.sex !== other.sex
      ? (["sex"] as const)
      : []),
  ];
}

/**
 * Those that share something, two by two. Each is only looked at beside who was born that day, has
 * that document, or shares two words of the name and the year or the day of the year: all with all
 * would never end. `pause` is called every so often, for the others.
 */
export async function pairsIn<T extends Known & { id: string }>(
  people: readonly T[],
  pause: () => Promise<void>,
  most: number,
): Promise<{ one: T; other: T; whys: Why[] }[]> {
  type Person = { of: T; traits: Traits };
  const boxes = new Map<string, Person[]>();
  const put = (key: string, person: Person) => {
    const box = boxes.get(key);
    if (box) box.push(person);
    else boxes.set(key, [person]);
  };
  const twos = (words: readonly string[]): string[] => {
    const sorted = [...words].sort();
    return sorted.flatMap((word, at) => sorted.slice(at + 1).map((next) => `${word} ${next}`));
  };
  const everybody: Person[] = [];
  /** By two words, those whose birth is not known: they go beside all who share them. */
  const unborn = new Map<string, Person[]>();
  for (const [at, of] of people.entries()) {
    if (at % 2_000 === 1_999) await pause();
    const person = { of, traits: traitsOf(of) };
    everybody.push(person);
    const { born, numbers, words } = person.traits;
    for (const number of new Set(numbers)) put(`d:${number}`, person);
    if (born) put(`b:${born}`, person);
    for (const two of twos(words))
      if (born) {
        put(`${two} ${born.slice(0, 4)}`, person);
        put(`${two} ${born.slice(5)}`, person);
      } else {
        const box = unborn.get(two);
        if (box) box.push(person);
        else unborn.set(two, [person]);
      }
  }
  const found = new Map<string, { one: T; other: T; whys: Why[] }>();
  let looked = 0;
  const compare = (one: Person, other: Person) => {
    const whys = alikeIn(one.traits, other.traits);
    if (whys.length && one.of.id !== other.of.id)
      found.set([one.of.id, other.of.id].sort().join(" "), { one: one.of, other: other.of, whys });
  };
  for (const box of boxes.values())
    for (let at = 0; at < box.length; at += 1)
      for (let next = at + 1; next < box.length; next += 1) {
        if (++looked % 20_000 === 0) await pause();
        compare(box[at]!, box[next]!);
      }
  if (unborn.size)
    for (const person of everybody)
      for (const two of twos(person.traits.words))
        for (const other of unborn.get(two) ?? []) {
          if (++looked % 20_000 === 0) await pause();
          compare(person, other);
        }
  const weight = (whys: readonly Why[]) =>
    (whys.includes("document") ? 4 : 0) +
    (whys.includes("name") ? 2 : 0) +
    (whys.includes("born") ? 2 : 0) +
    (whys.includes("likeBorn") ? 1 : 0);
  return [...found.values()]
    .sort((one, other) => weight(other.whys) - weight(one.whys))
    .slice(0, most);
}
