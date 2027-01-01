import { ageOn, type PatientData } from "./clinic.ts";
import { PRIORITY_GROUP_NAMES, type BackgroundItem } from "./clinic-care.ts";

const ELDER = 65;
const ADULT = 18;
/** Those of article 35 of the Constitution of Ecuador, by the codes of its guide. */
export const GROUP_NAMES: Record<string, string> = {
  "adulto-mayor": "Adulto mayor",
  nna: "Niña, niño o adolescente",
  discapacidad: "Persona con discapacidad",
  "privada-libertad": "Persona privada de la libertad",
  "movilidad-humana": "Persona en movilidad humana",
  desastres: "Víctima de un desastre",
  ...PRIORITY_GROUP_NAMES,
};

/** What was written of their health by whoever cares for them, and what follows from the rest. */
export function priorityGroups(
  { born, more }: Pick<PatientData, "born" | "more">,
  items: readonly BackgroundItem[],
  day: string,
): string[] {
  const age = born ? ageOn(born, day) : undefined;
  const years = !age ? undefined : age.unit === "y" ? age.count : 0;
  return [
    ...new Set([
      ...(years !== undefined && years >= ELDER ? ["adulto-mayor"] : []),
      ...(years !== undefined && years < ADULT ? ["nna"] : []),
      ...(more.disabled === "yes" ? ["discapacidad"] : []),
      ...(more.deprived === "yes" ? ["privada-libertad"] : []),
      ...(more.moving === "yes" ? ["movilidad-humana"] : []),
      ...(more.disaster === "yes" ? ["desastres"] : []),
      ...items.flatMap((one) => (one.group && !one.ended ? [one.group] : [])),
    ]),
  ];
}
