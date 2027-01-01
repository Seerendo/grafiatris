import { randomUUID } from "node:crypto";
import { documentKey, type PatientDocument } from "@/domain/clinic";
import { COUNTRIES, longCountry } from "@/domain/clinic-standards";
import { DAY_MS } from "@/domain/clinic-agenda";
import { MOST_BYTES } from "@/domain/systems";
import type { Sql } from "@/lib/db";
import { counter, logActivity, refusedTooOften, requestIp } from "@/server/audit";
import { encryptionReady } from "@/server/crypto";
import { recordFor } from "./care";
import { ClinicError, wasSeen, type ClinicActor } from "./door";
import { recordFile } from "./export";
import { EC, uuidOf } from "./fhir";
import { FullError, receiveForeign } from "./foreign";
import { paperTerm, patientOf, type PatientRow } from "./patients";
import { digester, openKey, seal } from "./seal";
import { keyDigest } from "./systems";

/**
 * The way in of other systems (docs/INTEROPERABILITY.md): each with its key, and to do four things.
 * It is asked for one patient at a time, by who they are and when they were born, and never lists
 * anybody. Who a patient is goes in the body: addresses stay written in many places.
 */
const MOST_FORM = 20_000;
/** Wrong dates of birth for one patient in a day, from there on it is not answered. */
const MOST_MISSES = 5;
const tooMany = counter(60);
/** Keys that are not known, by address. */
const tooManyKeys = counter(20);

const refuse = (status: number, code: string, diagnostics: string, headers = {}) =>
  say(
    status,
    { resourceType: "OperationOutcome", issue: [{ severity: "error", code, diagnostics }] },
    headers,
  );
const say = (status: number, body: object | string, headers = {}) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/fhir+json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
class Refusal extends Error {
  readonly response: Response;
  constructor(response: Response) {
    super("refused");
    this.response = response;
  }
}

/** Reads no more than what is taken, whatever it says that it is going to send. */
async function bodyOf(request: Request, most: number): Promise<string> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  for (; reader;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > most) {
      await reader.cancel().catch(() => undefined);
      throw new Refusal(refuse(413, "too-long", "The body is too large."));
    }
    parts.push(value);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(parts));
  } catch {
    throw new Refusal(refuse(400, "structure", "The body is not UTF-8."));
  }
}
const typeOf = (request: Request) =>
  (request.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
const JSON_TYPES = ["application/fhir+json", "application/json"];
function requireType(request: Request, types: readonly string[]): void {
  if (!types.includes(typeOf(request)))
    throw new Refusal(refuse(415, "not-supported", `Send it as ${types[0]}.`));
}

type System = {
  id: string;
  orgId: string;
  name: string;
  asks: boolean;
  sends: boolean;
  lastAt: unknown;
};

async function systemOf(sql: Sql, request: Request): Promise<System> {
  const unknown = () =>
    new Refusal(
      refuse(401, "login", "The key is missing, or is not valid.", {
        "www-authenticate": 'Bearer realm="grafiatris"',
      }),
    );
  const ip = requestIp(request);
  const key = /^Bearer (\S{20,200})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  const now = Date.now();
  const [row] = key
    ? await sql<System & { open: boolean }>`
        select id, org_id as "orgId", name, asks, sends, last_at as "lastAt",
          approver_id is not null and ended_at is null and until > ${now}::bigint as open
        from clinic_system where key_digest = ${keyDigest(key)}`
    : [];
  if (!row?.open) {
    if (tooManyKeys(ip)) throw new Refusal(refuse(429, "throttled", "Too many attempts."));
    if (key && !refusedTooOften(ip))
      await logActivity(sql, {
        orgId: row?.orgId ?? null,
        actorName: row?.name ?? "",
        area: "Conexiones",
        message: row
          ? "Quiso entrar con una conexión que no está abierta"
          : "Quiso entrar con una clave que no existe",
        outcome: "denied",
        ip,
      });
    throw unknown();
  }
  if (tooMany(row.id))
    throw new Refusal(refuse(429, "throttled", "Too many requests.", { "retry-after": "60" }));
  if (now - Number(row.lastAt ?? 0) > 60_000)
    await sql`update clinic_system set last_at = ${now}::bigint where id = ${row.id}`;
  return row;
}

/** In the log of who saw a patient it goes by its name, as a person does. */
const actorOf = ({ id, name }: System, requester = ""): ClinicActor => ({
  id: `system:${id}`,
  name: (requester ? `${name} · ${requester}` : name).slice(0, 200),
  keys: new Map(),
  can: () => false,
});

/** The institution whose patients they are: as for whoever works in that centre. */
async function institutionOf(sql: Sql, orgId: string): Promise<string> {
  const [row] = await sql<{ id: string }>`
    with recursive above(id, parent, depth) as (
      select id, parent_id, 0 from app_org where id = ${orgId}
      union all select o.id, o.parent_id, a.depth + 1 from app_org o join above a on o.id = a.parent
        where a.depth < 50)
    select a.id from above a left join clinic_institution i on i.org_id = a.id
    order by i.org_id is null, case when i.org_id is null then -a.depth else a.depth end limit 1`;
  return row!.id;
}

const SHORT = new Map(COUNTRIES.map((code) => [longCountry(code), code]));
/** By the systems that the exported record says them with. */
function paperOf(token: string): Pick<PatientDocument, "type" | "number" | "country"> | null {
  const at = token.lastIndexOf("|");
  if (at < 1) return null;
  const [system, number] = [token.slice(0, at), token.slice(at + 1).trim()];
  if (!documentKey(number)) return null;
  const long = /^http:\/\/hl7\.org\/fhir\/sid\/passport-([A-Z]{3})$/.exec(system)?.[1];
  if (long) {
    const country = SHORT.get(long);
    return country ? { type: "passport", number, country } : null;
  }
  if (system === `${EC}/sid/cedula`) return { type: "national", number };
  if (system === `${EC}/sid/documento-refugiado`) return { type: "refugee", number };
  return null;
}

const PERSON = `p.id, p.org_id as org, p.number, p.version, p.key, p.data,
  p.created_at as created, p.updated_at as updated`;
const publicId = (id: string) => uuidOf("patient", id);

/** Whether somebody is a patient here: nothing more is told of them. */
async function search(sql: Sql, system: System, request: Request): Promise<Response> {
  if (!system.asks) return refuse(403, "forbidden", "This key does not let you ask.");
  requireType(request, ["application/x-www-form-urlencoded"]);
  if (new URL(request.url).search)
    return refuse(400, "invalid", "Who they are goes in the body, never in the address.");
  const form = new URLSearchParams(await bodyOf(request, MOST_FORM));
  const paper = paperOf(form.get("identifier") ?? "");
  const born = form.get("birthdate") ?? "";
  if (
    !paper ||
    !/^\d{4}-\d{2}-\d{2}$/.test(born) ||
    [...form.keys()].sort().join() !== "birthdate,identifier"
  )
    return refuse(
      400,
      "required",
      "Say exactly one identifier, as system|value, and one birthdate, as YYYY-MM-DD.",
    );
  const institution = await institutionOf(sql, system.orgId);
  const digest = await digester(sql, institution);
  const [row] = await sql.query<PatientRow>(
    `select ${PERSON} from clinic_patient_document d join clinic_patient j on j.id = d.patient_id
       join clinic_patient p on p.id = coalesce(j.joined_to, j.id)
     where d.org_id = $1 and d.digest = $2 and p.number is not null`,
    [institution, digest(paperTerm(paper))],
  );
  const actor = actorOf(system);
  let found = false;
  if (row) {
    const [{ misses }] = (await sql<{ misses: number }>`
      select count(*)::int as misses from clinic_access where patient_id = ${row.id}
        and actor_id = ${actor.id} and action = 'missed'
        and at > ${Date.now() - DAY_MS}::bigint`) as [{ misses: number }];
    found = misses < MOST_MISSES && patientOf(row).born === born;
    // Neither answer tells which of the two was wrong, and both are written.
    await wasSeen(sql, actor, {
      orgId: system.orgId,
      patientId: row.id,
      action: found ? "found" : "missed",
    });
  }
  return say(200, {
    resourceType: "Bundle",
    type: "searchset",
    total: found ? 1 : 0,
    ...(found
      ? {
          entry: [
            {
              fullUrl: `urn:uuid:${publicId(row!.id)}`,
              resource: { resourceType: "Patient", id: publicId(row!.id) },
              search: { mode: "match" },
            },
          ],
        }
      : {}),
  });
}

/** All the record of who was found before, for somebody with a name and a reason. */
async function everything(
  sql: Sql,
  system: System,
  request: Request,
  asked: string,
): Promise<Response> {
  if (!system.asks) return refuse(403, "forbidden", "This key does not let you ask.");
  requireType(request, JSON_TYPES);
  let body: unknown;
  try {
    body = JSON.parse(await bodyOf(request, MOST_FORM));
  } catch (error) {
    if (error instanceof Refusal) throw error;
    return refuse(400, "structure", "The body is not JSON.");
  }
  const given = (body as { resourceType?: unknown; parameter?: unknown } | null) ?? {};
  const list =
    given.resourceType === "Parameters" && Array.isArray(given.parameter)
      ? (given.parameter as ({ name?: unknown; valueString?: unknown } | null)[])
      : [];
  const text = (name: string, most: number): string => {
    const value = list.find((one) => one?.name === name)?.valueString;
    return typeof value === "string"
      ? value
          .replace(/\p{C}+/gu, " ")
          .trim()
          .slice(0, most)
      : "";
  };
  const requester = text("requester", 100);
  const reason = text("reason", 500);
  if (requester.length < 3 || reason.length < 3)
    return refuse(
      400,
      "required",
      "Send a Parameters with who asks, as requester, and why, as reason.",
    );
  const actor = actorOf(system, requester);
  const now = Date.now();
  // Only of who that same system found today: an id by itself opens nothing.
  const seen = await sql<{ id: string }>`
    select distinct coalesce(p.joined_to, p.id) as id
    from clinic_access a join clinic_patient p on p.id = a.patient_id
    where a.actor_id = ${actor.id} and a.action = 'found' and a.at > ${now - DAY_MS}::bigint`;
  const id = seen.find((one) => publicId(one.id) === asked)?.id;
  if (!id) return refuse(404, "not-found", "Look for the patient first.");
  const file = await sql.transaction(async (tx) => {
    const [row] = await tx.query<PatientRow>(
      `select ${PERSON} from clinic_patient p where p.id = $1`,
      [id],
    );
    const reasonId = randomUUID();
    // Written before it is answered, where who takes care of the data reviews it.
    await tx`
      insert into clinic_reason (id, org_id, patient_id, kind, note, actor_id, actor_name, at, until)
      values (${reasonId}, ${system.orgId}, ${id}, 'other',
        ${seal(openKey(id, row!.key), `reason:${reasonId}`, reason)}, ${actor.id}, ${actor.name},
        ${now}::bigint, ${now}::bigint)`;
    await wasSeen(tx, actor, { orgId: system.orgId, patientId: id, action: "sent" });
    return (await recordFile(tx, await recordFor(tx, actor.id, row!, true))).file;
  });
  return say(200, file);
}

/** Leaves the record of somebody, for a person here to say whose it is. */
async function receive(sql: Sql, system: System, request: Request): Promise<Response> {
  if (!system.sends) return refuse(403, "forbidden", "This key does not let you send.");
  requireType(request, JSON_TYPES);
  const file = await bodyOf(request, MOST_BYTES);
  let fresh: boolean;
  try {
    ({ fresh } = await receiveForeign(sql, {
      orgId: system.orgId,
      systemId: system.id,
      source: system.name,
      file,
    }));
  } catch (error) {
    if (error instanceof FullError)
      return refuse(429, "throttled", "Too many are waiting to be looked at here.");
    if (error instanceof ClinicError)
      return refuse(422, "invalid", "It is not the FHIR R4 Bundle, in JSON, of one patient.");
    throw error;
  }
  if (fresh)
    await logActivity(sql, {
      orgId: system.orgId,
      actorName: system.name,
      area: "Conexiones",
      message: "Envió una historia",
      ip: requestIp(request),
    });
  return say(fresh ? 201 : 200, {
    resourceType: "OperationOutcome",
    issue: [
      {
        severity: "information",
        code: "informational",
        diagnostics: fresh
          ? "Received. A person will say whose it is."
          : "It had been received already.",
      },
    ],
  });
}

const capabilities = () => ({
  resourceType: "CapabilityStatement",
  status: "active",
  date: "2027-01-01",
  kind: "instance",
  software: { name: "Grafiatris" },
  implementation: { description: "Grafiatris" },
  fhirVersion: "4.0.1",
  format: ["application/fhir+json"],
  implementationGuide: [`${EC}/ImplementationGuide/hl7.fhir.ec.core`],
  rest: [
    {
      mode: "server",
      security: {
        description:
          "A key for each system, in Authorization: Bearer. Who a patient is goes only in the body.",
      },
      resource: [
        {
          type: "Patient",
          interaction: [{ code: "search-type" }],
          searchParam: [
            {
              name: "identifier",
              definition: "http://hl7.org/fhir/SearchParameter/Patient-identifier",
              type: "token",
              documentation: "Required, as system|value, and by POST to _search.",
            },
            {
              name: "birthdate",
              definition: "http://hl7.org/fhir/SearchParameter/individual-birthdate",
              type: "date",
              documentation: "Required, the exact day.",
            },
          ],
          operation: [
            {
              name: "everything",
              definition: "http://hl7.org/fhir/OperationDefinition/Patient-everything",
              documentation:
                "By POST, for who was found today, with a Parameters that says requester and reason.",
            },
          ],
        },
        {
          type: "Bundle",
          interaction: [{ code: "create" }],
          documentation: "The record of one patient. A person here says whose it is.",
        },
      ],
    },
  ],
});

export async function answerSystem(sql: Sql, request: Request): Promise<Response> {
  try {
    const path = new URL(request.url).pathname.replace(/^\/api\/fhir\/?/, "");
    const [part] = await sql<{ open: boolean }>`select part_open('exchange') as open`;
    if (!part?.open || !encryptionReady())
      return refuse(404, "not-found", "There is nothing here.");
    if (request.method === "GET")
      return path === "metadata"
        ? say(200, capabilities())
        : refuse(405, "not-supported", "Only metadata is read by GET.", { allow: "POST" });
    const system = await systemOf(sql, request);
    if (path === "Patient/_search") return await search(sql, system, request);
    const id = /^Patient\/([0-9a-f-]{36})\/\$everything$/.exec(decodeURIComponent(path))?.[1];
    if (id) return await everything(sql, system, request, id);
    if (path === "Bundle") return await receive(sql, system, request);
    return refuse(404, "not-supported", "That is not done here.");
  } catch (error) {
    if (error instanceof Refusal) return error.response;
    // Without the values of the query, which may be of a patient.
    console.error("[fhir]", error instanceof Error ? error.message : "error");
    return refuse(500, "exception", "It could not be done.");
  }
}
