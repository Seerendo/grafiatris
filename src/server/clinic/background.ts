import {
  DETAILS_OF,
  detailsFault,
  NO_BACKGROUND,
  type Background,
  type BackgroundChange,
} from "@/domain/clinic-care";
import { DAY_MS } from "@/domain/clinic-agenda";
import { ClinicError } from "./door";
import type { Sql } from "@/lib/db";
import type { ClinicContext } from "./door";
import { seal, unseal, type PatientKey } from "./seal";

/** What is true of a patient beyond one attention: nursing and physicians write it. */
const PART = "background";

export async function readBackground(sql: Sql, key: PatientKey) {
  const [row] = await sql<{ data: string; version: unknown }>`
    select data, version from clinic_background where patient_id = ${key.id}`;
  return {
    version: Number(row?.version ?? 0),
    background: row ? (JSON.parse(unseal(key, PART, row.data)) as Background) : NO_BACKGROUND,
  };
}

/** What the national guide asks of a health problem, and is of the list where there is one. */
const CODED = ["problem", "illness"];
/** What is added is right, and its codes are of the list. What was there is left as it is. */
export async function requireBackground(
  sql: Sql,
  { add }: BackgroundChange,
  known: Background,
  now: number,
): Promise<void> {
  const fresh = add.filter((one) => !known.items.some(({ id }) => id === one.id));
  // Where they are it may be tomorrow already.
  const today = new Date(now + DAY_MS / 2).toISOString().slice(0, 10);
  for (const one of fresh) {
    const fault = detailsFault(one, today);
    if (fault) throw new ClinicError(fault);
  }
  const coded = fresh.filter((one) => DETAILS_OF[one.kind].includes("code"));
  const codes = [...new Set(coded.flatMap(({ code }) => code || []))];
  if (codes.length) {
    const rows = await sql`
      select 1 from clinic_code where system = 'icd10' and active
        and code = any(string_to_array(${codes.join("\n")}, E'\\n'))`;
    if (rows.length < codes.length) throw new ClinicError("Ese diagnóstico no está en la lista.");
  }
  if (coded.some((one) => !one.code && CODED.includes(one.kind))) {
    const [list] = await sql`select 1 from clinic_code where system = 'icd10' and active limit 1`;
    if (list) throw new ClinicError("Elige el código CIE-10 del problema de salud.");
  }
}

/** With the patient held, so nobody else writes over what was read. */
export async function keepBackground(
  tx: Sql,
  { actor }: ClinicContext,
  key: PatientKey,
  known: { version: number; background: Background },
  background: Background,
  now: number,
): Promise<void> {
  const text = JSON.stringify(background);
  if (text === JSON.stringify(known.background)) return;
  const next = known.version + 1;
  await tx`insert into clinic_background (patient_id, data, version, updated_at)
    values (${key.id}, ${seal(key, PART, text)}, ${next}, ${now}::bigint)
    on conflict (patient_id) do update set data = excluded.data, version = excluded.version,
      updated_at = excluded.updated_at`;
  await tx`insert into clinic_background_version
      (patient_id, version, data, actor_id, actor_name, at)
    values (${key.id}, ${next}, ${seal(key, `background-version:${next}`, text)},
      ${actor.id}, ${actor.name}, ${now}::bigint)`;
}
