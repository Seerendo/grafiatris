import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth/middleware";
import { clinicDoor } from "@/server/clinic/door";
import {
  askPair,
  differPair,
  findPairs,
  joinPair,
  partPair,
  readPairs,
} from "@/server/clinic/pairs";
import { id } from "@/server/clinic/shapes";

/** Patients that are there twice (server/clinic/pairs.ts). */

const findShape = z.object({ orgId: id });
export const pairsFind = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => findShape.parse(input))
  .handler(clinicDoor("clinic", findShape, findPairs));

const listShape = z.object({
  orgId: id,
  status: z.enum(["asked", "joined", "different", "parted"]),
});
export const pairList = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => listShape.parse(input))
  .handler(clinicDoor("clinic", listShape, readPairs));

const twoShape = z.object({ orgId: id, keepId: id, joinId: id });
export const pairAsk = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => twoShape.parse(input))
  .handler(clinicDoor("clinic", twoShape, askPair));
export const pairDiffer = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => twoShape.parse(input))
  .handler(clinicDoor("clinic", twoShape, differPair));

const oneShape = z.object({ orgId: id, id: z.uuid() });
export const pairJoin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => oneShape.parse(input))
  .handler(clinicDoor("clinic", oneShape, joinPair));
export const pairPart = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => oneShape.parse(input))
  .handler(clinicDoor("clinic", oneShape, partPair));
