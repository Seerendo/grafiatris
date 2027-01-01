import type { CatalogDetails, CatalogKind } from "@/domain/clinic-agenda";
import { PATIENT_FIELDS, saidOf } from "@/domain/clinic-fields";
import { readRecord } from "./care";
import { catalogOf } from "./catalog";
import type { ClinicContext } from "./door";
import { recordToFhir, type FhirCentre, type FhirGaps, type FhirProfessional } from "./fhir";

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
  const { sql } = context;
  const { patient, background, records, nursing } = await readRecord(context, patientId, true);
  const [institution] = await sql<{ id: string; name: string }>`
    select o.id, o.name from clinic_patient p join app_org o on o.id = p.org_id
    where p.id = ${patientId}`;
  const orgs = [...new Set([...records, ...nursing].map((one) => one.orgId))].join("\n");
  const centres = await sql<FhirCentre>`
    select id, name, health_code as "healthCode", tax_id as "taxId" from app_org
    where id = any(string_to_array(${orgs}, E'\\n')) order by name, id`;

  // Of each attention, the professional of its centre who comes in with that account.
  const done = await sql<{ id: string; name: string; details: string }>`
    select a.id, c.name, c.details from (
        select id, org_id, actor_id from clinic_care where patient_id = ${patientId}
        union all
        select id, org_id, actor_id from clinic_nursing where patient_id = ${patientId}
      ) a join clinic_catalog c on c.kind = 'professional' and c.org_id = a.org_id
        and c.details::json ->> 'accountId' = a.actor_id
    order by c.active, c.created_at desc, c.id`;
  const professionals = new Map(
    done.map(({ id, name, details }): [string, FhirProfessional] => {
      const { card, licence } = JSON.parse(details) as CatalogDetails;
      return [id, { name, ...(card ? { card } : {}), ...(licence ? { licence } : {}) }];
    }),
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
    institution: institution!,
    centres,
    professionals,
    catalog,
    at: Date.now(),
  });
  return { file: JSON.stringify(bundle, null, 2), gaps };
}
