import { useState } from "react";
import { t } from "@/app/i18n";
import { NoRows, Tag, useDoing, useLog, Wrong } from "@/components/admin/parts";
import { DataTable } from "@/components/modules/DataTable";
import { Bar, ListPage, Nothing } from "@/components/modules/ListPage";
import { BAR, moment, PLAIN } from "@/components/modules/text";
import type { Column } from "@/components/modules/use-columns";
import { Select } from "@/components/ui/Select";
import { REASON_NAMES, REVIEW_NAMES, type AccessReason, type ReasonReview } from "@/domain/clinic";
import { accessReasons, reviewAccessReason } from "@/server/clinic-reasons.functions";
import type { InTab } from "./ClinicScreen";
import { accessesPlace } from "./sections";
import { nameOf } from "./text";

const COLUMNS: Column<AccessReason>[] = [
  { id: "at", name: "Fecha y hora", cell: (one) => moment(one.at) },
  { id: "actor", name: "Quién", cell: (one) => one.actor, long: true },
  { id: "patient", name: "Paciente", cell: (one) => nameOf(one.patient), long: true },
  { id: "kind", name: "Motivo", cell: (one) => t(REASON_NAMES[one.kind]) },
  { id: "note", name: "Explicación", cell: (one) => one.note, long: true },
  { id: "attended", name: "Lo atendió", cell: (one) => (one.attended ? t("Sí") : t("No")) },
];
const REVIEWED: Column<AccessReason>[] = [
  ...COLUMNS,
  {
    id: "review",
    name: "Revisión",
    cell: (one) =>
      one.review ? <Tag bad={one.review === "wrong"}>{t(REVIEW_NAMES[one.review])}</Tag> : null,
  },
  { id: "reviewer", name: "Revisado por", cell: (one) => one.reviewer, long: true },
];

/** Why records were opened without an appointment, for whoever takes care of the data. */
export function Reasons(tab: InTab) {
  const [reviewed, setReviewed] = useState(false);
  // Each of the two is another list, from its start.
  return <List key={String(reviewed)} {...tab} reviewed={reviewed} onReviewed={setReviewed} />;
}

function List({
  orgId,
  seen,
  onOpen,
  onChanged,
  reviewed,
  onReviewed,
}: InTab & { reviewed: boolean; onReviewed: (reviewed: boolean) => void }) {
  const { said, rows, error, more } = useLog(
    (before) => accessReasons({ data: { orgId, reviewed, before } }),
    (answer) => answer.reasons,
    seen,
  );
  const [picked, setPicked] = useState("");
  const doing = useDoing(async () => onChanged());
  const one = rows.find(({ id }) => id === picked);
  const review = (id: string, said: ReasonReview) =>
    void doing.run(() => reviewAccessReason({ data: { id, review: said } }));
  return (
    <ListPage
      tools={
        <Select
          label={t("Ver")}
          value={reviewed ? "reviewed" : "waiting"}
          onChange={(view) => onReviewed(view === "reviewed")}
          className="min-w-52 text-sm @max-3xl:flex-1"
        >
          <option value="waiting">{t("Por revisar")}</option>
          <option value="reviewed">{t("Revisados")}</option>
        </Select>
      }
      bar={
        <>
          <Wrong>{error || doing.error}</Wrong>
          <Bar chosen={one && `${nameOf(one.patient)} · ${one.actor}`}>
            {one ? (
              <>
                <button
                  type="button"
                  onClick={() => onOpen(accessesPlace(one.patient.id))}
                  className={BAR}
                >
                  {t("Ver accesos")}
                </button>
                {/* Their own are for somebody else. */}
                {one.review || one.mine
                  ? null
                  : (["right", "wrong"] as const).map((said) => (
                      <button
                        key={said}
                        type="button"
                        disabled={doing.busy}
                        onClick={() => review(one.id, said)}
                        className={BAR}
                      >
                        {t(REVIEW_NAMES[said])}
                      </button>
                    ))}
              </>
            ) : null}
          </Bar>
        </>
      }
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
          name="clinic-reasons"
          label={t("Motivos de acceso")}
          columns={reviewed ? REVIEWED : COLUMNS}
          rows={rows}
          keyOf={({ id }) => id}
          chosen={picked}
          onChoose={setPicked}
          onOpen={({ id }) => setPicked(id)}
          closed={() => true}
        />
      ) : !said ? (
        <NoRows>{error ? "" : t("Cargando…")}</NoRows>
      ) : reviewed ? (
        <Nothing name="clinic-no-reasons" title={t("Todavía no se ha revisado ningún acceso.")}>
          {t("Aquí quedan los que se marcan como justificados o no justificados, y quién lo hizo.")}
        </Nothing>
      ) : (
        <Nothing name="clinic-no-reasons" title={t("No hay accesos por revisar.")}>
          {t(
            "Cuando alguien abra sin cita la historia de un paciente, aparecerá aquí con el motivo que escribió.",
          )}
        </Nothing>
      )}
    </ListPage>
  );
}
