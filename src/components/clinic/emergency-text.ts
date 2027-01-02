import { useEffect, useState } from "react";
import { t } from "@/app/i18n";
import {
  againAt,
  dueAt,
  LEVEL_COLORS,
  LEVEL_NAMES,
  LONGEST_STAY,
  stayUntil,
  type Level,
  type Scale,
  type Waits,
} from "@/domain/clinic-emergency";
import type { Emergency } from "@/server/clinic/emergency";
import { nameOf } from "./text";

/** How emergency is said. */
export const levelText = (level: Level): string =>
  `${t(LEVEL_COLORS[level])} · ${t(LEVEL_NAMES[level])}`;

/** Who it is, or how they are told from the rest. */
export const calledOf = ({ patient, arrival }: Emergency): string => {
  const known = patient && !patient.unidentified;
  return known
    ? nameOf(patient)
    : arrival.label
      ? t("Sin identificar: {0}", { 0: arrival.label })
      : t("Sin identificar");
};
export const ticketOf = ({ number }: Emergency): string => t("Turno {0}", { 0: number });

/** So many minutes, as they are said. */
export const lasting = (ms: number): string => {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  if (!hours) return t("{0} min", { 0: minutes });
  return minutes % 60
    ? t("{0} h {1} min", { 0: hours, 1: minutes % 60 })
    : t("{0} h", { 0: hours });
};
/** What the clock says of somebody who waits. */
export const clockOf = (one: Waits, scale: Scale, now: number) => {
  const waits = one.status === "waiting";
  const again = againAt(one, scale);
  return {
    late: waits && now >= dueAt(one, scale),
    /** They waited so long that they are to be looked at again. */
    again: again !== null && now >= again,
  };
};
/** How long they have been where they are, once it is more than they may. */
export const stayText = (one: Emergency, scale: Scale, now: number): string => {
  const until = stayUntil(one, scale);
  if (until === null || now < until) return "";
  if (one.observedAt === null)
    return t("Más de {0} en atención", { 0: lasting(scale.boxes * 60_000) });
  const most = now - one.observedAt >= LONGEST_STAY * 60_000 ? LONGEST_STAY : scale.observation;
  return t("Más de {0} en observación", { 0: lasting(most * 60_000) });
};
/** What time it is, while it is in sight; never before what it is said of was read. */
export function useNow(active: boolean, read: unknown): number {
  const [now, setNow] = useState(() => Date.now());
  const [last, setLast] = useState(read);
  if (last !== read) {
    setLast(read);
    setNow(Date.now());
  }
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    const timer = window.setInterval(tick, 15_000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}
