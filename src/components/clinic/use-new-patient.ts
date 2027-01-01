import { useEffect, useRef, useState } from "react";
import { t } from "@/app/i18n";
import type { Patient } from "@/domain/clinic";
import { clinicPatient } from "@/server/clinic.functions";
import type { InTab } from "./ClinicScreen";

/** Gives a record, in another tab, to whoever was looked for and has none, and goes on with them. */
export function useNewPatient(
  onRegister: InTab["onRegister"],
  onChoose: (patient: Patient) => void,
) {
  const [error, setError] = useState("");
  const latest = useRef({ onRegister, onChoose });
  useEffect(() => {
    latest.current = { onRegister, onChoose };
  });
  // Once what asked for them is gone, nobody waits for the new one.
  useEffect(() => () => latest.current.onRegister(null), []);
  const made = async (id: string) => {
    const answer = await clinicPatient({ data: { id } }).catch(() => null);
    if (answer?.ok) latest.current.onChoose(answer.patient);
    else setError(t(answer?.error ?? "No se pudo completar."));
  };
  return { error, begin: () => onRegister((id) => void made(id)) };
}
