import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { registerHooks } from "node:module";
import { PGlite } from "@electric-sql/pglite";
import ts from "typescript";
import type { RoleId } from "../../src/domain/permissions.ts";
import type { Sql } from "../../src/lib/db.ts";

/**
 * Runs the application's server functions as they are, on a database in memory with the real
 * migrations. Only what surrounds them is replaced: the RPC wrapper and its session (each call
 * says who makes it) and the connection. Import this file before loading
 * a `*.functions.ts` with `loadFunctions`.
 */

const root = new URL("../../", import.meta.url);

/** A day is its text, as in lib/db.ts. */
const OID_DATE = 1082;
const db = new PGlite({
  parsers: { [OID_DATE]: (value: string) => value },
});
for (const name of readdirSync(new URL("migrations/", root)).sort())
  if (name.endsWith(".sql"))
    await db.exec(readFileSync(new URL(`migrations/${name}`, root), "utf8"));

type Runs = { query: (text: string, values?: unknown[]) => Promise<{ rows: unknown[] }> };
type Work = (inner: Sql) => Promise<unknown>;

function client(on: Runs, transaction: (run: Work) => Promise<unknown>): Sql {
  const query = async (text: string, values: unknown[] = []) => (await on.query(text, values)).rows;
  const tag = (strings: TemplateStringsArray, ...values: unknown[]) =>
    query(
      strings.reduce((text, part, index) => `${text}$${index}${part}`),
      values,
    );
  return Object.assign(tag, { query, transaction }) as unknown as Sql;
}

/** As the application's own: a transaction that fails leaves nothing written. */
export const sql: Sql = client(db, (run) =>
  db.transaction((tx) => {
    const inner: Sql = client(tx, (more) => more(inner));
    return run(inner);
  }),
);

export const closeDatabase = () => db.close();

(globalThis as Record<string, unknown>).__serverFunctions = { sql };

const REPLACED: Record<string, string> = {
  "@tanstack/react-start": `
    export const createServerFn = () => {
      let parse = (input) => input;
      const builder = {
        middleware: () => builder,
        validator: (check) => ((parse = check), builder),
        handler: (run) => async ({ as, data, unread } = {}) =>
          run({ context: { userId: as }, data: unread ? data : parse(data) }),
      };
      return builder;
    };`,
  "@tanstack/react-start/server": `export const getRequest = () => new Request("http://x.test/");`,
  "@/lib/auth/middleware": `export const authMiddleware = {};`,
  "@/lib/db": `export const getSql = async () => globalThis.__serverFunctions.sql;`,
  "@/lib/auth/server": `export const getAuth = async () => { throw new Error("no auth"); };`,
};

registerHooks({
  resolve(specifier, context, next) {
    if (specifier in REPLACED) return { url: `replaced:${specifier}`, shortCircuit: true };
    const local = specifier.startsWith("@/")
      ? new URL(`src/${specifier.slice(2)}`, root)
      : /^\.\.?\//.test(specifier) && context.parentURL?.startsWith(new URL("src/", root).href)
        ? new URL(specifier, context.parentURL)
        : null;
    // The bundler finds a file without its extension; Node does not.
    const found = local && ["", ".ts", ".tsx", "/index.ts"].map((end) => new URL(local.href + end));
    const file = found?.find((url) => /\.\w+$/.test(url.pathname) && existsSync(url));
    if (!file) return next(specifier, context);
    const name = `@/${file.href.slice(new URL("src/", root).href.length).replace(/\.tsx?$/, "")}`;
    // The same module may be asked for by its relative path.
    if (name in REPLACED) return { url: `replaced:${name}`, shortCircuit: true };
    return next(file.href, context);
  },
  load(url, context, next) {
    if (url.startsWith("replaced:"))
      return {
        format: "module",
        source: REPLACED[url.slice("replaced:".length)] ?? "",
        shortCircuit: true,
      };
    // Some files use syntax that Node cannot simply strip (parameter properties).
    if (url.startsWith(new URL("src/", root).href) && /\.tsx?$/.test(url)) {
      const { outputText } = ts.transpileModule(readFileSync(new URL(url), "utf8"), {
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
      });
      return { format: "module", source: outputText, shortCircuit: true };
    }
    return next(url, context);
  },
});

type Answer = { ok: boolean; error?: string } & Record<string, any>;
/** `unread`: the data goes as it is, without its validator. */
type ServerFunction = (call: { as: string; data?: unknown; unread?: boolean }) => Promise<Answer>;

/** The functions of a file of `src/server`, each called with who calls it and its data. */
export async function loadFunctions(file: string): Promise<Record<string, ServerFunction>> {
  return import(new URL(`src/server/${file}`, root).href) as Promise<
    Record<string, ServerFunction>
  >;
}

/** An account with a live session, a password of its own, and no role. */
export async function person(id: string): Promise<void> {
  await sql`insert into "user" (id, name, email, "emailVerified")
    values (${id}, ${id}, ${`${id}@x.test`}, true)`;
  await sql`insert into account (id, "accountId", "providerId", "userId", password, "updatedAt")
    values (${id}, ${id}, 'credential', ${id}, 'original', now())`;
  await signIn(id);
  await sql`insert into app_person (user_id, login, must_change) values (${id}, ${id}, false)`;
}
export const signIn = (id: string) => sql`
  insert into "session" (id, "expiresAt", token, "updatedAt", "userId")
  values (${randomUUID()}, now() + interval '1 hour', ${randomUUID()}, now(), ${id})`;

type Roles = RoleId | readonly RoleId[];
/** Centres, each after the one it is under («uno<norte»), and who does what in them. */
export async function centres(all: Record<string, Record<string, Roles>>): Promise<void> {
  for (const [key, staff] of Object.entries(all)) {
    const [org, parent = null] = key.split("<");
    await sql`insert into app_org (id, name, parent_id) values (${org}, ${org}, ${parent})`;
    for (const [who, roles] of Object.entries(staff)) await join(org!, who, roles);
  }
}
export async function join(org: string, who: string, roles: Roles): Promise<void> {
  const [had] = await sql`select 1 from "user" where id = ${who}`;
  if (!had) await person(who);
  for (const role of [roles].flat())
    await sql`insert into app_org_member (org_id, user_id, role_id)
      values (${org}, ${who}, ${role})`;
}
/** The parts that are on, and no other. */
export const partsOn = (...parts: string[]) =>
  sql`update app_part set enabled = id = any(string_to_array(${parts.join()}, ','))`;
export const turnPart = (id: string, enabled: boolean) =>
  sql`update app_part set enabled = ${enabled} where id = ${id}`;

/** An identity card that passes its check, and is nobody's: of the 30, the same for the same text. */
export const card = (text: string): string => {
  let seed = 7;
  for (const letter of text) seed = (seed * 31 + letter.codePointAt(0)!) % 1_000_000;
  const start = `300${String(seed).padStart(6, "0")}`;
  const sum = [...start].reduce((total, digit, at) => {
    const one = Number(digit) * (at % 2 ? 1 : 2);
    return total + (one > 9 ? one - 9 : one);
  }, 0);
  return `${start}${(10 - (sum % 10)) % 10}`;
};
