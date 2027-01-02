import { LEVELS, type Level } from "./clinic-emergency.ts";
import { foldText } from "./search-text.ts";

/** The conditions of each level that a centre uses (docs/EMERGENCY.md). */
export type Condition = {
  level: Level;
  /** What it is found under: who it is of, or the chart it comes from. */
  group: string;
  text: string;
  /** Its explanation, as its list gives it. */
  note?: string;
};
export type TriageList = {
  id: string;
  source: string;
  permission: string;
  conditions: Condition[];
  actor: string;
  at: number;
};
/** What a triage keeps of the one that was chosen, which stays though the list changes. */
export type ChosenCondition = { list: string; source: string } & Condition;

export const MOST_CONDITIONS = 3_000;
export const MOST_TEXT = 500;
export const MOST_NOTE = 1_000;

const HEADS = {
  level: ["nivel", "prioridad", "level"],
  group: ["grupo", "diagrama", "motivo", "group"],
  text: ["condicion", "discriminador", "condition"],
  note: ["explicacion", "definicion", "nota", "note"],
};
const ROMAN = ["i", "ii", "iii", "iv", "v"];
const COLORS = ["rojo", "naranja", "amarillo", "verde", "azul"];
const levelIn = (cell: string): Level | undefined => {
  const said = foldText(cell).trim();
  return LEVELS.find((one) => [String(one), ROMAN[one - 1]!, COLORS[one - 1]!].includes(said));
};

/**
 * A table whose first line names its columns. Its order is kept, inside each level: in some lists it
 * says what is looked at first. Gives the line of the first thing that is wrong.
 */
export function conditionsIn(
  rows: readonly (readonly string[])[],
): { conditions: Condition[] } | { line: number } {
  const [head = [], ...lines] = rows;
  const names = head.map((cell) => foldText(cell).trim());
  const at = (key: keyof typeof HEADS) => names.findIndex((name) => HEADS[key].includes(name));
  const where = { level: at("level"), group: at("group"), text: at("text"), note: at("note") };
  if (where.level < 0 || where.text < 0) return { line: 1 };
  const conditions: Condition[] = [];
  for (const [index, line] of lines.entries()) {
    const cell = (place: number) => (line[place] ?? "").trim();
    if (!line.some((one) => one.trim())) continue;
    const level = levelIn(cell(where.level));
    const text = cell(where.text);
    const group = cell(where.group);
    const note = cell(where.note);
    if (
      !level ||
      !text ||
      text.length > MOST_TEXT ||
      group.length > MOST_TEXT ||
      note.length > MOST_NOTE ||
      conditions.length >= MOST_CONDITIONS
    )
      return { line: index + 2 };
    conditions.push({ level, group, text, ...(note ? { note } : {}) });
  }
  if (!conditions.length) return { line: 2 };
  return { conditions: conditions.sort((one, other) => one.level - other.level) };
}
