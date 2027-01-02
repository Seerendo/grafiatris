import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { PERIOD_IDS } from "@/domain/clinic-overview";
import { authMiddleware } from "@/lib/auth/middleware";
import { clinicDoor } from "@/server/clinic/door";
import { readOverview } from "@/server/clinic/overview";
import { id } from "@/server/clinic/shapes";

/** Panel general (server/clinic/overview.ts). */
const shape = z.object({
  orgId: id,
  period: z.enum(PERIOD_IDS),
  zone: z.string().min(1).max(60),
});
export const centreOverview = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => shape.parse(input))
  .handler(clinicDoor("clinic", shape, readOverview));
