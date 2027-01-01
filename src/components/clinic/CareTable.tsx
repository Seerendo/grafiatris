import { useState } from "react";
import { t } from "@/app/i18n";
import { DataTable } from "@/components/modules/DataTable";
import { moment } from "@/components/modules/text";
import type { Column } from "@/components/modules/use-columns";
import type { CareRecord } from "@/domain/clinic-care";
import { shownCode } from "@/domain/clinic-codes";
import type { NursingRecord } from "@/domain/clinic-nursing";
import type { EmergencyRecord } from "@/server/clinic/emergency";
import { LEAVING_NAMES } from "@/domain/clinic-emergency";
import { LevelTag } from "./EmergencyParts";
import { carePlace, emergencyPlace, nursingPlace } from "./sections";
import type { Measured } from "./Vitals";

const COLUMNS: Column<CareRecord>[] = [
  { id: "start", name: "Fecha y hora", cell: (one) => moment(one.start) },
  { id: "reason", name: "Motivo de consulta", cell: (one) => one.data.reason.text, long: true },
  {
    id: "diagnosis",
    name: "Diagnóstico",
    cell: (one) =>
      one.data.diagnoses
        .map(({ code, name }) => [shownCode("icd10", code), name].filter(Boolean).join(" "))
        .join(" · "),
    long: true,
  },
  { id: "actor", name: "Registrado por", cell: (one) => one.actor, long: true },
  { id: "centre", name: "Organización", cell: (one) => one.centre, long: true },
];

/** The attentions of a patient, the last one first. */
export function CareTable({
  records,
  onOpen,
}: {
  records: readonly CareRecord[];
  onOpen: (place: string) => void;
}) {
  const [picked, setPicked] = useState("");
  if (!records.length)
    return <p className="text-sm text-muted">{t("Todavía no tiene atenciones médicas.")}</p>;
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <DataTable
        name="clinic-patient-care"
        label={t("Atenciones médicas")}
        columns={COLUMNS}
        rows={[...records]}
        keyOf={({ id }) => id}
        chosen={picked}
        onChoose={setPicked}
        onOpen={({ id }) => onOpen(carePlace(id))}
      />
    </div>
  );
}

const CAME: Column<EmergencyRecord>[] = [
  { id: "arrived", name: "Llegada", cell: (one) => moment(one.arrivedAt) },
  { id: "level", name: "Nivel", cell: (one) => <LevelTag level={one.level} /> },
  {
    id: "reason",
    name: "Motivo",
    cell: (one) => one.triageList[0]?.data.reason ?? one.arrival.reason ?? "",
    long: true,
  },
  {
    id: "to",
    name: "Destino",
    cell: (one) => (one.leaving ? t(LEAVING_NAMES[one.leaving.to]) : ""),
  },
  { id: "centre", name: "Organización", cell: (one) => one.centre, long: true },
];
/** The times a patient came to emergency, the last one first. */
export function EmergencyTable({
  records,
  onOpen,
}: {
  records: readonly EmergencyRecord[];
  onOpen: (place: string) => void;
}) {
  const [picked, setPicked] = useState("");
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <DataTable
        name="clinic-patient-emergencies"
        label={t("Emergencia")}
        columns={CAME}
        rows={[...records]}
        keyOf={({ id }) => id}
        chosen={picked}
        onChoose={setPicked}
        onOpen={({ id }) => onOpen(emergencyPlace(id))}
      />
    </div>
  );
}

/**
 * Everything that was measured of a patient, by nursing and by physicians, each with the place it
 * opens; none for what whoever looks may not open.
 */
export const measuredIn = ({
  nursing,
  records,
  nurses,
  emergencies,
}: {
  nursing: readonly NursingRecord[];
  records: readonly CareRecord[];
  nurses: boolean;
  emergencies: readonly EmergencyRecord[];
}): Measured[] => [
  ...nursing.map((one) => ({ ...one, id: nurses ? nursingPlace(one.id) : "" })),
  ...records.map((one) => ({ ...one, id: carePlace(one.id) })),
  ...emergencies.flatMap(({ id, centre, triageList }) =>
    triageList.map(({ actor, data }) => ({
      id: emergencyPlace(id),
      centre,
      actor,
      data: { takes: Object.keys(data.take.values).length ? [data.take] : [] },
    })),
  ),
];
