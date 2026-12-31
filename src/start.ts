import { createMiddleware, createStart } from "@tanstack/react-start";
import { securityHeaders } from "@/lib/security-headers";

let ready: Promise<boolean> | null = null;

/** Once: the secrets, the database, its key, who runs it, and the copy to the graph. */
async function open(): Promise<boolean> {
  const { ensureInstallSecrets } = await import("@/server/install-secrets");
  ensureInstallSecrets();
  const { getSql } = await import("@/lib/db");
  let sql;
  try {
    sql = await getSql();
  } catch (error) {
    // The data are of a newer version: that does not change by waiting.
    if (error instanceof Error && error.name === "NewerData") return false;
    throw error;
  }
  await (await import("@/server/key-check")).checkKey(sql);
  await (await import("@/server/first-admin")).ensureFirstAdmin(sql);
  (await import("@/server/graph/sync")).startGraph();
  if (process.env.NODE_ENV === "production") (await import("@/server/shutdown")).exitWhenStopped();
  return true;
}

const STOPPED =
  "Grafiatris está detenida por su seguridad. Quien la administra encontrará el motivo en el registro del servidor.\n\n" +
  "Grafiatris is stopped for its safety. Whoever runs it will find the reason in the log of the server.\n";

const everyRequest = createMiddleware().server(async ({ next }) => {
  ready ??= open().catch((error: unknown) => {
    ready = null;
    throw error;
  });
  if (!(await ready))
    return new Response(STOPPED, {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  const result = await next();
  const { headers } = result.response;
  for (const [name, value] of Object.entries(
    securityHeaders(process.env.NODE_ENV !== "production"),
  ))
    if (!headers.has(name)) headers.set(name, value);
  // What is said of a patient stays in no cache, and neither does the page.
  if (!headers.has("cache-control")) headers.set("cache-control", "no-store");
  return result;
});

export const startInstance = createStart(() => ({ requestMiddleware: [everyRequest] }));
