import { useState } from "react";
import { t } from "@/app/i18n";
import type { InTab } from "@/components/clinic/ClinicScreen";
import { DataTable } from "@/components/modules/DataTable";
import { moment, PLAIN } from "@/components/modules/text";
import type { Column } from "@/components/modules/use-columns";
import type { Event } from "@/server/accounts";
import { activityList, centreActivity } from "@/server/accounts.functions";
import { NoRows, Tag, useLog, Wrong } from "./parts";

const COLUMNS: Column<Event>[] = [
  { id: "at", name: "Fecha y hora", cell: (one) => moment(Date.parse(one.at)) },
  { id: "actor", name: "Quién", cell: (one) => one.actor || "—" },
  {
    id: "area",
    name: "Área",
    cell: (one) => <Tag bad={one.outcome === "denied"}>{t(one.area)}</Tag>,
  },
  {
    id: "message",
    name: "Qué hizo",
    cell: (one) => (
      <span className="block min-w-64 whitespace-normal @max-3xl:min-w-0 [overflow-wrap:anywhere]">
        {t(one.message)}
      </span>
    ),
  },
];

/** The log, a page at a time: of a centre, or of all the installation. */
export function Activity({ orgId, centres, seen, all = false }: InTab & { all?: boolean }) {
  const { said, rows, error, more } = useLog(
    (before) =>
      all ? activityList({ data: { before } }) : centreActivity({ data: { orgId, before } }),
    (answer) => answer.events,
    seen,
  );
  const [picked, setPicked] = useState("");
  const centre = centres.find(({ id }) => id === orgId)?.name ?? t("este centro");
  return (
    <div className="flex h-full flex-col">
      <Wrong>{error}</Wrong>
      <div
        data-ui="activity-about"
        className="shrink-0 border-b border-line px-4 py-2 text-sm [overflow-wrap:anywhere]"
      >
        <p className="font-medium">
          {all ? t("Actividad de toda la instalación") : t("Actividad de {0}", { 0: centre })}
        </p>
        <p className="text-xs text-muted">
          {all
            ? t("Cuentas, centros y partes, y lo que registra cada centro.")
            : t("Solo lo de este centro: ni lo de otros ni lo de la instalación.")}
        </p>
      </div>
      <div className="min-h-0 flex-1">
        {rows.length ? (
          <DataTable
            name="activity"
            label={t("Actividad")}
            columns={COLUMNS}
            rows={rows}
            keyOf={({ seq }) => String(seq)}
            chosen={picked}
            onChoose={setPicked}
            onOpen={({ seq }) => setPicked(String(seq))}
            closed={() => true}
          />
        ) : (
          <NoRows>
            {said
              ? all
                ? t("Todavía no hay actividad registrada en la instalación.")
                : t("Todavía no hay actividad registrada en {0}.", { 0: centre })
              : error
                ? ""
                : t("Cargando…")}
          </NoRows>
        )}
      </div>
      {more ? (
        <div className="shrink-0 border-t border-line p-2">
          <button type="button" onClick={more} className={PLAIN}>
            {t("Ver más")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
