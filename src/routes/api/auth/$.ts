import { createFileRoute } from "@tanstack/react-router";
import { getAuth } from "@/lib/auth/server";

/**
 * To come in, to go out and to know who is in: the rest of Better Auth is not reachable. An
 * account is made, changes its name or its password only through the functions of the server.
 */
const OPEN = new Set(["/sign-in/email", "/sign-out", "/get-session"]);

async function handle(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname.replace(/^\/api\/auth/, "");
  if (!OPEN.has(path)) return new Response(null, { status: 404 });
  return (await getAuth()).handler(request);
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: async ({ request }) => handle(request),
      POST: async ({ request }) => handle(request),
    },
  },
});
