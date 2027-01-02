import { UNSEEN, type Leaving, type Level, type Triage } from "@/domain/clinic-emergency";
import { figuresOf, toReview, type Figures } from "@/domain/clinic-emergency-figures";
import { PERMISSION } from "@/domain/permissions";
import type { Sql } from "@/lib/db";
import { ClinicError, requireCentre, wasSeen, type ClinicContext } from "./door";
import { oneEmergencyOf, scaleOf, SCALES } from "./emergency";
import { openKey, seal, unseal } from "./seal";

/**
 * How the service goes, in numbers, for whoever directs it and whoever works in it; and the triages
 * that somebody else looks at again (docs/EMERGENCY.md). Who reviews is clinical, sees no name, and
 * never gets their own.
 */
const PART = "emergency";
const REVIEWERS = [PERMISSION.clinicTriageReview];
export type Span = { orgId: string; from: number; to: number };

type Made = { id: string; actorId: string; level: unknown; review: unknown; complete: unknown };
const madeIn = (sql: Sql, { orgId, from, to }: Span) => sql<Made>`
  select t.id, t.actor_id as "actorId", t.level, r.level as review, r.complete
  from clinic_triage t join clinic_emergency e on e.id = t.emergency_id
    left join clinic_triage_review r on r.triage_id = t.id
  where e.org_id = ${orgId} and not e.mistaken and t.at >= ${from}::bigint and t.at < ${to}::bigint
  order by md5(t.id)`;
/** Of each person so many, always the same ones: by what nobody chooses. */
function pendingOf(made: readonly Made[]): { asked: number; pending: Made[] } {
  const people = new Map<string, Made[]>();
  for (const one of made) people.set(one.actorId, [...(people.get(one.actorId) ?? []), one]);
  let asked = 0;
  const pending: Made[] = [];
  for (const theirs of people.values()) {
    const done = theirs.filter(({ review }) => review !== null).length;
    const wanted = Math.max(toReview(theirs.length), done);
    asked += wanted;
    pending.push(...theirs.filter(({ review }) => review === null).slice(0, wanted - done));
  }
  return { asked, pending };
}

export type Audit = {
  asked: number;
  done: number;
  same: number;
  /** Whoever reviewed would have said more urgent, or less. */
  more: number;
  less: number;
  incomplete: number;
};
export async function readQuality(
  context: ClinicContext,
  span: Span,
): Promise<{ figures: Figures; audit: Audit; reviews: boolean; mine: number }> {
  const { sql, actor } = context;
  const { orgId, from, to } = span;
  await requireCentre(context, orgId, PART, [...SCALES, ...REVIEWERS]);
  const rows = await sql<
    Record<
      "arrivedAt" | "firstTriageAt" | "careAt" | "leftAt" | "observedAt" | "triages",
      unknown
    > & {
      id: string;
      key: string;
      level: number | null;
      leaving: string | null;
    }
  >`
    select id, key, level, arrived_at as "arrivedAt", first_triage_at as "firstTriageAt",
      care_at as "careAt", left_at as "leftAt", observed_at as "observedAt", triages,
      case when care_at is null then leaving end as leaving
    from clinic_emergency where org_id = ${orgId} and not mistaken
      and arrived_at >= ${from}::bigint and arrived_at < ${to}::bigint`;
  const time = (value: unknown) => (value === null ? null : Number(value));
  const figures = figuresOf(
    rows.map((row) => ({
      level: row.level as Level | null,
      arrivedAt: Number(row.arrivedAt),
      firstTriageAt: time(row.firstTriageAt),
      careAt: time(row.careAt),
      leftAt: time(row.leftAt),
      observedAt: time(row.observedAt),
      triages: Number(row.triages),
      // Who died before anybody could begin did not go unseen.
      unseen:
        row.leaving !== null &&
        UNSEEN.includes(
          (JSON.parse(unseal(openKey(row.id, row.key), "leaving", row.leaving)) as Leaving).to,
        ),
    })),
    await scaleOf(sql, orgId),
    Date.now(),
  );
  const made = await madeIn(sql, span);
  const done = made.filter(({ review }) => review !== null);
  const { asked, pending } = pendingOf(made);
  const held = actor.keys.get(orgId) ?? [];
  const reviews = REVIEWERS.some((key) => held.includes(key));
  return {
    figures,
    audit: {
      asked,
      done: done.length,
      same: done.filter((one) => Number(one.review) === Number(one.level)).length,
      more: done.filter((one) => Number(one.review) < Number(one.level)).length,
      less: done.filter((one) => Number(one.review) > Number(one.level)).length,
      incomplete: done.filter(({ complete }) => !complete).length,
    },
    reviews,
    mine: reviews ? pending.filter(({ actorId }) => actorId !== actor.id).length : 0,
  };
}

export type ToReview = {
  triage: Triage;
  number: number;
  arrivedAt: number;
  born: string | null;
  bornAbout: boolean;
};
/** One that waits to be looked at, without saying who it is of nor who made it. */
export async function nextReview(
  context: ClinicContext,
  span: Span,
): Promise<{ next: ToReview | null }> {
  const { sql, actor } = context;
  await requireCentre(context, span.orgId, PART, REVIEWERS);
  const { pending } = pendingOf(await madeIn(sql, span));
  const one = pending.find(({ actorId }) => actorId !== actor.id);
  if (!one) return { next: null };
  const [of] = await sql<{ emergencyId: string }>`
    select emergency_id as "emergencyId" from clinic_triage where id = ${one.id}`;
  const emergency = (await oneEmergencyOf(sql, of!.emergencyId))!;
  const { patient } = emergency;
  await wasSeen(sql, actor, {
    orgId: span.orgId,
    ...(patient ? { patientId: patient.id } : {}),
    action: "audit",
  });
  const triage = emergency.triageList.find(({ id }) => id === one.id)!;
  return {
    next: {
      triage: { ...triage, actor: "" },
      number: emergency.number,
      arrivedAt: emergency.arrivedAt,
      born: patient?.born ?? null,
      bornAbout: Boolean(patient?.bornAbout),
    },
  };
}

export async function saveReview(
  context: ClinicContext,
  input: { triageId: string; level: Level; complete: boolean; note: string },
) {
  const { triageId, level, complete, note } = input;
  const { sql, actor } = context;
  return sql.transaction(async (tx) => {
    const [row] = await tx<{
      orgId: string;
      id: string;
      key: string;
      actorId: string;
      level: unknown;
      patientId: string | null;
    }>`
      select e.org_id as "orgId", e.id, e.key, e.patient_id as "patientId",
        t.actor_id as "actorId", t.level
      from clinic_triage t join clinic_emergency e on e.id = t.emergency_id
      where t.id = ${triageId}`;
    if (!row) throw new ClinicError("Ese triaje no está.");
    await requireCentre({ ...context, sql: tx }, row.orgId, PART, REVIEWERS);
    if (row.actorId === actor.id) throw new ClinicError("Tu propio triaje lo revisa otra persona.");
    if ((Number(row.level) !== level || !complete) && !note)
      throw new ClinicError("Escribe qué encontraste.");
    const sealed = seal(openKey(row.id, row.key), `review:${triageId}`, JSON.stringify(note));
    const [made] = await tx`
      insert into clinic_triage_review
        (triage_id, level, complete, note, actor_id, actor_name, at)
      values (${triageId}, ${level}, ${complete}, ${sealed}, ${actor.id}, ${actor.name},
        ${Date.now()}::bigint)
      on conflict do nothing returning 1`;
    if (!made) throw new ClinicError("Otra persona ya revisó ese triaje.");
    await wasSeen(tx, actor, {
      orgId: row.orgId,
      ...(row.patientId ? { patientId: row.patientId } : {}),
      action: "audit",
    });
    return {};
  });
}
