import { centreDetails } from "@/domain/centres";
import type { CatalogDetails, CatalogKind } from "@/domain/clinic-agenda";
import { PATIENT_FIELDS, saidOf } from "@/domain/clinic-fields";
import type { Sql } from "@/lib/db";
import { readRecord, type ClinicalRecord } from "./care";
import { catalogOf } from "./catalog";
import type { ClinicContext } from "./door";
import {
  recordToFhir,
  type FhirCentre,
  type FhirGaps,
  type FhirProfessional,
  type FhirVisit,
} from "./fhir";

/** What the patient may have been described with, besides what their fields say. */
const ALWAYS: readonly CatalogKind[] = ["relation"];

/**
 * The record of a patient, to take to another system: for whoever may read it, with the same
 * reason, and each time is written in the log of who saw them.
 */
export async function exportRecord(
  context: ClinicContext,
  patientId: string,
): Promise<{ file: string; gaps: FhirGaps }> {
  return recordFile(context.sql, await readRecord(context, patientId, true));
}

export async function recordFile(
  sql: Sql,
  { patient, background, records, nursing, emergencies }: ClinicalRecord,
): Promise<{ file: string; gaps: FhirGaps }> {
  const { id: patientId } = patient;
  const [institution] = await sql<{ id: string; name: string }>`
    select o.id, o.name from clinic_patient p join app_org o on o.id = p.org_id
    where p.id = ${patientId}`;
  const orgs = [...new Set([...records, ...nursing, ...emergencies].map((one) => one.orgId))].join(
    "\n",
  );
  const centres = await sql<
    Pick<FhirCentre, "id" | "name" | "healthCode" | "taxId"> & { details: string }
  >`
    select id, name, health_code as "healthCode", tax_id as "taxId", details from app_org
    where id = any(string_to_array(${orgs}, E'\\n')) order by name, id`;

  // Of each attention, the professional of its centre who comes in with that account.
  const done = await sql<{ id: string; name: string; details: string; specialty: string | null }>`
    select a.id, c.name, c.details, s.name as specialty from (
        select id, org_id, actor_id from clinic_care where patient_id = ${patientId}
        union all
        select id, org_id, actor_id from clinic_nursing where patient_id = ${patientId}
        union all
        select t.id, e.org_id, t.actor_id from clinic_triage t
          join clinic_emergency e on e.id = t.emergency_id where e.patient_id = ${patientId}
      ) a join clinic_catalog c on c.kind = 'professional' and c.org_id = a.org_id
        and c.details::json ->> 'accountId' = a.actor_id
      left join clinic_catalog s on s.kind = 'specialty' and s.org_id = c.org_id
        and s.id = c.details::json ->> 'specialtyId'
    order by c.active, c.created_at desc, c.id`;
  const professionals = new Map(
    done.map(({ id, name, details, specialty }): [string, FhirProfessional] => [
      id,
      { ...(JSON.parse(details) as CatalogDetails), name, ...(specialty ? { specialty } : {}) },
    ]),
  );
  // Of those that had an appointment, where it was and for what.
  const booked = await sql<{
    id: string;
    service: string | null;
    roomId: string | null;
    room: string | null;
  }>`
    select a.id, s.name as service, r.id as "roomId", r.name as room from (
        select id, appointment_id from clinic_care where patient_id = ${patientId}
        union all
        select id, appointment_id from clinic_nursing where patient_id = ${patientId}
      ) a join clinic_appointment b on b.id = a.appointment_id
      left join clinic_service s on s.id = b.service_id
      left join clinic_catalog r on r.org_id = b.org_id and r.id = b.room_id`;
  const visits = new Map(
    booked.map(({ id, service, roomId, room }): [string, FhirVisit] => [
      id,
      {
        ...(service ? { service } : {}),
        ...(roomId && room ? { room: { id: roomId, name: room } } : {}),
      },
    ]),
  );

  const said = PATIENT_FIELDS.filter((field) => field.kind === "catalog" && saidOf(patient, field));
  const kinds = [...new Set([...ALWAYS, ...said.flatMap(({ catalog }) => catalog ?? [])])];
  const cantons = said
    .filter(({ catalog }) => catalog === "canton")
    .map((field) => saidOf(patient, field));
  const catalog = await catalogOf(
    sql,
    { id: institution!.id, institution: institution!.id },
    kinds,
    cantons,
  );
  const { bundle, gaps } = recordToFhir({
    patient,
    background,
    records,
    nursing,
    emergencies,
    institution: institution!,
    centres: centres.map(({ details, ...one }) => ({ ...one, ...centreDetails(details) })),
    professionals,
    visits,
    catalog,
    at: Date.now(),
  });
  return { file: JSON.stringify(bundle, null, 2), gaps };
}
