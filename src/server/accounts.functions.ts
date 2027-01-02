import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { LONGEST_PASSWORD, SHORTEST_PASSWORD, type Me } from "@/domain/accounts";
import { ENTITIES, TYPES } from "@/domain/centres";
import { MODULES } from "@/domain/permissions";
import { storableText } from "@/domain/storable";
import { authMiddleware } from "@/lib/auth/middleware";
import * as accounts from "@/server/accounts";
import * as handover from "@/server/handover";
import * as centreRoles from "@/server/roles";

/** Accounts, centres, roles and parts (server/accounts.ts). */

const id = z.string().min(1).max(80);
const name = z.string().trim().min(1).max(120).transform(storableText);
const login = z.string().trim().toLowerCase().min(1).max(40);

/** Who is in, or nobody: it is not an error that somebody is not. */
export const whoAmI = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ me: Me | null }> => {
    const { getSessionUser } = await import("@/lib/auth/verify.server");
    const user = await getSessionUser();
    if (!user) return { me: null };
    const { getSql } = await import("@/lib/db");
    const { readPerson } = await import("@/server/session");
    const sql = await getSql();
    try {
      return { me: accounts.meOf(await readPerson(sql, user.id)) };
    } catch (error) {
      if (error instanceof Error && error.name === "UnauthorizedError") return { me: null };
      throw error;
    }
  },
);

const passwordShape = z.object({
  current: z.string().min(1).max(LONGEST_PASSWORD),
  next: z.string().min(SHORTEST_PASSWORD).max(LONGEST_PASSWORD),
});
export const changePassword = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => passwordShape.parse(input))
  .handler(async ({ context, data }): Promise<{ ok: true } | { ok: false; error: string }> => {
    const { getRequest } = await import("@tanstack/react-start/server");
    const { getAuth } = await import("@/lib/auth/server");
    const { getSql } = await import("@/lib/db");
    const { readPerson } = await import("@/server/session");
    const { logActivity } = await import("@/server/audit");
    const sql = await getSql();
    const person = await readPerson(sql, context.userId);
    if (data.current === data.next)
      return { ok: false, error: "La contraseña nueva tiene que ser otra." };
    try {
      const auth = await getAuth();
      await auth.api.changePassword({
        headers: getRequest().headers,
        body: {
          currentPassword: data.current,
          newPassword: data.next,
          revokeOtherSessions: true,
        },
      });
    } catch {
      return { ok: false, error: "La contraseña actual no es esa." };
    }
    await sql`update app_person set must_change = false where user_id = ${person.id}`;
    await logActivity(sql, {
      actorId: person.id,
      actorName: person.name,
      area: "Sesión",
      message: "Cambió su contraseña",
    });
    return { ok: true };
  });

const nothing = z.object({});
export const accountList = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => nothing.parse(input ?? {}))
  .handler(accounts.adminDoor(accounts.listAccounts));

const accountShape = z.object({ name, login });
export const accountCreate = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => accountShape.parse(input))
  .handler(accounts.adminDoor(accounts.createAccount));

const activeShape = z.object({ userId: id, active: z.boolean() });
export const accountActive = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => activeShape.parse(input))
  .handler(accounts.adminDoor(accounts.setActive));

const oneShape = z.object({ userId: id });
export const accountReset = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => oneShape.parse(input))
  .handler(accounts.adminDoor(accounts.resetPassword));

const adminShape = z.object({ userId: id, admin: z.boolean() });
export const accountAdmin = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => adminShape.parse(input))
  .handler(accounts.adminDoor(accounts.setAdmin));

export const centreList = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => nothing.parse(input ?? {}))
  .handler(accounts.adminDoor(accounts.listCentres));

const codes = {
  healthCode: z.string().trim().max(40).default(""),
  taxId: z.string().trim().max(40).default(""),
  entity: z.enum(["", ...ENTITIES.map(([id]) => id)]).default(""),
  type: z.enum(["", ...TYPES.map(([id]) => id)]).default(""),
  phone: z.string().trim().max(60).transform(storableText).default(""),
  street: z.string().trim().max(300).transform(storableText).default(""),
  place: z
    .string()
    .regex(/^(\d\d){0,3}$/)
    .default(""),
};
const centreShape = z.object({ name, ...codes });
export const centreCreate = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => centreShape.parse(input))
  .handler(accounts.adminDoor(accounts.createInstitution));

const placesShape = z.object({
  within: z
    .string()
    .regex(/^(\d\d){0,2}$/)
    .default(""),
});
export const centrePlaces = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => placesShape.parse(input))
  .handler(accounts.centreDoor(accounts.listPlaces));

const codesShape = z.object({ orgId: id, ...codes });
export const centreCodes = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => codesShape.parse(input))
  .handler(accounts.adminDoor(accounts.setCentreCodes));

const directorShape = z.object({ orgId: id, userId: id });
export const centreDirector = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => directorShape.parse(input))
  .handler(accounts.adminDoor(accounts.nameDirector));

const reason = z.string().trim().max(300).transform(storableText);
const askShape = z.object({ orgId: id, fromId: id.optional(), userId: id, reason });
export const handoverAsk = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => askShape.parse(input))
  .handler(accounts.adminDoor(handover.askHandover));

const thatShape = z.object({ id });
export const handoverWithdraw = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => thatShape.parse(input))
  .handler(accounts.adminDoor(handover.withdrawHandover));

export const handoverList = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => nothing.parse(input ?? {}))
  .handler(accounts.staffDoor(handover.listHandovers));

const answerShape = z.object({ id, approve: z.boolean(), note: reason.default("") });
export const handoverReview = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => answerShape.parse(input))
  .handler(accounts.staffDoor(handover.reviewHandover));

const giveShape = z.object({ orgId: id, userId: id, reason });
export const handoverGive = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => giveShape.parse(input))
  .handler(accounts.directorDoor(handover.handOver));

export const partList = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => nothing.parse(input ?? {}))
  .handler(accounts.adminDoor(accounts.listParts));

const partShape = z.object({ id, enabled: z.boolean() });
export const partSet = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => partShape.parse(input))
  .handler(accounts.adminDoor(accounts.setPart));

const activityShape = z.object({ before: z.number().int().positive().optional() });
export const activityList = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => activityShape.parse(input ?? {}))
  .handler(
    accounts.adminDoor(({ sql }, ask: z.infer<typeof activityShape>) =>
      accounts.readActivity(sql, null, ask.before),
    ),
  );

const orgShape = z.object({ orgId: id });
export const staffList = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => orgShape.parse(input))
  .handler(accounts.directorDoor(accounts.listStaff));

const findShape = z.object({ orgId: id, login });
export const staffFind = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => findShape.parse(input))
  .handler(accounts.directorDoor(accounts.findAccount));

const rolesShape = z.object({
  orgId: id,
  userId: id,
  roles: z.array(id).max(centreRoles.MOST_ROLES),
  /** Until when, of those that are not until they are taken away. */
  ends: z
    .record(
      id,
      z
        .number()
        .int()
        .positive()
        .max(Date.UTC(2100, 0, 1)),
    )
    .default({}),
  zone: z.string().min(1).max(60).default("UTC"),
});
export const staffRoles = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => rolesShape.parse(input))
  .handler(accounts.directorDoor(accounts.setRoles));

export const roleList = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => orgShape.parse(input))
  .handler(accounts.directorDoor(centreRoles.listRoles));

const roleShape = z.object({
  orgId: id,
  /** None for one that is being made. */
  id: id.optional(),
  /** The one that was in sight: what somebody else changed meanwhile is not lost. */
  version: z.number().int().min(0).default(0),
  name: z.string().trim().max(60).transform(storableText).default(""),
  about: z.string().trim().max(200).transform(storableText).default(""),
  keys: z
    .array(z.enum(MODULES.flatMap(({ abilities }) => abilities.map(({ key }) => key))))
    .max(40),
});
export const roleSave = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => roleShape.parse(input))
  .handler(accounts.directorDoor(centreRoles.saveRole));

const endShape = z.object({ orgId: id, id });
export const roleEnd = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => endShape.parse(input))
  .handler(accounts.directorDoor(centreRoles.endRole));

const branchShape = z.object({ orgId: id, name, ...codes });
export const centreBranch = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => branchShape.parse(input))
  .handler(accounts.directorDoor(accounts.openBranch));

const eventsShape = z.object({ orgId: id, before: z.number().int().positive().optional() });
export const centreActivity = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator((input: unknown) => eventsShape.parse(input))
  .handler(
    accounts.directorDoor(({ sql }, ask: z.infer<typeof eventsShape>) =>
      accounts.readActivity(sql, ask.orgId, ask.before),
    ),
  );
