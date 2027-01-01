import type { Sql } from "@/lib/db";
import { encryptionReady, isSealed, keyId, open, encrypt, setKeyMismatch } from "@/server/crypto";

const KEY_ID = "encryption_key_id";

/**
 * The key is that of this database, or nothing of a patient opens or is written: two keys in the
 * same data would lose some of it. With the one before in GRAFIATRIS_ENCRYPTION_KEY_PREVIOUS, what
 * was sealed with it is sealed again.
 */
export async function checkKey(sql: Sql): Promise<"ok" | "rotated" | "missing" | "mismatch"> {
  setKeyMismatch(false);
  if (!encryptionReady()) return "missing";
  const current = keyId(process.env.GRAFIATRIS_ENCRYPTION_KEY)!;
  await sql`insert into app_setting (key, value) values (${KEY_ID}, ${current})
    on conflict (key) do nothing`;
  const [row] = await sql<{ value: string }>`
    select value from app_setting where key = ${KEY_ID}`;
  if (row!.value === current) return "ok";
  if (row!.value !== keyId(process.env.GRAFIATRIS_ENCRYPTION_KEY_PREVIOUS)) {
    setKeyMismatch(true);
    console.error("[grafiatris] The encryption key is not the one of this database.");
    return "mismatch";
  }
  await sql.transaction(async (tx) => {
    const again = (sealed: string) => (isSealed(sealed) ? encrypt(open(sealed).value) : sealed);
    for (const one of await tx<{ id: string; secret: string }>`
      select id, secret from clinic_secret for update`)
      await tx`update clinic_secret set secret = ${again(one.secret)} where id = ${one.id}`;
    for (const one of await tx<{ id: string; key: string }>`
      select id, key from clinic_patient for update`)
      await tx`update clinic_patient set key = ${again(one.key)} where id = ${one.id}`;
    for (const one of await tx<{ id: string; key: string }>`
      select id, key from clinic_emergency for update`)
      await tx`update clinic_emergency set key = ${again(one.key)} where id = ${one.id}`;
    for (const one of await tx<{ id: string; file: string }>`
      select id, file from clinic_study where file <> '' for update`)
      await tx`update clinic_study set file = ${again(one.file)} where id = ${one.id}`;
    for (const one of await tx<{ id: string; file: string }>`
      select id, file from clinic_foreign where status = 'waiting' for update`)
      await tx`update clinic_foreign set file = ${again(one.file)} where id = ${one.id}`;
    await tx`update app_setting set value = ${current} where key = ${KEY_ID}`;
  });
  return "rotated";
}
