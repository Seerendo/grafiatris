import { randomUUID } from "node:crypto";
import type { Condition, TriageList } from "@/domain/clinic-triage-list";
import { MSP_CONDITIONS, MSP_PERMISSION, MSP_SOURCE } from "@/domain/clinic-triage-msp";
import { PERMISSION } from "@/domain/permissions";
import type { Sql } from "@/lib/db";
import { logActivity } from "@/server/audit";
import { ClinicError, requireCentre, type ClinicContext } from "./door";
import { SCALES } from "./emergency";

/** The conditions that a centre sorts by: its direction chooses them, and answers for their use. */
const READERS = [...SCALES, PERMISSION.clinicNurse, PERMISSION.clinicPractise];

const told = (sql: Sql, { actor }: ClinicContext, orgId: string, message: string) =>
  logActivity(sql, {
    orgId,
    actorId: actor.id,
    actorName: actor.name,
    area: "Emergencia",
    message,
  });

export async function readTriageList(
  context: ClinicContext,
  { orgId }: { orgId: string },
): Promise<{ list: TriageList | null }> {
  await requireCentre(context, orgId, "emergency", READERS);
  const [row] = await context.sql<
    Omit<TriageList, "conditions" | "at"> & { conditions: string; at: unknown }
  >`
    select id, source, permission, conditions, actor_name as actor, at from clinic_triage_list
    where org_id = ${orgId} and ended_at is null`;
  return {
    list: row
      ? { ...row, conditions: JSON.parse(row.conditions) as Condition[], at: Number(row.at) }
      : null,
  };
}

export async function saveTriageList(
  context: ClinicContext,
  {
    orgId,
    own = { source: MSP_SOURCE, permission: MSP_PERMISSION, conditions: [...MSP_CONDITIONS] },
  }: {
    orgId: string;
    own?: { source: string; permission: string; conditions: Condition[] };
  },
) {
  await requireCentre(context, orgId, "emergency", SCALES);
  const { sql, actor } = context;
  const now = Date.now();
  const conditions = [...own.conditions].sort((one, other) => one.level - other.level);
  const id = randomUUID();
  await sql.transaction(async (tx) => {
    // One after another in a centre.
    await tx`select 1 from app_org where id = ${orgId} for update`;
    await tx`update clinic_triage_list set ended_at = ${now}::bigint
      where org_id = ${orgId} and ended_at is null`;
    await tx`insert into clinic_triage_list
        (id, org_id, source, permission, conditions, actor_id, actor_name, at)
      values (${id}, ${orgId}, ${own.source}, ${own.permission}, ${JSON.stringify(conditions)},
        ${actor.id}, ${actor.name}, ${now}::bigint)`;
    await told(
      tx,
      context,
      orgId,
      `Puso una lista de ${conditions.length} condiciones de triaje: ${own.source}`,
    );
  });
  return { id };
}

export async function endTriageList(
  context: ClinicContext,
  { orgId, id }: { orgId: string; id: string },
) {
  await requireCentre(context, orgId, "emergency", SCALES);
  const [row] = await context.sql<{ source: string }>`
    update clinic_triage_list set ended_at = ${Date.now()}::bigint
    where id = ${id} and org_id = ${orgId} and ended_at is null returning source`;
  if (!row) throw new ClinicError("Esa lista ya no está en uso.");
  await told(context.sql, context, orgId, `Quitó la lista de condiciones de triaje: ${row.source}`);
  return { id };
}
