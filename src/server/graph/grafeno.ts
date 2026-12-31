import { Grafeno } from "@grafenodb/client";

/**
 * Connection to Grafeno, the graph engine. GRAFENO_URL turns it on; GRAFENO_TOKEN is the token
 * both services share. Without it, or while it does not answer, everything else works the same.
 */
const HEALTH_MS = 10_000;
const TIMEOUT_MS = 5_000;
let client: Grafeno | null | undefined;
let health: { at: number; ok: boolean } | null = null;

/** So that several installations can share an engine. */
export const namespacePrefix = (): string =>
  process.env.GRAFENO_NAMESPACE_PREFIX?.trim() || "grafiatris-";

/** The shared client, or null when there is no engine. */
export function grafeno(): Grafeno | null {
  if (client !== undefined) return client;
  const url = process.env.GRAFENO_URL?.trim().replace(/\/+$/, "");
  const timed: typeof fetch = (input, init) =>
    fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(TIMEOUT_MS) });
  client = url
    ? new Grafeno({ url, token: process.env.GRAFENO_TOKEN?.trim() || undefined, fetch: timed })
    : null;
  return client;
}

/** Whether it answers and speaks a version this client speaks, asked at most every 10 s. */
export async function grafenoReachable(): Promise<boolean> {
  const engine = grafeno();
  if (!engine) return false;
  if (health && Date.now() - health.at < HEALTH_MS) return health.ok;
  const ok = await engine.connect().then(
    () => true,
    () => false,
  );
  health = { at: Date.now(), ok };
  return ok;
}

/** A call that failed: it is down until it is asked again. */
export const markGrafenoDown = (): void => {
  health = { at: Date.now(), ok: false };
};
