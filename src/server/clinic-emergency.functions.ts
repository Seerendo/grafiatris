import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  AIRWAYS,
  ARRIVALS,
  BREATHINGS,
  CIRCULATIONS,
  GLASGOW,
  LEAVINGS,
  LEVELS,
  MOST_MINUTES,
  PUPILS,
  STATES,
} from "@/domain/clinic-emergency";
import { authMiddleware } from "@/lib/auth/middleware";
import { clinicDoor } from "@/server/clinic/door";
import {
  arrive,
  changeArrival,
  identify,
  leaveEmergency,
  moveEmergency,
  readEmergencies,
  readEmergency,
  readScale,
  reopenEmergency,
  saveScale,
  saveTriage,
} from "@/server/clinic/emergency";
import { id, moment, needed, takeShape, text } from "@/server/clinic/shapes";

/** Emergencia (server/clinic/emergency.ts). */

const PART = "emergency";
const version = z.number().int().positive();

const listShape = z.object({
  orgId: id,
  left: z.boolean().optional(),
  page: z.number().int().min(0).max(10_000).optional(),
});
export const clinicEmergencies = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => listShape.parse(input))
  .handler(clinicDoor(PART, listShape, readEmergencies));

const oneShape = z.object({ id });
export const clinicEmergency = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => oneShape.parse(input))
  .handler(clinicDoor(PART, oneShape, readEmergency));

const arrival = {
  label: text(200),
  way: z.enum(ARRIVALS),
  broughtBy: text(200),
  phone: text(60),
  source: text(200).optional(),
  sentBy: text(200).optional(),
};
const arriveShape = z.object({
  id: z.uuid(),
  orgId: id,
  patientId: id.optional(),
  arrivedAt: moment.optional(),
  arrival: z.object({ ...arrival, reason: text(1_000) }),
});
export const arriveAtEmergency = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => arriveShape.parse(input))
  .handler(clinicDoor(PART, arriveShape, arrive));

const changeShape = z.object({ id, version, arrival: z.object(arrival) });
export const changeEmergencyArrival = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => changeShape.parse(input))
  .handler(clinicDoor(PART, changeShape, changeArrival));

const identifyShape = z.object({ id, version, patientId: id });
export const identifyEmergency = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => identifyShape.parse(input))
  .handler(clinicDoor(PART, identifyShape, identify));

const best = (most: number) => z.number().int().min(1).max(most);
const triageShape = z.object({
  id,
  version,
  triageId: z.uuid(),
  level: z.literal(LEVELS),
  data: z.object({
    reason: needed(1_000),
    airway: z.enum(AIRWAYS),
    breathing: z.enum(BREATHINGS),
    circulation: z.enum(CIRCULATIONS),
    take: takeShape,
    glasgow: z
      .object({
        eyes: best(GLASGOW.eyes),
        verbal: best(GLASGOW.verbal),
        motor: best(GLASGOW.motor),
      })
      .optional(),
    pupils: z
      .object({ left: z.enum(PUPILS).optional(), right: z.enum(PUPILS).optional() })
      .optional(),
    refill: z.number().min(0).max(20).optional(),
    why: needed(1_000),
  }),
});
export const saveEmergencyTriage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => triageShape.parse(input))
  .handler(clinicDoor(PART, triageShape, saveTriage));

const moveShape = z.object({
  id,
  version,
  to: z.enum(["care", "waiting", "observed", "unobserved"]),
});
export const moveClinicEmergency = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => moveShape.parse(input))
  .handler(clinicDoor(PART, moveShape, moveEmergency));

const leaveShape = z.object({
  id,
  version,
  leaving: z.object({
    to: z.enum(LEAVINGS),
    state: z.enum(STATES).optional(),
    place: text(300),
    service: text(200).optional(),
    note: text(2_000),
    days: z.number().int().min(1).max(365).nullable(),
  }),
});
export const leaveClinicEmergency = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => leaveShape.parse(input))
  .handler(clinicDoor(PART, leaveShape, leaveEmergency));

const reopenShape = z.object({ id, version });
export const reopenClinicEmergency = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => reopenShape.parse(input))
  .handler(clinicDoor(PART, reopenShape, reopenEmergency));

const ofShape = z.object({ orgId: id });
export const triageScale = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ofShape.parse(input))
  .handler(clinicDoor(PART, ofShape, readScale));

const scaleShape = z.object({
  orgId: id,
  scale: z.object({
    minutes: z.array(z.number().int().min(0).max(MOST_MINUTES)).length(LEVELS.length),
    triage: z.number().int().min(1).max(60),
    version: z.number().int().min(0),
  }),
});
export const saveTriageScale = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => scaleShape.parse(input))
  .handler(clinicDoor(PART, scaleShape, saveScale));
