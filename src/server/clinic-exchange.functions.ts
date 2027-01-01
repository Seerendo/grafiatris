import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth/middleware";
import { MOST_BYTES } from "@/domain/systems";
import { clinicDoor } from "@/server/clinic/door";
import {
  addForeign,
  linkForeign,
  readForeigns,
  readReceived,
  refuseForeign,
  removeForeign,
} from "@/server/clinic/foreign";
import { id, needed } from "@/server/clinic/shapes";
import { approveSystem, endSystem, makeSystem, readSystems } from "@/server/clinic/systems";

/** Other systems: who comes in, and what they sent (server/clinic/systems.ts, foreign.ts). */

const centreShape = z.object({ orgId: id });
export const systemList = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => centreShape.parse(input))
  .handler(clinicDoor("exchange", centreShape, readSystems));

const makeShape = z.object({
  orgId: id,
  name: needed(80),
  asks: z.boolean(),
  sends: z.boolean(),
});
export const systemMake = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => makeShape.parse(input))
  .handler(clinicDoor("exchange", makeShape, makeSystem));

const oneShape = z.object({ id: z.uuid() });
export const systemApprove = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => oneShape.parse(input))
  .handler(clinicDoor("exchange", oneShape, approveSystem));
export const systemEnd = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => oneShape.parse(input))
  .handler(clinicDoor("exchange", oneShape, endSystem));

const receivedShape = z.object({ orgId: id, before: z.number().int().positive().optional() });
export const receivedList = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => receivedShape.parse(input))
  .handler(clinicDoor("exchange", receivedShape, readReceived));

const linkShape = z.object({
  orgId: id,
  id: z.uuid(),
  patientId: id,
  sure: z.boolean().default(false),
});
export const receivedLink = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => linkShape.parse(input))
  .handler(clinicDoor("exchange", linkShape, linkForeign));

const refuseShape = z.object({ orgId: id, id: z.uuid(), note: needed(300) });
export const receivedRefuse = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => refuseShape.parse(input))
  .handler(clinicDoor("exchange", refuseShape, refuseForeign));

const addShape = z.object({
  patientId: id,
  source: needed(120),
  file: z.string().min(1).max(MOST_BYTES),
  sure: z.boolean().default(false),
});
export const foreignAdd = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => addShape.parse(input))
  .handler(clinicDoor("care", addShape, addForeign));

const patientShape = z.object({ patientId: id });
export const foreignList = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => patientShape.parse(input))
  .handler(
    clinicDoor("care", patientShape, (context, { patientId }) => readForeigns(context, patientId)),
  );

const removeShape = z.object({ patientId: id, id: z.uuid(), note: needed(300) });
export const foreignRemove = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => removeShape.parse(input))
  .handler(clinicDoor("care", removeShape, removeForeign));
