/** Another system that comes in with a key of its own (docs/INTEROPERABILITY.md). */
export type SystemState = "waiting" | "open" | "ended" | "over";
export const SYSTEM_STATES: Record<SystemState, string> = {
  waiting: "Por aprobar",
  open: "Abierta",
  ended: "Cerrada",
  over: "Caducada",
};
export type OtherSystem = {
  id: string;
  name: string;
  asks: boolean;
  sends: boolean;
  actor: string;
  /** Made by who looks at it: somebody else lets it in. */
  mine: boolean;
  at: number;
  until: number;
  approver: string;
  lastAt: number | null;
  state: SystemState;
};
/** For how many days a key is good. */
export const KEY_DAYS = 365;
/** The largest record of another system that is taken. */
export const MOST_BYTES = 5_000_000;
/** Each part of it, in the order it is read (server/clinic/fhir-read.ts). */
export const FOREIGN_PARTS: Record<string, string> = {
  allergies: "Alergias",
  conditions: "Problemas y diagnósticos",
  medicines: "Medicinas",
  vaccines: "Vacunas",
  procedures: "Procedimientos",
  results: "Mediciones y resultados",
  family: "Antecedentes familiares",
  attentions: "Atenciones",
  notes: "Notas",
};
