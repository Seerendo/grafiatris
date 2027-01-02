import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { PATIENT_ORDERS } from "@/domain/clinic";
import { PERMISSION } from "@/domain/permissions";
import { authMiddleware } from "@/lib/auth/middleware";
import { centresOf, clinicDoor, KEY_OF as KEYS_OF } from "@/server/clinic/door";
import { findPatients, readAccesses, readPatient } from "@/server/clinic/patients";

/** The patients (server/clinic). */

const id = z.string().min(1).max(80);

const nothing = z.object({});
export const clinicReach = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => nothing.parse(input ?? {}))
  .handler(
    clinicDoor("clinic", nothing, async (context) => {
      const { sql, actor } = context;
      const off = (await sql<{ id: string }>`select id from app_part where not enabled`).flatMap(
        ({ id }) =>
          [
            KEYS_OF[id as keyof typeof KEYS_OF] ?? [],
            // Nobody is given a record without Admisión.
            id === "admission" ? PERMISSION.clinicEnrol : [],
            id === "emergency" ? [PERMISSION.clinicTriage, PERMISSION.clinicTriageReview] : [],
            id === "exchange" ? PERMISSION.clinicConnect : [],
          ].flat(),
      );
      const centres = await centresOf(context, "clinic", [PERMISSION.clinicUse]);
      return {
        centres: centres.map((one) => ({
          ...one,
          keys: (actor.keys.get(one.id) ?? []).filter((key) => !off.includes(key)),
        })),
      };
    }),
  );

// What is looked for is of a patient: in the body, and not in an address that is written down.
const findShape = z.object({
  orgId: id,
  query: z.string().max(120).default(""),
  order: z.enum(PATIENT_ORDERS).default("-updated"),
  page: z.number().int().min(0).max(10_000).default(0),
  people: z.boolean().default(false),
});
export const clinicPatients = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => findShape.parse(input))
  .handler(clinicDoor("clinic", findShape, findPatients));

const oneShape = z.object({ id });
export const clinicPatient = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => oneShape.parse(input))
  .handler(clinicDoor("clinic", oneShape, (context, ask) => readPatient(context, ask.id)));

const accessesShape = z.object({
  id,
  /** Those of a list or a search, and not the rest. */
  listed: z.boolean().default(false),
  before: z.number().int().positive().optional(),
});
export const clinicAccesses = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => accessesShape.parse(input))
  .handler(clinicDoor("clinic", accessesShape, readAccesses));
