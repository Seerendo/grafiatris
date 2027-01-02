import { momentIn, partsIn, validZone } from "@/domain/clinic-agenda";
import {
  periodOf,
  type Counted,
  type Days,
  type Outcomes,
  type Overview,
  type PeriodId,
} from "@/domain/clinic-overview";
import { PERMISSION } from "@/domain/permissions";
import { ClinicError, requireCentre, type ClinicContext } from "./door";

/**
 * How a centre goes: how many, and never who (docs/DESIGN.md). It opens nothing that is sealed,
 * and what is of a part that is off is not counted.
 */
type Row = { at: unknown; count: unknown };

export async function readOverview(
  context: ClinicContext,
  { orgId, period: id, zone }: { orgId: string; period: PeriodId; zone: string },
): Promise<Overview> {
  const { sql } = context;
  await requireCentre(context, orgId, "clinic", [PERMISSION.clinicOverview]);
  if (!validZone(zone)) throw new ClinicError("No se pudo completar.");
  const now = Date.now();
  const period = periodOf(id, partsIn(now, zone).day);
  const start = (day: string) => momentIn(day, 0, zone);
  const edges = period.starts.map(start).join();
  const span = ({ from, end }: Days) => [start(from), start(end)] as const;
  const [from, to] = span(period);
  const [first, last] = span(period.before);
  const counted = (rows: readonly Row[]): Counted => {
    const columns = period.starts.map(() => 0);
    let before = 0;
    for (const { at, count } of rows)
      // None is of the period before.
      if (at === null) before += Number(count);
      else columns[Number(at) - 1]! += Number(count);
    return { total: columns.reduce((sum, one) => sum + one, 0), before, columns };
  };
  const parts = new Set(
    (await sql<{ id: string }>`select id from app_part where enabled`).map((part) => part.id),
  );
  const of = <T>(part: string, read: () => Promise<T>) => (parts.has(part) ? read() : null);

  const [appointments, care, nursing, patients, emergency] = await Promise.all([
    of("appointments", async () => {
      const rows = await sql<Row & { service: string; status: string; past: boolean }>`
        select case when a.starts_at >= ${from}::bigint then
            width_bucket(a.starts_at, string_to_array(${edges}, ',')::bigint[]) end as at,
          s.name as service, a.status, a.starts_at < ${now}::bigint as past, count(*) as count
        from clinic_appointment a join clinic_service s on s.id = a.service_id
        where a.org_id = ${orgId}
          and ((a.starts_at >= ${from}::bigint and a.starts_at < ${to}::bigint)
            or (a.starts_at >= ${first}::bigint and a.starts_at < ${last}::bigint))
        group by 1, 2, 3, 4`;
      const outcomes: Outcomes = {
        fulfilled: 0,
        arrived: 0,
        noshow: 0,
        cancelled: 0,
        open: 0,
        ahead: 0,
      };
      const services = new Map<string, { total: number; noshow: number; expected: number }>();
      for (const { at, service, status, past, count } of rows) {
        if (at === null) continue;
        const many = Number(count);
        outcomes[status === "booked" ? (past ? "open" : "ahead") : (status as "fulfilled")] += many;
        const one = services.get(service) ?? { total: 0, noshow: 0, expected: 0 };
        one.total += many;
        if (status === "noshow") one.noshow += many;
        if (["noshow", "arrived", "fulfilled"].includes(status)) one.expected += many;
        services.set(service, one);
      }
      return {
        ...counted(rows),
        outcomes,
        services: [...services]
          .map(([name, one]) => ({ name, ...one }))
          .sort((one, other) => other.total - one.total || one.name.localeCompare(other.name)),
      };
    }),
    of("care", async () => {
      const [rows, [more]] = await Promise.all([
        sql<Row>`
          select case when started_at >= ${from}::bigint then
              width_bucket(started_at, string_to_array(${edges}, ',')::bigint[]) end as at,
            count(*) as count
          from clinic_care where org_id = ${orgId} and status = 'done'
            and ((started_at >= ${from}::bigint and started_at < ${to}::bigint)
              or (started_at >= ${first}::bigint and started_at < ${last}::bigint))
          group by 1`,
        // Two records of one person, once they are joined, are one.
        sql<{ people: unknown; emergency: unknown }>`
          select count(distinct coalesce(p.joined_to, p.id)) as people,
            count(c.emergency_id) as emergency
          from clinic_care c join clinic_patient p on p.id = c.patient_id
          where c.org_id = ${orgId} and c.status = 'done'
            and c.started_at >= ${from}::bigint and c.started_at < ${to}::bigint`,
      ]);
      return {
        ...counted(rows),
        people: Number(more!.people),
        emergency: Number(more!.emergency),
      };
    }),
    of("nursing", async () => {
      const [row] = await sql<{ total: unknown; before: unknown }>`
        select count(*) filter (where started_at >= ${from}::bigint and started_at < ${to}::bigint)
            as total,
          count(*) filter (where started_at >= ${first}::bigint and started_at < ${last}::bigint)
            as before
        from clinic_nursing where org_id = ${orgId} and started_at >= ${first}::bigint`;
      return { total: Number(row!.total), before: Number(row!.before) };
    }),
    // A patient is of the institution: where they were registered is where it was written.
    of("admission", async () =>
      counted(
        await sql<Row>`
          select case when a.at >= ${from}::bigint then
              width_bucket(a.at, string_to_array(${edges}, ',')::bigint[]) end as at,
            count(*) as count
          from clinic_access a join clinic_patient p on p.id = a.patient_id
          where a.org_id = ${orgId} and a.action = 'create' and p.joined_to is null
            and ((a.at >= ${from}::bigint and a.at < ${to}::bigint)
              or (a.at >= ${first}::bigint and a.at < ${last}::bigint))
          group by 1`,
      ),
    ),
    of("emergency", async () =>
      counted(
        await sql<Row>`
          select case when arrived_at >= ${from}::bigint then
              width_bucket(arrived_at, string_to_array(${edges}, ',')::bigint[]) end as at,
            count(*) as count
          from clinic_emergency where org_id = ${orgId} and not mistaken
            and ((arrived_at >= ${from}::bigint and arrived_at < ${to}::bigint)
              or (arrived_at >= ${first}::bigint and arrived_at < ${last}::bigint))
          group by 1`,
      ),
    ),
  ]);
  return { period, appointments, care, nursing, patients, emergency };
}
