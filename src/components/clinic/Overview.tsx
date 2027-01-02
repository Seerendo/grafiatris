import { useState, type ReactNode } from "react";
import { intl, t } from "@/app/i18n";
import { useCan } from "@/app/permissions";
import { useRead } from "@/components/admin/parts";
import { FormPage } from "@/components/modules/FormPage";
import { Part } from "@/components/modules/parts";
import { PLAIN } from "@/components/modules/text";
import { Select } from "@/components/ui/Select";
import { addDays } from "@/domain/clinic-agenda";
import {
  PERIODS,
  type Counted,
  type Days,
  type Outcomes,
  type Overview as Said,
  type PeriodId,
} from "@/domain/clinic-overview";
import { PERMISSION } from "@/domain/permissions";
import { centreOverview } from "@/server/clinic-overview.functions";
import type { InTab } from "./ClinicScreen";
import { DayColumns } from "./DayColumns";
import { Facts } from "./parts";
import { ZONE } from "./use-catalog";

const number = (one: number) => one.toLocaleString(intl());
const percent = (some: number, all: number) =>
  all ? (some / all).toLocaleString(intl(), { style: "percent", maximumFractionDigits: 0 }) : "—";
const dayText = (day: string, how: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T12:00:00`).toLocaleDateString(intl(), how);
const DAY = { day: "numeric", month: "short", year: "numeric" } as const;
const daysText = ({ from, end }: Days) => {
  const last = addDays(end, -1);
  return from === last ? dayText(from, DAY) : `${dayText(from, DAY)} – ${dayText(last, DAY)}`;
};
const change = (total: number, before: number) =>
  before
    ? ((total - before) / before).toLocaleString(intl(), {
        style: "percent",
        maximumFractionDigits: 0,
        signDisplay: "exceptZero",
      })
    : "";

const OUTCOMES: readonly [keyof Outcomes, string][] = [
  ["fulfilled", "Atendidas"],
  ["arrived", "Llegaron y siguen aquí"],
  ["noshow", "No vinieron"],
  ["cancelled", "Canceladas"],
  ["open", "Pasó su hora y nadie dijo qué pasó"],
  ["ahead", "Por venir"],
];

/** A row of something that is a part of the largest or of a whole: its name, its bar and how many. */
function Row({
  name,
  value,
  most,
  about,
}: {
  name: string;
  value: number;
  most: number;
  about?: string;
}) {
  return (
    <li className="text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
        <span className="shrink-0 tabular-nums">
          <span className="font-medium">{number(value)}</span>
          {about ? <span className="text-muted"> · {about}</span> : null}
        </span>
      </div>
      <div aria-hidden="true" className="mt-1 h-2 rounded-r bg-accent/15">
        <div
          style={{ width: `${most ? (value / most) * 100 : 0}%` }}
          className="h-full rounded-r bg-accent"
        />
      </div>
    </li>
  );
}

type Answer = { ok: true; overview: Said; of: PeriodId } | { ok: false; error: string };
/** How the centre goes, in numbers and of nobody. */
export function Overview({ orgId, seen, onOpen }: InTab) {
  const [at, setAt] = useState(2);
  const [period] = PERIODS[at]!;
  // Another period is read as what was asked again is, and the one in sight waits for it.
  const { said, error } = useRead(
    async (): Promise<Answer> => {
      const answer = await centreOverview({ data: { orgId, period, zone: ZONE } });
      return answer.ok ? { ok: true, overview: answer, of: period } : answer;
    },
    seen * PERIODS.length + at,
  );
  return (
    <FormPage
      name="clinic-overview"
      title={t("Panel general")}
      about={
        said
          ? t("{0}, comparado con {1}", {
              0: daysText(said.overview.period),
              1: daysText(said.overview.period.before),
            })
          : undefined
      }
      aside={
        <Select
          label={t("Periodo")}
          value={String(at)}
          onChange={(value) => setAt(Number(value))}
          className="min-w-40 text-sm"
        >
          {PERIODS.map(([id, name], index) => (
            <option key={id} value={index}>
              {t(name)}
            </option>
          ))}
        </Select>
      }
      error={t(error)}
    >
      {said ? (
        <div
          aria-busy={said.of !== period}
          data-period={said.of}
          className={`space-y-4 ${said.of === period ? "" : "opacity-50"}`}
        >
          <Figures of={said.overview} onOpen={onOpen} />
        </div>
      ) : (
        <p className="text-sm text-muted">{error ? "" : t("Cargando…")}</p>
      )}
    </FormPage>
  );
}

function Figures({ of, onOpen }: { of: Said; onOpen: InTab["onOpen"] }) {
  const scale = useCan(PERMISSION.clinicTriage);
  const reviews = useCan(PERMISSION.clinicTriageReview);
  const { period, appointments, care, nursing, patients, emergency } = of;
  const monthly = period.by === "month";
  const labels = period.starts.map((day) =>
    dayText(
      day,
      monthly
        ? { month: "long", year: "numeric" }
        : { weekday: "long", day: "numeric", month: "long" },
    ),
  );
  const ticks = period.starts.map((day) =>
    dayText(
      day,
      monthly ? { month: "short", year: "2-digit" } : { day: "numeric", month: "short" },
    ),
  );
  const series = (
    [
      ["Citas", appointments],
      ["Atenciones médicas", care],
      ["Pacientes nuevos", patients],
      ["Llegadas a emergencia", emergency],
    ] as const satisfies readonly (readonly [string, Counted | null])[]
  ).flatMap(([name, one]): { name: string; one: Counted }[] => (one ? [{ name, one }] : []));
  if (!series.length && !nursing)
    return <p className="text-sm text-muted">{t("No hay ninguna parte activa que contar.")}</p>;
  const card = (
    name: string,
    { total, before }: { total: number; before: number },
    plot?: ReactNode,
  ) => (
    <Part key={name} title={t(name)}>
      <p data-figure={name} className="text-3xl font-semibold">
        {number(total)}
      </p>
      <p className="text-xs text-muted">
        {[t("Antes: {0}", { 0: number(before) }), change(total, before)]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {plot}
    </Part>
  );
  const outcomes = appointments?.outcomes;
  const expected = outcomes ? outcomes.fulfilled + outcomes.arrived + outcomes.noshow : 0;
  return (
    <>
      <div className="grid gap-4 @3xl:grid-cols-2">
        {series.map(({ name, one }) =>
          card(
            name,
            one,
            one.total && one.columns.length > 1 ? (
              <DayColumns name={t(name)} values={one.columns} labels={labels} ticks={ticks} />
            ) : null,
          ),
        )}
      </div>
      {appointments?.total && outcomes ? (
        <div className="grid items-start gap-4 @3xl:grid-cols-2">
          <Part title={t("En qué quedaron las citas")}>
            <ul data-ui="clinic-overview-outcomes" className="space-y-3">
              {OUTCOMES.filter(([id]) => outcomes[id]).map(([id, name]) => (
                <Row
                  key={id}
                  name={t(name)}
                  value={outcomes[id]}
                  most={appointments.total}
                  about={percent(outcomes[id], appointments.total)}
                />
              ))}
            </ul>
            {expected ? (
              <p className="text-sm text-muted">
                {t("De las que se sabe si vinieron, faltó el {0}.", {
                  0: percent(outcomes.noshow, expected),
                })}
              </p>
            ) : null}
          </Part>
          <Part title={t("Citas por servicio")}>
            <ul data-ui="clinic-overview-services" className="space-y-3">
              {appointments.services.map((one) => (
                <Row
                  key={one.name}
                  name={one.name}
                  value={one.total}
                  most={appointments.services[0]!.total}
                  about={
                    one.expected
                      ? t("faltó el {0}", { 0: percent(one.noshow, one.expected) })
                      : undefined
                  }
                />
              ))}
            </ul>
          </Part>
        </div>
      ) : null}
      {care || nursing ? (
        <Part title={t("Atenciones")}>
          <Facts
            of={[
              ...(care
                ? [
                    [t("Personas atendidas en medicina"), number(care.people)] as const,
                    [t("Atenciones médicas en emergencia"), number(care.emergency)] as const,
                  ]
                : []),
              ...(nursing
                ? [
                    [
                      t("Atenciones de enfermería"),
                      `${number(nursing.total)} (${t("Antes: {0}", { 0: number(nursing.before) })})`,
                    ] as const,
                  ]
                : []),
            ]}
          />
        </Part>
      ) : null}
      {emergency && (scale || reviews) ? (
        <button type="button" onClick={() => onOpen("quality")} className={PLAIN}>
          {t("Ver calidad de emergencia")}
        </button>
      ) : null}
      {series.length && period.starts.length > 1 ? (
        <details className="rounded-xl border border-line bg-surface p-4 text-sm">
          <summary className="cursor-pointer font-medium">
            {t("Ver los números en una tabla")}
          </summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-right tabular-nums">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="py-2 text-left font-medium">{monthly ? t("Mes") : t("Día")}</th>
                  {series.map(({ name }) => (
                    <th key={name} className="py-2 pl-4 font-medium">
                      {t(name)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {labels.map((label, index) => (
                  <tr key={label}>
                    <th className="py-2 text-left font-normal">{label}</th>
                    {series.map(({ name, one }) => (
                      <td key={name} className="py-2 pl-4">
                        {number(one.columns[index]!)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
    </>
  );
}
