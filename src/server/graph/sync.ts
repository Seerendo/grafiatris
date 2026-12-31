import { clinicGraphPass, clinicNamespace, lostClinicGraph } from "./clinic-sync.ts";
import { grafeno, grafenoReachable, markGrafenoDown } from "./grafeno.ts";

/**
 * Copies who is whose to Grafeno, if there is one: a moment after it changes, and every so often.
 * One process at a time. Without an engine nothing runs, and nothing else needs it.
 */
const EVERY_MS = 30_000;
const SOON_MS = 1_000;
let started = false;
let running = false;
let soon: ReturnType<typeof setTimeout> | null = null;

async function pass(): Promise<void> {
  if (running) return;
  running = true;
  try {
    if (!(await grafenoReachable())) return;
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql.transaction(async (tx) => {
      const [{ mine }] = (await tx`
        select pg_try_advisory_xact_lock(hashtext('grafiatris:graph')) as mine`) as [
        { mine: boolean },
      ];
      if (!mine) return;
      const held = await grafeno()!.namespaces();
      if (!held.some((one) => one.name === clinicNamespace())) await lostClinicGraph(tx);
      await clinicGraphPass(tx);
    });
  } catch (error) {
    markGrafenoDown();
    console.error("[graph]", error instanceof Error ? error.message : "error");
  } finally {
    running = false;
  }
}

export function startGraph(): void {
  if (started || !grafeno()) return;
  started = true;
  setInterval(() => void pass(), EVERY_MS).unref();
  void pass();
}

/** Something of a family changed. */
export function nudgeGraph(): void {
  if (!started || soon) return;
  soon = setTimeout(() => {
    soon = null;
    void pass();
  }, SOON_MS);
  soon.unref();
}
