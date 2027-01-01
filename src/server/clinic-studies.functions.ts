import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { FACT_IDS, TRAIT_IDS } from "@/domain/studies";
import { authMiddleware } from "@/lib/auth/middleware";
import { clinicDoor } from "@/server/clinic/door";
import { id, needed, text } from "@/server/clinic/shapes";
import { askStudy, readStudies, reviewStudy, takeStudy } from "@/server/clinic/studies";

/** Data for studies, without identity (server/clinic/studies.ts). */

const month = z.string().regex(/^(19|20)\d{2}-(0[1-9]|1[0-2])$/);
const askShape = z.object({
  id: z.uuid(),
  orgId: id,
  title: needed(120),
  purpose: needed(1_000),
  from: month,
  to: month,
  zone: z.string().min(1).max(60),
  traits: z.array(z.enum(TRAIT_IDS)).max(TRAIT_IDS.length),
  facts: z.array(z.enum(FACT_IDS)).min(1).max(FACT_IDS.length),
});
export const studyAsk = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => askShape.parse(input))
  .handler(clinicDoor("clinic", askShape, askStudy));

const listShape = z.object({ orgId: id, before: z.number().int().positive().optional() });
export const studyList = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => listShape.parse(input))
  .handler(clinicDoor("clinic", listShape, readStudies));

const reviewShape = z.object({
  id: z.uuid(),
  review: z.enum(["approved", "refused"]),
  note: text(500).default(""),
});
export const studyReview = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => reviewShape.parse(input))
  .handler(clinicDoor("clinic", reviewShape, reviewStudy));

const takeShape = z.object({ id: z.uuid() });
export const studyTake = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => takeShape.parse(input))
  .handler(clinicDoor("clinic", takeShape, takeStudy));
