import { intl, t } from "@/app/i18n";
import {
  ageOn,
  documentCode,
  documentName,
  fullName,
  SEX_NAMES,
  type Patient,
  type PatientData,
  type PatientDocument,
} from "@/domain/clinic";
import { PROVISIONAL } from "@/domain/clinic-papers";
import type { AppointmentStatus } from "@/domain/clinic-agenda";
import { DIFFERENCES, type Difference } from "@/domain/pairs";

export const nameOf = (patient: PatientData): string => fullName(patient) || t("Sin identificar");

const pad = (value: number) => String(value).padStart(2, "0");
/** The day here, as it is kept. */
export const today = (now = new Date()): string =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

export const dayOf = (born: string): string =>
  new Date(`${born}T12:00:00`).toLocaleDateString(intl(), {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export function ageText({ born, bornAbout, more }: PatientData): string {
  if (!born) return t("Edad desconocida");
  const { count, unit } = ageOn(born, (more.dead && more.died) || today());
  const age =
    unit === "y"
      ? count === 1
        ? t("1 año")
        : t("{0} años", { 0: count })
      : unit === "m"
        ? count === 1
          ? t("1 mes")
          : t("{0} meses", { 0: count })
        : count === 1
          ? t("1 día")
          : t("{0} días", { 0: count });
  return bornAbout ? t("{0} aprox.", { 0: age }) : age;
}

/** A document as it fits in a list. */
export const shortPaper = (one: PatientDocument): string =>
  [
    documentCode(one) || t(documentName(one)),
    // A code made by a program is told by how it starts.
    one.type === PROVISIONAL && one.number.length > 17 ? one.number.slice(0, 8) : one.number,
  ].join(" ");

/** Their number, or that they have none: they are only a person. */
export const numberText = ({ number }: Pick<Patient, "number">): string =>
  number === null ? t("Persona") : t("N.º {0}", { 0: number });

/** What tells one patient from another in a list. */
export const aboutOf = (patient: Patient): string =>
  [
    ...(patient.more.socialName ? [t("Nombre social: {0}", { 0: patient.more.socialName })] : []),
    ...(patient.more.dead
      ? [patient.more.died ? t("Falleció el {0}", { 0: dayOf(patient.more.died) }) : t("Falleció")]
      : []),
    ageText(patient),
    t(SEX_NAMES[patient.sex]),
    ...patient.documents.slice(0, 1).map(shortPaper),
  ].join(" · ");

export const APPOINTMENT_LOOKS: Record<AppointmentStatus, string> = {
  booked: "border-accent/60 bg-accent/10 text-fg",
  arrived: "border-accent bg-accent text-accent-fg",
  fulfilled: "border-line bg-elevated text-muted",
  noshow: "border-danger/60 bg-surface text-danger",
  cancelled: "border-line bg-surface text-faint line-through",
};

/** What differs, as it is asked about before it is done anyway. */
export const doubtText = (differences: readonly Difference[]): string =>
  [
    ...(differences.length
      ? differences.map((one) => `${t(DIFFERENCES[one])}.`)
      : [t("Ningún documento confirma que sea la misma persona.")]),
    t("Si no es esta persona, su médico leerá la historia de otra."),
  ].join(" ");
