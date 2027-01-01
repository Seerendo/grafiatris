import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";

/** The way in of other systems (server/clinic/gate.ts). */
async function handle(request: Request): Promise<Response> {
  const { answerSystem } = await import("@/server/clinic/gate");
  return answerSystem(await getSql(), request);
}

export const Route = createFileRoute("/api/fhir/$")({
  server: {
    handlers: {
      GET: async ({ request }) => handle(request),
      POST: async ({ request }) => handle(request),
    },
  },
});
