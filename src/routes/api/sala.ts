import { createFileRoute } from "@tanstack/react-router";
import { getSql } from "@/lib/db";

/** What the screen of a waiting room asks for (server/clinic/emergency-screen.ts). */
export const Route = createFileRoute("/api/sala")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { answerScreen } = await import("@/server/clinic/emergency-screen");
        return answerScreen(await getSql(), request);
      },
    },
  },
});
