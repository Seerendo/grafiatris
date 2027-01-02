import { intl, t } from "@/app/i18n";
import {
  AIRWAY_NAMES,
  BREATHING_NAMES,
  CIRCULATION_NAMES,
  glasgowOf,
  PUPIL_NAMES,
  type Level,
  type Triage,
} from "@/domain/clinic-emergency";
import { moment } from "@/components/modules/text";
import { levelText } from "./emergency-text";
import { Facts } from "./parts";

/** The colours are those of the scale, whatever the theme: what is written on them is read. */
const LOOKS: Record<Level, string> = {
  1: "bg-[#c62828] text-white",
  2: "bg-[#ef7d00] text-black",
  3: "bg-[#f5c400] text-black",
  4: "bg-[#2e7d32] text-white",
  5: "bg-[#1565c0] text-white",
};
/** Never the colour alone: its name goes with it. */
export const LevelTag = ({ level }: { level: Level | null }) => (
  <span
    data-level={level ?? 0}
    className={`inline-flex min-h-6 items-center rounded-md px-2 text-xs font-medium whitespace-nowrap ${level ? LOOKS[level] : "border border-line bg-elevated text-fg"}`}
  >
    {level ? levelText(level) : t("Sin triaje")}
  </span>
);
/** One triage as it was written. */
export function TriageFacts({ of }: { of: Triage }) {
  const { level, at, actor, data } = of;
  const { glasgow, pupils, refill, take } = data;
  return (
    <div data-ui="clinic-triage-done" className="space-y-3">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <LevelTag level={level} />
        <span className="text-muted">{[moment(at), actor].filter(Boolean).join(" · ")}</span>
      </p>
      <Facts
        of={[
          [t("Motivo"), data.reason],
          ...(data.condition
            ? ([
                [
                  t("Condición"),
                  [data.condition.group, data.condition.text].filter(Boolean).join(": "),
                ],
                [t("Nivel de la condición"), levelText(data.condition.level)],
              ] as const)
            : []),
          ...(data.why || !data.condition ? ([[t("Por qué este nivel"), data.why]] as const) : []),
          [t("Vía aérea"), t(AIRWAY_NAMES[data.airway])],
          [t("Respiración"), t(BREATHING_NAMES[data.breathing])],
          [t("Circulación"), t(CIRCULATION_NAMES[data.circulation])],
          ...(glasgow
            ? ([
                [
                  t("Glasgow"),
                  t("{0} (ocular {1}, verbal {2}, motora {3})", {
                    0: glasgowOf(glasgow),
                    1: glasgow.eyes,
                    2: glasgow.verbal,
                    3: glasgow.motor,
                  }),
                ],
              ] as const)
            : []),
          ...(pupils?.right
            ? ([[t("Pupila derecha"), t(PUPIL_NAMES[pupils.right])]] as const)
            : []),
          ...(pupils?.left
            ? ([[t("Pupila izquierda"), t(PUPIL_NAMES[pupils.left])]] as const)
            : []),
          ...(refill === undefined
            ? []
            : ([[t("Llenado capilar (s)"), refill.toLocaleString(intl())]] as const)),
          ...(take.missing ? ([[t("Por qué no se midió"), take.missing]] as const) : []),
          ...(take.note ? ([[t("Observación"), take.note]] as const) : []),
        ]}
      />
    </div>
  );
}
