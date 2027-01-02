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
  LONGEST_STAY,
  MOST_AREA,
  MOST_AREAS,
  MOST_MINUTES,
  PUPILS,
  STATES,
} from "@/domain/clinic-emergency";
import { MOST_CONDITIONS, MOST_NOTE, MOST_TEXT } from "@/domain/clinic-triage-list";
import { MOST_SPAN_MS } from "@/domain/clinic-emergency-figures";
import { authMiddleware } from "@/lib/auth/middleware";
import { clinicDoor } from "@/server/clinic/door";
import {
  arrive,
  changeArrival,
  identify,
  leaveEmergency,
  moveEmergency,
  placeEmergency,
  readEmergencies,
  readEmergency,
  readScale,
  reopenEmergency,
  saveScale,
  saveTriage,
} from "@/server/clinic/emergency";
import { nextReview, readQuality, saveReview } from "@/server/clinic/emergency-quality";
import { closeScreen, makeScreen, readScreen } from "@/server/clinic/emergency-screen";
import { endTriageList, readTriageList, saveTriageList } from "@/server/clinic/triage-list";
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
  condition: z.object({ list: id, index: z.number().int().min(0).max(MOST_CONDITIONS) }).optional(),
  area: text(MOST_AREA).optional(),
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
    why: text(1_000),
  }),
});
export const saveEmergencyTriage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => triageShape.parse(input))
  .handler(clinicDoor(PART, triageShape, saveTriage));

const placeShape = z.object({ id, version, area: text(MOST_AREA) });
export const placeClinicEmergency = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => placeShape.parse(input))
  .handler(clinicDoor(PART, placeShape, placeEmergency));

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
    boxes: z.number().int().min(30).max(LONGEST_STAY),
    observation: z.number().int().min(30).max(LONGEST_STAY),
    areas: z.array(needed(MOST_AREA)).max(MOST_AREAS),
    version: z.number().int().min(0),
  }),
});
export const saveTriageScale = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => scaleShape.parse(input))
  .handler(clinicDoor(PART, scaleShape, saveScale));

export const triageConditions = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ofShape.parse(input))
  .handler(clinicDoor(PART, ofShape, readTriageList));

const listSaveShape = z.object({
  orgId: id,
  /** Without it, that of the Ministerio. */
  own: z
    .object({
      source: needed(300),
      permission: needed(500),
      conditions: z
        .array(
          z.object({
            level: z.literal(LEVELS),
            group: text(MOST_TEXT),
            text: needed(MOST_TEXT),
            note: text(MOST_NOTE).optional(),
          }),
        )
        .min(1)
        .max(MOST_CONDITIONS),
    })
    .optional(),
});
export const saveTriageConditions = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => listSaveShape.parse(input))
  .handler(clinicDoor(PART, listSaveShape, saveTriageList));

const listEndShape = z.object({ orgId: id, id });
export const endTriageConditions = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => listEndShape.parse(input))
  .handler(clinicDoor(PART, listEndShape, endTriageList));

export const emergencyScreen = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ofShape.parse(input))
  .handler(clinicDoor(PART, ofShape, readScreen));
export const makeEmergencyScreen = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ofShape.parse(input))
  .handler(clinicDoor(PART, ofShape, makeScreen));
export const closeEmergencyScreen = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => ofShape.parse(input))
  .handler(clinicDoor(PART, ofShape, closeScreen));

const spanShape = z
  .object({ orgId: id, from: moment, to: moment })
  .refine(({ from, to }) => from < to && to - from <= MOST_SPAN_MS);
export const emergencyQuality = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => spanShape.parse(input))
  .handler(clinicDoor(PART, spanShape, readQuality));
export const nextTriageReview = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => spanShape.parse(input))
  .handler(clinicDoor(PART, spanShape, nextReview));

const reviewShape = z.object({
  triageId: id,
  level: z.literal(LEVELS),
  complete: z.boolean(),
  note: text(1_000),
});
export const saveTriageReview = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => reviewShape.parse(input))
  .handler(clinicDoor(PART, reviewShape, saveReview));
