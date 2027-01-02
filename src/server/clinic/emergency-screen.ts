import { randomBytes } from "node:crypto";
import type { Scale } from "@/domain/clinic-emergency";
import type { Sql } from "@/lib/db";
import { counter, logActivity, requestIp } from "@/server/audit";
import { requireCentre, type ClinicContext } from "./door";
import { scaleOf, SCALES } from "./emergency";
import { keyDigest } from "./systems";

/**
 * The screen of the waiting room (docs/EMERGENCY.md): a key that opens numbers, and nothing else.
 * It hangs in sight of everybody with no session in it, so neither who they are, nor what for, nor
 * the level of any of them ever goes to it. Nor how many wait in each: of one alone it says theirs.
 */
const PART = "emergency";

const told = (sql: Sql, { actor }: ClinicContext, orgId: string, message: string) =>
  logActivity(sql, {
    orgId,
    actorId: actor.id,
    actorName: actor.name,
    area: "Emergencia",
    message,
  });

export async function readScreen(context: ClinicContext, { orgId }: { orgId: string }) {
  await requireCentre(context, orgId, PART, SCALES);
  const [row] = await context.sql<{ actor: string; at: unknown }>`
    select actor_name as actor, at from clinic_emergency_screen where org_id = ${orgId}`;
  return { screen: row ? { actor: row.actor, at: Number(row.at) } : null };
}

/** Another key shuts out the one before. It is said once. */
export async function makeScreen(context: ClinicContext, { orgId }: { orgId: string }) {
  await requireCentre(context, orgId, PART, SCALES);
  const { sql, actor } = context;
  const key = `sala_${randomBytes(32).toString("base64url")}`;
  const now = Date.now();
  await sql`insert into clinic_emergency_screen (org_id, key_digest, actor_name, at)
    values (${orgId}, ${keyDigest(key)}, ${actor.name}, ${now}::bigint)
    on conflict (org_id) do update set key_digest = excluded.key_digest,
      actor_name = excluded.actor_name, at = excluded.at`;
  await told(sql, context, orgId, "Abrió la pantalla de la sala de espera");
  return { key };
}

export async function closeScreen(context: ClinicContext, { orgId }: { orgId: string }) {
  await requireCentre(context, orgId, PART, SCALES);
  await context.sql`delete from clinic_emergency_screen where org_id = ${orgId}`;
  await told(context.sql, context, orgId, "Cerró la pantalla de la sala de espera");
  return { orgId };
}

/** For how long a number is said to go in. */
const CALLED_MS = 5 * 60_000;
export type WaitingRoom = {
  centre: string;
  minutes: Scale["minutes"];
  /** Who was just called, the last one first. */
  called: number[];
  /** Without a level yet, as they came. */
  toTriage: number[];
  /** With one, by their number, which does not say who goes first. */
  toCare: number[];
};
const tooMany = counter(60);

export async function answerScreen(sql: Sql, request: Request): Promise<Response> {
  const say = (status: number, body: object) =>
    Response.json(body, { status, headers: { "cache-control": "no-store" } });
  const key = /^Bearer (sala_[\w-]{43})$/.exec(request.headers.get("authorization") ?? "")?.[1];
  if (tooMany(requestIp(request))) return say(429, {});
  const [row] = key
    ? await sql<{ orgId: string; centre: string }>`
        select s.org_id as "orgId", o.name as centre
        from clinic_emergency_screen s join app_org o on o.id = s.org_id
        where s.key_digest = ${keyDigest(key)} and part_open(${PART})`
    : [];
  if (!row) return say(401, {});
  const there = await sql<{ number: unknown; level: number | null; careAt: unknown }>`
    select number, level, care_at as "careAt" from clinic_emergency
    where org_id = ${row.orgId} and left_at is null
      and (status = 'waiting' or care_at > ${Date.now() - CALLED_MS}::bigint)
    order by care_at desc nulls last, number limit 500`;
  const waits = there.filter(({ careAt }) => careAt === null);
  const numbers = (rows: typeof there) => rows.map(({ number }) => Number(number));
  const body: WaitingRoom = {
    centre: row.centre,
    minutes: (await scaleOf(sql, row.orgId)).minutes,
    called: numbers(there.filter(({ careAt }) => careAt !== null)),
    toTriage: numbers(waits.filter(({ level }) => level === null)),
    toCare: numbers(waits.filter(({ level }) => level !== null)),
  };
  return say(200, body);
}
