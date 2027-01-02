import {
  Activity,
  Cable,
  Contact,
  ContactRound,
  Eye,
  FileChartColumn,
  FileHeart,
  HeartPulse,
  History,
  IdCard,
  LayoutDashboard,
  Inbox,
  Puzzle,
  UsersRound,
  ShieldCheck,
  Settings,
  Siren,
  Timer,
  Stethoscope,
  BookMarked,
  Building2,
  ClipboardCheck,
  ChartColumn,
  CalendarDays,
  Ticket,
  User,
  UserCog,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import { t } from "@/app/i18n";
import { PERMISSION, type PermissionKey } from "@/domain/permissions";
import { foldText } from "@/domain/search-text";
import { NurseCap } from "./NurseCap";

export type SectionId =
  | "patients"
  | "persons"
  | "appointments"
  | "nursing"
  | "care"
  | "emergency"
  | "triage"
  | "overview"
  | "quality"
  | "reasons"
  | "studies"
  | "duplicates"
  | "received"
  | "connections"
  | "catalogs"
  | "team"
  | "roles"
  | "centre-activity"
  | "accounts"
  | "centres"
  | "parts"
  | "activity";
/** Whoever runs the installation has no key of a centre: what is theirs asks for this one. */
export const INSTALLATION = "installation";
export type MenuKey = PermissionKey | typeof INSTALLATION;
export type Entry = {
  id: string;
  name: string;
  icon: LucideIcon;
  /** One without it is a branch, there while something inside it is. */
  opens?: SectionId;
  /** Any of them opens it. */
  permission?: MenuKey | readonly MenuKey[];
  inside?: Entry[];
};

/**
 * The menu of the window, in four branches: Salud is what is done with patients, Estadísticas what
 * is counted, and then Administración and Configuración. Each line is there for whoever has its
 * permission, which nobody has while its part is off, and a branch while something in it is.
 */
export const MENU: Entry[] = [
  {
    id: "health",
    name: "Salud",
    icon: HeartPulse,
    inside: [
      {
        id: "patients",
        name: "Pacientes",
        icon: Users,
        opens: "patients",
        permission: PERMISSION.clinicPatients,
      },
      {
        id: "persons",
        name: "Personas",
        icon: ContactRound,
        opens: "persons",
        permission: PERMISSION.clinicPatients,
      },
      {
        id: "appointments",
        name: "Citas",
        icon: CalendarDays,
        opens: "appointments",
        permission: PERMISSION.clinicAppoint,
      },
      {
        id: "nursing",
        name: "Enfermería",
        icon: NurseCap,
        opens: "nursing",
        permission: PERMISSION.clinicNurse,
      },
      {
        id: "care",
        name: "Atención médica",
        icon: Stethoscope,
        opens: "care",
        permission: PERMISSION.clinicPractise,
      },
      {
        id: "emergency",
        name: "Emergencia",
        icon: Siren,
        opens: "emergency",
        permission: PERMISSION.clinicEmergency,
      },
      {
        id: "reasons",
        name: "Motivos de acceso",
        icon: ClipboardCheck,
        opens: "reasons",
        permission: PERMISSION.clinicSupervise,
      },
      {
        id: "duplicates",
        name: "Duplicados",
        icon: UsersRound,
        opens: "duplicates",
        permission: [PERMISSION.clinicRegister, PERMISSION.clinicSupervise],
      },
      {
        id: "received",
        name: "Recibidos",
        icon: Inbox,
        opens: "received",
        permission: PERMISSION.clinicReceive,
      },
    ],
  },
  {
    // What is counted, without saying who anybody is: a new figure or dashboard goes here.
    id: "statistics",
    name: "Estadísticas",
    icon: ChartColumn,
    inside: [
      {
        id: "overview",
        name: "Panel general",
        icon: LayoutDashboard,
        opens: "overview",
        permission: PERMISSION.clinicOverview,
      },
      {
        id: "quality",
        name: "Calidad de emergencia",
        icon: Activity,
        opens: "quality",
        permission: [PERMISSION.clinicTriage, PERMISSION.clinicTriageReview],
      },
      {
        id: "studies",
        name: "Estudios",
        icon: FileChartColumn,
        opens: "studies",
        permission: [PERMISSION.clinicStudy, PERMISSION.clinicSupervise],
      },
    ],
  },
  {
    // Of a centre for its direction, and of the installation for whoever runs it: nobody is both.
    id: "administration",
    name: "Administración",
    icon: ShieldCheck,
    inside: [
      {
        id: "accounts",
        name: "Cuentas",
        icon: UserCog,
        opens: "accounts",
        permission: INSTALLATION,
      },
      {
        id: "centres",
        name: "Centros",
        icon: Building2,
        opens: "centres",
        permission: INSTALLATION,
      },
      { id: "parts", name: "Partes", icon: Puzzle, opens: "parts", permission: INSTALLATION },
      {
        id: "activity",
        name: "Actividad",
        icon: History,
        opens: "activity",
        permission: INSTALLATION,
      },
      {
        id: "team",
        name: "Equipo",
        icon: UserCog,
        opens: "team",
        permission: PERMISSION.centreStaff,
      },
      {
        id: "roles",
        name: "Roles",
        icon: IdCard,
        opens: "roles",
        permission: PERMISSION.centreStaff,
      },
      {
        id: "centre-activity",
        name: "Actividad",
        icon: History,
        opens: "centre-activity",
        permission: PERMISSION.centreStaff,
      },
      {
        id: "connections",
        name: "Conexiones",
        icon: Cable,
        opens: "connections",
        permission: PERMISSION.clinicConnect,
      },
    ],
  },
  {
    id: "setup",
    name: "Configuración",
    icon: Settings,
    inside: [
      {
        id: "catalogs",
        name: "Catálogos",
        icon: BookMarked,
        opens: "catalogs",
        permission: PERMISSION.clinicManage,
      },
      {
        id: "triage",
        name: "Ajustes de emergencia",
        icon: Timer,
        opens: "triage",
        permission: PERMISSION.clinicTriage,
      },
    ],
  },
];

/** What is left of the menu for somebody, and for what is written to find in it. */
export function keep(
  entries: readonly Entry[],
  can: (key: MenuKey) => boolean,
  wanted: string,
): Entry[] {
  return entries.flatMap((entry) => {
    if (entry.permission && ![entry.permission].flat().some(can)) return [];
    const named = foldText(t(entry.name)).includes(wanted);
    if (entry.opens) return named ? [entry] : [];
    const inside = keep(entry.inside ?? [], can, named ? "" : wanted);
    return inside.length ? [{ ...entry, inside }] : [];
  });
}
export const leaves = (entries: readonly Entry[]): Entry[] =>
  entries.flatMap((entry) => (entry.opens ? [entry] : leaves(entry.inside ?? [])));

/** What somebody may open, in the order of the menu. */
export const sectionsFor = (can: (key: MenuKey) => boolean): SectionId[] =>
  leaves(keep(MENU, can, "")).map((entry) => entry.opens!);

/** What a tab shows, by the place of the window: a section, or one of what the sections list. */
export type Place =
  | { kind: "section"; id: SectionId }
  | { kind: "new-patient" }
  | { kind: "patient"; id: string }
  | { kind: "person"; id: string }
  | { kind: "appointment"; id: string }
  | { kind: "nursing"; id: string }
  | { kind: "care"; id: string }
  | { kind: "emergency"; id: string }
  | { kind: "record"; id: string }
  | { kind: "accesses"; id: string };

/** Whoever has no record yet, being given one for what is waiting in another tab. */
export const NEW_PATIENT = "new-patient";
const PERSON = "person-";
const APPOINTMENT = "appointment-";
const NURSING = "nursing-";
const CARE = "care-";
const EMERGENCY = "emergency-";
const RECORD = "record-";
const ACCESSES = "accesses-";
export const personPlace = (id: string): string => `${PERSON}${id}`;
export const appointmentPlace = (id: string): string => `${APPOINTMENT}${id}`;
export const nursingPlace = (id: string): string => `${NURSING}${id}`;
export const carePlace = (id: string): string => `${CARE}${id}`;
export const emergencyPlace = (id: string): string => `${EMERGENCY}${id}`;
export const accessesPlace = (id: string): string => `${ACCESSES}${id}`;
export const recordPlace = (id: string): string => `${RECORD}${id}`;

export function placeOf(key: string): Place {
  const section = leaves(MENU).find((entry) => entry.opens === key);
  if (section) return { kind: "section", id: section.opens! };
  if (key === NEW_PATIENT) return { kind: "new-patient" };
  if (key.startsWith(PERSON)) return { kind: "person", id: key.slice(PERSON.length) };
  if (key.startsWith(APPOINTMENT))
    return { kind: "appointment", id: key.slice(APPOINTMENT.length) };
  if (key.startsWith(NURSING)) return { kind: "nursing", id: key.slice(NURSING.length) };
  if (key.startsWith(CARE)) return { kind: "care", id: key.slice(CARE.length) };
  if (key.startsWith(EMERGENCY)) return { kind: "emergency", id: key.slice(EMERGENCY.length) };
  if (key.startsWith(RECORD)) return { kind: "record", id: key.slice(RECORD.length) };
  if (key.startsWith(ACCESSES)) return { kind: "accesses", id: key.slice(ACCESSES.length) };
  return { kind: "patient", id: key };
}

/** What a tab is called until it says it itself. */
export function lookOf(key: string): { name: string; icon: LucideIcon } {
  const place = placeOf(key);
  if (place.kind === "new-patient") return { name: t("Nuevo paciente"), icon: UserPlus };
  if (place.kind === "patient") return { name: t("Paciente"), icon: User };
  if (place.kind === "person") return { name: t("Persona"), icon: Contact };
  if (place.kind === "appointment") return { name: t("Cita médica"), icon: Ticket };
  if (place.kind === "nursing") return { name: t("Enfermería"), icon: NurseCap };
  if (place.kind === "care") return { name: t("Atención médica"), icon: Stethoscope };
  if (place.kind === "emergency") return { name: t("Emergencia"), icon: Siren };
  if (place.kind === "record") return { name: t("Historia clínica"), icon: FileHeart };
  if (place.kind === "accesses") return { name: t("Accesos"), icon: Eye };
  const { name, icon } = leaves(MENU).find((entry) => entry.opens === place.id)!;
  return { name: t(name), icon };
}
