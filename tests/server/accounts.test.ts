import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import {
  centres,
  closeDatabase,
  join,
  loadFunctions,
  person,
  signIn,
  sql,
} from "./server-functions.ts";

/**
 * Who may do what with accounts, centres and roles (docs/ACCESS.md). Boss runs the installation,
 * Rosa directs `norte`, Dora is a physician there, Eva directs `sur`. Nobody is real.
 */
process.env.GRAFIATRIS_ENCRYPTION_KEY = "a-key-only-for-these-tests-0123456789";

type Functions = Record<string, (call?: any) => Promise<any>>;
let all: Functions;
const good = async (as: string, name: string, data: object = {}) => {
  const answer = await all[name]!({ as, data });
  assert.equal(answer.ok, true, answer.error);
  return answer;
};
const bad = async (as: string, name: string, data: object, said: RegExp) => {
  const answer = await all[name]!({ as, data });
  assert.equal(answer.ok, false, name);
  assert.match(answer.error, said);
};
const admin = { orgId: "norte" };

before(async () => {
  all = {
    ...((await loadFunctions("accounts.functions.ts")) as Functions),
    ...((await loadFunctions("clinic.functions.ts")) as Functions),
    ...((await loadFunctions("clinic-catalog.functions.ts")) as Functions),
    ...((await loadFunctions("clinic-admission.functions.ts")) as Functions),
    ...((await loadFunctions("clinic-appointments.functions.ts")) as Functions),
    ...((await loadFunctions("clinic-nursing.functions.ts")) as Functions),
    ...((await loadFunctions("clinic-care.functions.ts")) as Functions),
  };
  await centres({
    norte: { rosa: "director", dora: "medicine" },
    sur: { eva: "director" },
  });
  for (const one of ["boss", "libre"]) await person(one);
  await sql`insert into app_admin (user_id) values ('boss')`;
});
after(closeDatabase);

test("whoever runs the installation opens nothing of a patient", async () => {
  const closed: [string, object][] = [
    ["clinicReach", {}],
    ["clinicPatients", admin],
    ["clinicPatient", { id: "x" }],
    ["clinicAccesses", { id: "x" }],
    ["clinicCatalog", admin],
    ["clinicAppointments", admin],
    ["nursingWaiting", admin],
    ["careWaiting", admin],
    ["clinicalRecord", { id: "x" }],
  ];
  for (const [name, data] of closed) await bad("boss", name, data, /ningún centro/);
});

test("nor can they be given a role in a centre, nor somebody with one run the installation", async () => {
  await assert.rejects(join("norte", "boss", "medicine"), /apart/);
  await assert.rejects(sql`insert into app_admin (user_id) values ('dora')`, /apart/);
  await bad("boss", "accountAdmin", { userId: "dora", admin: true }, /no puede tener un rol/);
  await bad("rosa", "staffRoles", { ...admin, userId: "boss", roles: ["nursing"] }, /no puede/);
  await bad("rosa", "staffFind", { ...admin, login: "boss" }, /ninguna cuenta/);
});

test("nobody gives a role to themselves, not even in the database", async () => {
  await bad("rosa", "staffRoles", { ...admin, userId: "rosa", roles: ["medicine"] }, /sí mismo/);
  await assert.rejects(sql`
    insert into app_org_member (org_id, user_id, role_id, granted_by)
    values ('norte', 'rosa', 'medicine', 'rosa')`);
});

test("the direction gives roles in its centre, and in no other", async () => {
  const { account } = await good("rosa", "staffFind", { ...admin, login: " LIBRE " });
  await good("rosa", "staffRoles", { ...admin, userId: account.id, roles: ["nursing"] });
  assert.equal((await good("libre", "clinicReach")).centres[0].id, "norte");
  await bad("eva", "staffRoles", { ...admin, userId: "libre", roles: [] }, /rol/);
  await bad("eva", "staffList", admin, /rol/);
  await bad("dora", "staffRoles", { ...admin, userId: "libre", roles: [] }, /rol/);
  await bad("boss", "staffRoles", { ...admin, userId: "libre", roles: [] }, /rol/);
  await bad("rosa", "accountList", {}, /rol/);
  await good("rosa", "staffRoles", { ...admin, userId: "libre", roles: [] });
  await bad("libre", "clinicReach", {}, /ningún centro/);
});

test("a role in a centre is of that centre", async () => {
  await join("sur", "dora", "registration");
  await bad("dora", "careWaiting", { orgId: "sur" }, /acceso/);
  await good("dora", "careWaiting", { orgId: "norte" });
  await bad("dora", "clinicAppointments", { orgId: "norte" }, /acceso/);
  await good("dora", "clinicAppointments", { orgId: "sur" });
});

test("the direction does not see patients", async () => {
  await bad("rosa", "clinicPatients", { orgId: "norte" }, /acceso/);
  await bad("rosa", "careWaiting", { orgId: "norte" }, /rol/);
  await good("rosa", "clinicCatalog", { orgId: "norte", kinds: ["service"] });
});

test("only a centre that nobody directs is given a direction from outside", async () => {
  await bad("boss", "centreDirector", { ...admin, userId: "libre" }, /ya tiene dirección/);
  const { id } = await good("boss", "centreCreate", { name: "Nuevo" });
  await good("boss", "centreDirector", { orgId: id, userId: "libre" });
  await bad("boss", "centreDirector", { orgId: id, userId: "eva" }, /ya tiene dirección/);
  await bad("boss", "centreCreate", { name: "nuevo" }, /ese nombre/);
  await bad("boss", "centreBranch", { ...admin, name: "Anexo" }, /rol/);
  const branch = (await good("rosa", "centreBranch", { ...admin, name: "Anexo" })).id;
  const mine = (await good("rosa", "clinicReach")).centres;
  assert.equal(mine.find((one: any) => one.id === branch).institution, "norte");
});

test("a password that somebody else sets leaves the roles waiting to be confirmed", async () => {
  await good("dora", "careWaiting", { orgId: "norte" });
  const { password } = await good("boss", "accountReset", { userId: "dora" });
  assert.match(password, /^(\w{5}-){3}\w{5}$/);
  await assert.rejects(all.careWaiting!({ as: "dora", data: admin }), /Unauthorized/);
  // They come in with it and choose another: what they had still waits.
  await signIn("dora");
  await assert.rejects(all.careWaiting!({ as: "dora", data: admin }), /Unauthorized/);
  await sql`update app_person set must_change = false where user_id = 'dora'`;
  await bad("dora", "careWaiting", admin, /ningún centro/);
  const { staff } = await good("rosa", "staffList", admin);
  assert.equal(staff.find((one: any) => one.id === "dora").held, true);
  await good("rosa", "staffRoles", { ...admin, userId: "dora", roles: ["medicine"] });
  await good("dora", "careWaiting", admin);
  await bad("boss", "accountReset", { userId: "boss" }, /propia cuenta/);
});

test("an account that is turned off is out at once, and its login is one", async () => {
  const made = await good("boss", "accountCreate", { name: "Nadie Inventado", login: "Nadie.I" });
  assert.ok(made.password);
  await bad("boss", "accountCreate", { name: "Otro", login: "nadie.i" }, /ya existe/);
  await bad("boss", "accountCreate", { name: "Otro", login: "con espacio" }, /letras/);
  await good("boss", "accountActive", { userId: "dora", active: false });
  await assert.rejects(all.careWaiting!({ as: "dora", data: admin }), /Unauthorized/);
  await bad("boss", "accountActive", { userId: "boss", active: false }, /propia cuenta/);
});

test("all of it is written down, seen by each one's part, and stays", async () => {
  const { events } = await good("rosa", "centreActivity", admin);
  assert.ok(events.some((one: any) => /Restableció la contraseña de dora/.test(one.message)));
  await bad("eva", "centreActivity", admin, /rol/);
  assert.ok((await good("boss", "activityList")).events.length > events.length);
  await assert.rejects(sql`delete from audit_event`, /only added to/);
  const [row] = await sql<{
    all: string;
  }>`select string_agg(e::text, ' ') as all from audit_event e`;
  assert.equal(
    row!.all.includes((await good("boss", "accountCreate", { name: "Z", login: "zzz" })).password),
    false,
  );
});
