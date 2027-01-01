import { createHash, randomBytes, randomUUID } from "node:crypto";
import { DAY_MS } from "@/domain/clinic-agenda";
import { PERMISSION } from "@/domain/permissions";
import { KEY_DAYS, type OtherSystem, type SystemState } from "@/domain/systems";
import type { Sql } from "@/lib/db";
import { logActivity } from "@/server/audit";
import { ClinicError, requireCentre, requireKey, type ClinicContext } from "./door";

/**
 * Who may come in from another system, and with what key. The direction of a centre makes it, and
 * it opens nothing until who takes care of the data lets it in. The key is shown once: what is kept
 * is only its digest.
 */
export const keyDigest = (key: string): string => createHash("sha256").update(key).digest("hex");

type Row = {
  id: string;
  org: string;
  name: string;
  asks: boolean;
  sends: boolean;
  actorId: string;
  actor: string;
  at: unknown;
  until: unknown;
  approver: string | null;
  endedAt: unknown;
  lastAt: unknown;
};
const SYSTEMS = `select id, org_id as org, name, asks, sends, actor_id as "actorId",
  actor_name as actor, at, until, approver_name as approver, ended_at as "endedAt",
  last_at as "lastAt" from clinic_system`;
const stateOf = (row: Row): SystemState =>
  row.endedAt !== null
    ? "ended"
    : Number(row.until) <= Date.now()
      ? "over"
      : row.approver === null
        ? "waiting"
        : "open";

const told = (sql: Sql, { actor }: ClinicContext, orgId: string, message: string) =>
  logActivity(sql, {
    orgId,
    actorId: actor.id,
    actorName: actor.name,
    area: "Conexiones",
    message,
  });

export async function readSystems(
  context: ClinicContext,
  { orgId }: { orgId: string },
): Promise<{ systems: OtherSystem[] }> {
  await requireCentre(context, orgId, "exchange", [PERMISSION.clinicConnect]);
  const rows = await context.sql.query<Row>(
    `${SYSTEMS} where org_id = $1 order by ended_at is not null, at desc limit 200`,
    [orgId],
  );
  return {
    systems: rows.map((row) => ({
      id: row.id,
      name: row.name,
      asks: row.asks,
      sends: row.sends,
      actor: row.actor,
      mine: row.actorId === context.actor.id,
      at: Number(row.at),
      until: Number(row.until),
      approver: row.approver ?? "",
      lastAt: row.lastAt === null ? null : Number(row.lastAt),
      state: stateOf(row),
    })),
  };
}

export async function makeSystem(
  context: ClinicContext,
  { orgId, name, asks, sends }: { orgId: string; name: string; asks: boolean; sends: boolean },
): Promise<{ key: string }> {
  requireKey(context, PERMISSION.clinicManage);
  await requireCentre(context, orgId, "exchange", [PERMISSION.clinicManage]);
  if (!asks && !sends) throw new ClinicError("Elige qué puede hacer ese sistema.");
  const { sql, actor } = context;
  const key = `gft_${randomBytes(32).toString("base64url")}`;
  const now = Date.now();
  await sql.transaction(async (tx) => {
    const [made] = await tx`
      insert into clinic_system (id, org_id, name, key_digest, asks, sends, actor_id, actor_name,
        at, until)
      values (${randomUUID()}, ${orgId}, ${name}, ${keyDigest(key)}, ${asks}, ${sends},
        ${actor.id}, ${actor.name}, ${now}::bigint, ${now + KEY_DAYS * DAY_MS}::bigint)
      on conflict do nothing returning 1`;
    if (!made) throw new ClinicError("Ya hay una conexión con ese nombre.");
    await told(tx, context, orgId, `Creó la conexión «${name}»`);
  });
  return { key };
}

async function systemIn(context: ClinicContext, tx: Sql, id: string): Promise<Row> {
  const [row] = await tx.query<Row>(`${SYSTEMS} where id = $1 for update`, [id]);
  if (!row) throw new ClinicError("Esa conexión no está.");
  return row;
}

export async function approveSystem(context: ClinicContext, { id }: { id: string }) {
  requireKey(context, PERMISSION.clinicSupervise);
  const { sql, actor } = context;
  await sql.transaction(async (tx) => {
    const row = await systemIn(context, tx, id);
    await requireCentre({ ...context, sql: tx }, row.org, "exchange", [PERMISSION.clinicSupervise]);
    if (row.actorId === actor.id)
      throw new ClinicError("La conexión que creaste tú la aprueba otra persona.");
    if (stateOf(row) !== "waiting") throw new ClinicError("Esa conexión ya no espera.");
    await tx`update clinic_system set approver_id = ${actor.id}, approver_name = ${actor.name},
      approved_at = ${Date.now()}::bigint where id = ${id}`;
    await told(tx, context, row.org, `Aprobó la conexión «${row.name}»`);
  });
  return { id };
}

/** Either of the two closes it, at once. */
export async function endSystem(context: ClinicContext, { id }: { id: string }) {
  const { sql, actor } = context;
  await sql.transaction(async (tx) => {
    const row = await systemIn(context, tx, id);
    await requireCentre({ ...context, sql: tx }, row.org, "exchange", [PERMISSION.clinicConnect]);
    if (row.endedAt !== null) throw new ClinicError("Esa conexión ya está cerrada.");
    await tx`update clinic_system set ended_by = ${actor.name}, ended_at = ${Date.now()}::bigint
      where id = ${id}`;
    await told(tx, context, row.org, `Cerró la conexión «${row.name}»`);
  });
  return { id };
}
