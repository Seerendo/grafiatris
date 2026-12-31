import { join } from "node:path";
import type { Sql } from "@/lib/db";
import { makeAccount } from "@/server/accounts";
import { logActivity } from "@/server/audit";
import { readOrCreate, secretsDir } from "@/server/install-secrets";

const FILE = "first-admin-password";

/**
 * An installation with nobody to run it: `admin`, whose password for once is that of
 * GRAFIATRIS_ADMIN_PASSWORD or one left in a file of the secrets. It is never in the log.
 */
export async function ensureFirstAdmin(sql: Sql): Promise<void> {
  await sql.transaction(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext('grafiatris:first-admin'))`;
    const [there] = await tx`select 1 from app_admin limit 1`;
    if (there) return;
    const dir = secretsDir();
    const given = process.env.GRAFIATRIS_ADMIN_PASSWORD?.trim();
    const password = given || readOrCreate(dir, FILE);
    const id = await makeAccount(tx, { name: "Administración", login: "admin", password });
    await tx`insert into app_admin (user_id) values (${id})`;
    await logActivity(tx, { actorName: "", area: "Cuentas", message: "Creó la cuenta admin" });
    if (!given)
      console.warn(`[grafiatris] First start: user «admin», password in ${join(dir, FILE)}`);
  });
}
