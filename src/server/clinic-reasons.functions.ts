import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { REASON_KINDS, REASON_REVIEWS } from "@/domain/clinic";
import { authMiddleware } from "@/lib/auth/middleware";
import { clinicDoor } from "@/server/clinic/door";
import { readReasons, reviewReason, saveReason } from "@/server/clinic/reasons";
import { id, text } from "@/server/clinic/shapes";

/** Why somebody is with a patient (server/clinic/reasons.ts). */

const saveShape = z.object({
  id: z.uuid(),
  orgId: id,
  patientId: id,
  kind: z.enum(REASON_KINDS),
  note: text(500),
});
export const saveAccessReason = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => saveShape.parse(input))
  .handler(clinicDoor("care", saveShape, saveReason));

const listShape = z.object({
  orgId: id,
  reviewed: z.boolean().default(false),
  before: z.number().int().positive().optional(),
});
export const accessReasons = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => listShape.parse(input))
  .handler(clinicDoor("clinic", listShape, readReasons));

const reviewShape = z.object({ id: z.uuid(), review: z.enum(REASON_REVIEWS) });
export const reviewAccessReason = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => reviewShape.parse(input))
  .handler(clinicDoor("clinic", reviewShape, reviewReason));
