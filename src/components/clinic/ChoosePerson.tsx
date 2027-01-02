import { useCallback, useState } from "react";
import { t } from "@/app/i18n";
import type { Patient, PatientData, Relative } from "@/domain/clinic";
import { clinicPatient } from "@/server/clinic.functions";
import { Finder } from "./Finder";
import { NewPatient } from "./PatientForm";

export type Found = { patient: Patient; kin: Relative[] };

/**
 * Somebody of Personas, or a new one, chosen over the form that asks for them. Registering
 * one (`making`) takes the place of the form, and on the way back what was written is as it was.
 */
export function ChoosePerson({
  orgId,
  title,
  except,
  start,
  makes = true,
  making,
  onMaking,
  onBack,
  onChosen,
  onTell,
}: {
  orgId: string;
  title: string;
  except?: string;
  /** What is known of the new one. */
  start?: Partial<PatientData>;
  /** Whether one may be registered here. */
  makes?: boolean;
  making: boolean;
  onMaking: (making: boolean) => void;
  onBack: () => void;
  onChosen: (found: Found) => void;
  onTell: (change: { dirty: boolean }) => void;
}) {
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const choose = useCallback(
    async (id: string) => {
      const answer = await clinicPatient({ data: { id } }).catch(() => null);
      if (answer?.ok) return onChosen(answer);
      onMaking(false);
      setError(t(answer?.error ?? "No se pudo completar."));
    },
    [onChosen, onMaking],
  );
  if (making)
    return (
      <NewPatient
        orgId={orgId}
        person
        start={start}
        onBack={() => onMaking(false)}
        onSaved={(id) => void choose(id)}
        onTell={onTell}
      />
    );
  return (
    <Finder
      orgId={orgId}
      seen={0}
      title={title}
      people
      except={except}
      query={query}
      onQuery={setQuery}
      onChoose={(one) => void choose(one.id)}
      onNew={makes ? () => onMaking(true) : undefined}
      onClose={onBack}
      error={error}
    />
  );
}
