import { useEffect, useState } from "react";
import { t } from "@/app/i18n";
import { NoRows, useLog, Wrong } from "@/components/admin/parts";
import { DataTable } from "@/components/modules/DataTable";
import { ListPage } from "@/components/modules/ListPage";
import { moment, PLAIN } from "@/components/modules/text";
import type { Column } from "@/components/modules/use-columns";
import { Select } from "@/components/ui/Select";
import { ACCESS_NAMES, type ClinicAccess } from "@/domain/clinic";
import { clinicAccesses } from "@/server/clinic.functions";
import type { InTab } from "./ClinicScreen";
import { nameOf, numberText } from "./text";

const COLUMNS: Column<ClinicAccess>[] = [
  { id: "at", name: "Fecha y hora", cell: (one) => moment(one.at) },
  { id: "actor", name: "Quién", cell: (one) => one.actor || "—", long: true },
  { id: "action", name: "Qué hizo", cell: (one) => t(ACCESS_NAMES[one.action] ?? one.action) },
  { id: "centre", name: "Centro", cell: (one) => one.centre, long: true },
];

/** Who looked at a patient, and what they did: for whoever takes care of the data. */
export function Accesses(tab: InTab & { id: string }) {
  const [listed, setListed] = useState(false);
  // Each of the two is another list, from its start.
  return <Log key={String(listed)} {...tab} listed={listed} onListed={setListed} />;
}

function Log({
  id,
  seen,
  onTell,
  listed,
  onListed,
}: InTab & { id: string; listed: boolean; onListed: (listed: boolean) => void }) {
  const { said, rows, error, more } = useLog(
    (before) => clinicAccesses({ data: { id, listed, before } }),
    (answer) => answer.accesses,
    seen,
  );
  const [picked, setPicked] = useState("");
  const name = said ? nameOf(said.patient) : "";
  useEffect(() => {
    if (name) onTell({ title: t("Accesos: {0}", { 0: name }) });
  }, [name, onTell]);
  return (
    <ListPage
      tools={
        <>
          <div className="min-w-52 flex-1">
            <h2 className="font-medium [overflow-wrap:anywhere]">{name}</h2>
            <p className="text-xs text-muted">{said ? numberText(said.patient) : ""}</p>
          </div>
          <Select
            label={t("Ver")}
            value={listed ? "listed" : "opened"}
            onChange={(view) => onListed(view === "listed")}
            className="min-w-52 text-sm"
          >
            <option value="opened">{t("Aperturas y cambios")}</option>
            <option value="listed">{t("Listas y búsquedas")}</option>
          </Select>
        </>
      }
      bar={<Wrong>{error}</Wrong>}
      foot={
        more ? (
          <div className="shrink-0 border-t border-line p-2">
            <button type="button" onClick={more} className={PLAIN}>
              {t("Ver más")}
            </button>
          </div>
        ) : null
      }
    >
      {rows.length ? (
        <DataTable
          name="clinic-accesses"
          label={t("Accesos")}
          columns={COLUMNS}
          rows={rows}
          keyOf={({ seq }) => String(seq)}
          chosen={picked}
          onChoose={setPicked}
          // All that is said of it is in its row.
          onOpen={({ seq }) => setPicked(String(seq))}
          closed={() => true}
        />
      ) : (
        <NoRows>{said ? t("No hay ninguno.") : error ? "" : t("Cargando…")}</NoRows>
      )}
    </ListPage>
  );
}
