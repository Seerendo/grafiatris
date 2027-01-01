import { Download } from "lucide-react";
import { useState } from "react";
import { t } from "@/app/i18n";
import { Part, Problem } from "@/components/modules/parts";
import { PRIMARY } from "@/components/modules/text";
import type { Patient } from "@/domain/clinic";
import { exportClinicalRecord } from "@/server/clinic-care.functions";
import type { FhirGaps } from "@/server/clinic/fhir";

/** What whoever exports can have put right, in the words of where it is written. */
const lacksOf = ({ paper, centres, professionals, diagnoses, allergies }: FhirGaps): string[] => [
  ...(paper ? [t("El paciente no tiene un documento que otros sistemas reconozcan.")] : []),
  ...(centres.length ? [t("Centros sin Unicódigo ni RUC: {0}.", { 0: centres.join(", ") })] : []),
  ...(professionals.length
    ? [
        t("Profesionales sin registro ni cédula válida vinculados a su cuenta: {0}.", {
          0: professionals.join(", "),
        }),
      ]
    : []),
  ...(allergies ? [t("Alergias que no dicen a qué son: {0}.", { 0: allergies })] : []),
  ...(diagnoses ? [t("Diagnósticos sin código CIE-10: {0}.", { 0: diagnoses })] : []),
];

function download(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/fhir+json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // The browser reads it after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** The record of a patient as a file for another system. */
export function ExportRecord({ patient }: { patient: Patient }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lacks, setLacks] = useState<string[] | null>(null);
  const take = async () => {
    setBusy(true);
    setError("");
    setLacks(null);
    const answer = await exportClinicalRecord({ data: { id: patient.id } }).catch(() => null);
    setBusy(false);
    if (!answer?.ok) return setError(t(answer?.error ?? "No se pudo completar."));
    // Its name says nobody's: it is seen by whoever looks at the folder.
    download(`historia-${patient.number ?? "sin-numero"}.fhir.json`, answer.file);
    setLacks(lacksOf(answer.gaps));
  };
  return (
    <Part title={t("Exportar la historia")}>
      <p className="text-sm">
        {t(
          "Un archivo HL7 FHIR R4 con sus datos, antecedentes y todas las atenciones terminadas, para entregarlo a otro sistema de salud.",
        )}
      </p>
      <p className="text-sm text-muted">
        {t(
          "El archivo no está cifrado: quien lo tenga puede leer toda la historia. Queda registrado que lo descargaste.",
        )}
      </p>
      <button type="button" disabled={busy} onClick={() => void take()} className={PRIMARY}>
        <Download aria-hidden="true" className="size-4" />
        {busy ? t("Preparando…") : t("Descargar archivo")}
      </button>
      {error ? <Problem>{error}</Problem> : null}
      {lacks ? (
        <div role="status" className="space-y-1 text-sm">
          <p>{t("Archivo descargado.")}</p>
          {lacks.length ? (
            <>
              <p>{t("Lo que le falta para que otro sistema lo reconozca:")}</p>
              <ul className="list-disc space-y-1 pl-5">
                {lacks.map((one) => (
                  <li key={one}>{one}</li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
    </Part>
  );
}
