import type { Patient } from "@/domain/clinic";
import { PATIENT_FIELDS, saidOf } from "@/domain/clinic-fields";
import type { Form008Source } from "@/domain/clinic-form-008";
import type { Sql } from "@/lib/db";
import { catalogOf } from "./catalog";
import { ClinicError, type ClinicContext } from "./door";
import { oneEmergencyOf } from "./emergency";
import { readForm } from "./form";

/** What each field of a patient says, as it is read: of a catalogue, the name of its line. */
async function saidBy(
  sql: Sql,
  institution: string,
  patient: Patient,
): Promise<Record<string, string>> {
  const said = PATIENT_FIELDS.filter(
    (field) => (field.when?.(patient) ?? true) && saidOf(patient, field).trim(),
  );
  const chosen = said.filter(({ kind }) => kind === "catalog");
  const items = await catalogOf(
    sql,
    { id: institution, institution },
    [...new Set(chosen.flatMap(({ catalog }) => catalog ?? []))],
    chosen.filter(({ catalog }) => catalog === "canton").map((field) => saidOf(patient, field)),
  );
  return Object.fromEntries(
    said.map((field) => {
      const text = saidOf(patient, field).trim();
      const name =
        field.kind === "catalog"
          ? items.find((one) => one.kind === field.catalog && one.id === text)?.name
          : field.choices?.find(([id]) => id === text)?.[1];
      return [field.key, name ?? (field.kind === "catalog" ? "" : text)];
    }),
  );
}

export async function readForm008(
  context: ClinicContext,
  id: string,
): Promise<{ source: Form008Source }> {
  const { source, read, institutionId } = await readForm(context, id, "emergency");
  const emergency = await oneEmergencyOf(context.sql, source.record.emergencyId!);
  if (!emergency) throw new ClinicError("Ese ingreso a emergencia no está.");
  const { arrivedAt, admittedBy, observedAt, leftAt, arrival, leaving, triageList } = emergency;
  return {
    source: {
      ...source,
      nursing: read.nursing,
      said: await saidBy(context.sql, institutionId, source.patient),
      emergency: { arrivedAt, admittedBy, observedAt, leftAt, arrival, leaving, triageList },
    },
  };
}
