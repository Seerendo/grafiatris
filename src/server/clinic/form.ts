import type { CatalogDetails } from "@/domain/clinic-agenda";
import type { FormSource } from "@/domain/clinic-form";
import { centreDetails, ENTITIES } from "@/domain/centres";
import { readCare } from "./care";
import { ClinicError, wasSeen, type ClinicContext } from "./door";

/** An attention that ended, with what an official form says besides of its centre and who did it. */
export async function readForm(context: ClinicContext, id: string, of: "visit" | "emergency") {
  const read = await readCare(context, id);
  const { record, patient, background } = read;
  if (record.status !== "done") throw new ClinicError("Solo se imprime una atención terminada.");
  if (of === "visit" && record.emergencyId)
    throw new ClinicError(
      "El formulario 002 es de consulta externa, y esta atención es de emergencia.",
    );
  if (of === "emergency" && !record.emergencyId)
    throw new ClinicError("El formulario 008 es de emergencia, y esta atención no lo es.");
  const { sql, actor } = context;
  const [centre] = await sql<{
    healthCode: string | null;
    details: string;
    institution: string;
    institutionId: string;
    apart: boolean;
    written: unknown;
  }>`
    select o.health_code as "healthCode", o.details, i.name as institution, i.id as "institutionId",
      i.id <> o.id as apart,
      (select max(at) from clinic_care_version where care_id = n.id) as written
    from clinic_care n join app_org o on o.id = n.org_id
      join clinic_patient p on p.id = n.patient_id join app_org i on i.id = p.org_id
    where n.id = ${id}`;
  // As in export.ts: the one of its centre who comes in with that account.
  const [who] = await sql<{ details: string }>`
    select c.details from clinic_care n join clinic_catalog c on c.kind = 'professional'
      and c.org_id = n.org_id and c.details::json ->> 'accountId' = n.actor_id
    where n.id = ${id} order by c.active desc, c.created_at, c.id limit 1`;
  const { entity } = centreDetails(centre!.details);
  const details = who ? (JSON.parse(who.details) as CatalogDetails) : null;
  await wasSeen(sql, actor, { orgId: record.orgId, patientId: patient.id, action: "print" });
  const source: FormSource = {
    record,
    written: Number(centre!.written),
    patient,
    background,
    institution: centre!.apart
      ? centre!.institution
      : (ENTITIES.find(([one]) => one === entity)?.[1] ?? ""),
    healthCode: centre!.healthCode ?? "",
    professional: details && {
      given: details.given,
      family: details.family,
      family2: details.family2,
      card: details.card,
    },
  };
  return { source, read, institutionId: centre!.institutionId };
}
