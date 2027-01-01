import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  AIMS,
  CERTAINTIES,
  COURSES,
  EVERY,
  FINDINGS,
  ORGANS,
  PRIORITIES,
  RANKS,
  REFERRALS,
  REGIONS,
  ROUTES,
  SEVERITIES,
  STUDIES,
  TESTS,
  TURNS,
} from "@/domain/clinic-care";
import {
  AREAS,
  CAUSES,
  COMINGS,
  EVENT_KINDS,
  INJURIES,
  PREGNANCY_ANSWERS,
  PREGNANCY_NUMBERS,
  PREGNANCY_TEXTS,
  SIDES,
  type PregnancyAnswer,
  type PregnancyNumber,
  type PregnancyText,
} from "@/domain/clinic-urgent";
import { authMiddleware } from "@/lib/auth/middleware";
import { findCare, readCare, readCareWaiting, readRecord, saveCare } from "@/server/clinic/care";
import { clinicDoor } from "@/server/clinic/door";
import { exportRecord } from "@/server/clinic/export";
import { readForm002 } from "@/server/clinic/form-002";
import { readForm008 } from "@/server/clinic/form-008";
import {
  atc,
  backgroundShape,
  id,
  moment,
  needed,
  once,
  since,
  takeShape,
  text,
  whereShape,
} from "@/server/clinic/shapes";

/** Atención médica (server/clinic/care.ts). */

const PART = "care";

const waitingShape = z.object({ orgId: id });
export const careWaiting = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => waitingShape.parse(input))
  .handler(clinicDoor(PART, waitingShape, readCareWaiting));

const listShape = z.object({
  orgId: id,
  query: z.string().max(200).default(""),
  status: z.enum(["draft", "done"]),
  page: z.number().int().min(0).max(10_000).optional(),
});
export const careRecords = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => listShape.parse(input))
  .handler(clinicDoor(PART, listShape, findCare));

const oneShape = z.object({ id });
/** Of a patient. */
export const clinicalRecord = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => oneShape.parse(input))
  .handler(clinicDoor(PART, oneShape, (context, ask) => readRecord(context, ask.id)));

/** It writes who took it away, so it is not a GET. */
export const exportClinicalRecord = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => oneShape.parse(input))
  .handler(clinicDoor(PART, oneShape, (context, ask) => exportRecord(context, ask.id)));

export const careRecord = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => oneShape.parse(input))
  .handler(clinicDoor(PART, oneShape, (context, ask) => readCare(context, ask.id)));

/** It writes who printed it, so it is not a GET. */
export const careForm002 = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => oneShape.parse(input))
  .handler(clinicDoor(PART, oneShape, (context, ask) => readForm002(context, ask.id)));

/** The same, of an attention of emergency. */
export const careForm008 = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => oneShape.parse(input))
  .handler(clinicDoor(PART, oneShape, (context, ask) => readForm008(context, ask.id)));

const chosen = z.object({ id }).nullable();
const idsOf = <Id extends string>(list: readonly (readonly [Id, ...unknown[]])[]) =>
  z.enum(list.map(([one]) => one) as [Id, ...Id[]]);
const urgentShape = z.object({
  coming: z.enum(COMINGS).optional(),
  cause: z.enum(CAUSES).optional(),
  event: z
    .object({
      day: z.string().max(10).optional(),
      time: z.string().max(5).optional(),
      place: text(200),
      address: text(300),
      kinds: z
        .array(z.enum(EVENT_KINDS))
        .max(EVENT_KINDS.length)
        .transform((all) => EVENT_KINDS.filter((one) => all.includes(one))),
      custody: z.boolean().optional(),
      notified: z.boolean().optional(),
      breath: z.boolean(),
      alcohol: text(60),
      note: text(2_000),
    })
    .optional(),
  noSigns: z.boolean(),
  noHistory: z.boolean(),
  trauma: text(3_000),
  injuries: once(
    {
      id: z.uuid(),
      kind: z.enum(INJURIES),
      area: z.enum(AREAS),
      side: z.enum(SIDES),
      note: text(300),
    },
    "id",
  ),
  pregnancy: z
    .object({
      numbers: z.partialRecord(idsOf<PregnancyNumber>(PREGNANCY_NUMBERS), z.number()),
      answers: z.partialRecord(idsOf<PregnancyAnswer>(PREGNANCY_ANSWERS), z.boolean()),
      texts: z.partialRecord(idsOf<PregnancyText>(PREGNANCY_TEXTS), text(60)),
      last: z.string().max(10).optional(),
      note: text(2_000),
    })
    .nullable()
    .optional(),
});
const saveShape = z.object({
  id: z.uuid(),
  version: z.number().int().positive().optional(),
  orgId: id,
  patientId: id,
  appointmentId: id.optional(),
  emergencyId: id.optional(),
  done: z.boolean(),
  start: moment,
  end: moment.optional(),
  day: z.iso.date(),
  background: backgroundShape,
  data: z.object({
    reason: z.object({
      kind: chosen,
      turn: z.enum(TURNS),
      text: text(2_000),
      illness: text(5_000),
      companion: text(200),
      relation: chosen,
    }),
    takes: z.array(takeShape).max(20),
    organs: once({ organ: z.enum(ORGANS), note: needed(1_000) }, "organ"),
    exam: once({ region: z.enum(REGIONS), finding: z.enum(FINDINGS), note: text(1_000) }, "region"),
    results: once(
      {
        id: z.uuid(),
        study: z.enum(STUDIES),
        name: needed(300),
        day: z.iso.date(),
        text: needed(2_000),
      },
      "id",
    ),
    diagnoses: z
      .array(
        z.object({
          code: z.string().max(12),
          name: needed(500),
          rank: z.enum(RANKS),
          certainty: z.enum(CERTAINTIES),
          turn: z.enum(TURNS),
          aim: z.enum(AIMS),
          course: z.enum(COURSES),
          severity: z.enum(SEVERITIES).optional(),
          since: since.optional(),
          note: text(500),
        }),
      )
      .max(10),
    prescription: once(
      {
        id: z.uuid(),
        medicine: needed(300),
        atc: atc.optional(),
        dose: z.number().positive().max(100_000),
        unit: needed(40),
        route: z.enum(ROUTES),
        every: z.enum(EVERY),
        days: z.number().int().positive().max(999).nullable(),
        quantity: z.number().positive().max(9_999),
        note: text(500),
      },
      "id",
    ),
    orders: once(
      {
        id: z.uuid(),
        study: z.enum(STUDIES),
        test: z.enum(TESTS).optional(),
        name: needed(300),
        priority: z.enum(PRIORITIES),
        note: text(500),
      },
      "id",
    ),
    referrals: once(
      { id: z.uuid(), kind: z.enum(REFERRALS), to: needed(300), reason: needed(2_000) },
      "id",
    ),
    advice: z.array(id).max(20),
    instructions: text(3_000),
    alarm: text(2_000),
    back: z.number().int().positive().max(999).nullable(),
    evolution: text(5_000),
    where: whereShape,
    urgent: urgentShape.optional(),
  }),
});
export const saveCareRecord = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => saveShape.parse(input))
  .handler(clinicDoor(PART, saveShape, saveCare));
