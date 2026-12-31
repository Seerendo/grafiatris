import { randomBytes } from "node:crypto";
import {
  chmodSync,
  existsSync,
  linkSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";

/**
 * The secrets of an installation: what signs the sessions, and what seals what is written of a
 * patient. One that is not given is made once, in GRAFIATRIS_SECRETS_DIR, apart from the database
 * and its copies: without the second one the records cannot be read by anybody.
 */
const NAMES = ["GRAFIATRIS_AUTH_SECRET", "GRAFIATRIS_ENCRYPTION_KEY"] as const;

export function secretsDir(): string {
  return process.env.GRAFIATRIS_SECRETS_DIR?.trim() || join(process.cwd(), ".data", "secrets");
}

/**
 * The stored secret. A file that is there but unusable is an error, never a reason to write
 * another one: what was sealed with it would be lost.
 */
function readStored(file: string): string {
  // Another instance may be writing it right now where hard links are not available.
  for (let tries = 0; ; tries += 1) {
    const stored = readFileSync(file, "utf8").trim();
    if (stored.length >= 32) return stored;
    if (tries === 20) throw new Error(`${file} está vacío o incompleto.`);
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  }
}

/** Several instances may start at once: the first to place the file wins and the rest read it. */
export function readOrCreate(
  dir: string,
  name: string,
  write: (random: string) => string = (random) => random,
): string {
  const file = join(dir, name);
  if (existsSync(file)) return readStored(file);
  mkdirSync(dir, { recursive: true });
  const content = `${write(randomBytes(48).toString("base64url"))}\n`;
  const draft = `${file}.${randomBytes(6).toString("hex")}`;
  writeFileSync(draft, content, { mode: 0o600, flag: "wx" });
  try {
    chmodSync(draft, 0o600);
  } catch {
    /* Platforms without POSIX permissions. */
  }
  try {
    linkSync(draft, file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      // No hard links on this file system: an exclusive create also lets only one win.
      try {
        writeFileSync(file, content, { mode: 0o600, flag: "wx" });
      } catch (second) {
        if ((second as NodeJS.ErrnoException).code !== "EEXIST") throw second;
      }
    }
  } finally {
    rmSync(draft, { force: true });
  }
  return readStored(file);
}

let done = false;
/** Once per process. It throws when one can be neither read nor kept: nothing starts without. */
export function ensureInstallSecrets(): void {
  if (done) return;
  for (const name of NAMES)
    if (!process.env[name]?.trim()) process.env[name] = readOrCreate(secretsDir(), name);
  done = true;
}
