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

test("the direction is handed over by whoever has it, at once and with why", async () => {
  await centres({ este: { ines: ["director", "nursing"], luis: "nursing" } });
  const east = { orgId: "este" };
  const give = (userId: string, reason = "Se jubila") => ({ ...east, userId, reason });
  await bad("luis", "handoverGive", give("luis"), /rol/);
  await bad("boss", "handoverGive", give("luis"), /rol/);
  await bad("ines", "handoverGive", give("ines"), /otra persona/);
  await bad("ines", "handoverGive", give("luis", "  "), /motivo/);
  await bad("ines", "handoverGive", give("boss"), /administra/);
  await good("ines", "handoverGive", give("luis"));
  await bad("ines", "staffList", east, /rol/);
  // What else they did, they still do.
  await good("ines", "nursingWaiting", east);
  const { staff } = await good("luis", "staffList", east);
  assert.deepEqual(
    staff.map((one: any) => [one.id, one.roles]),
    [
      ["ines", ["nursing"]],
      ["luis", ["director", "nursing"]],
    ],
  );
  const { events } = await good("luis", "centreActivity", east);
  assert.match(events[0].message, /Pasó la dirección a luis. Motivo: Se jubila/);
});

test("with patients, whoever runs the installation only asks, and somebody of the centre says", async () => {
  await centres({
    oeste: { olga: "director", pia: "privacy", nico: "nursing" },
    "anexo<oeste": { alba: "director", beto: "nursing" },
  });
  for (const one of ["segunda", "tercera"]) await person(one);
  const west = { orgId: "oeste" };
  const list = async (as: string) => (await good(as, "handoverList")).handovers as any[];
  const centre = async (id = "oeste") =>
    (await good("boss", "centreList")).centres.find((one: any) => one.id === id);
  // The way round there was: nobody directs it, and it is given to a second account.
  await sql`insert into clinic_institution (org_id) values ('oeste')`;
  await sql`insert into clinic_patient (id, org_id, number, key, data, created_at, updated_at)
    values ('p-oeste', 'oeste', 1, 'x', 'x', 1, 1)`;
  await good("boss", "accountActive", { userId: "olga", active: false });
  await bad("boss", "centreDirector", { ...west, userId: "segunda" }, /ya tiene pacientes/);
  // Nor in the one under it, nor by hand.
  await good("boss", "accountActive", { userId: "alba", active: false });
  await bad("boss", "centreDirector", { orgId: "anexo", userId: "segunda" }, /pacientes/);
  await good("boss", "accountActive", { userId: "alba", active: true });
  await signIn("alba");
  await assert.rejects(
    sql`insert into app_org_member (org_id, user_id, role_id, granted_by)
      values ('oeste', 'segunda', 'director', 'boss')`,
    /direction/,
  );

  const ask = (more: object = {}) => ({
    ...west,
    fromId: "olga",
    userId: "segunda",
    reason: "Dejó el hospital",
    ...more,
  });
  await bad("pia", "handoverAsk", ask(), /rol/);
  await bad("boss", "handoverAsk", ask({ userId: "boss" }), /propia cuenta/);
  await bad("boss", "handoverAsk", ask({ reason: "" }), /motivo/);
  await bad("boss", "handoverAsk", ask({ fromId: "nico" }), /ya no la tiene/);
  await bad("boss", "handoverAsk", ask({ fromId: undefined }), /ya no la tiene/);
  const { id } = await good("boss", "handoverAsk", ask());
  await bad("boss", "handoverAsk", ask(), /por aprobar/);
  // Nothing has changed, and only who may answer sees it.
  await bad("segunda", "staffList", west, /rol/);
  assert.equal((await centre()).handover.id, id);
  assert.deepEqual([await list("nico"), await list("rosa"), await list("alba")], [[], [], []]);
  const [seen] = await list("pia");
  assert.deepEqual(
    [seen.from.login, seen.to.login, seen.reason, seen.may],
    ["olga", "segunda", "Dejó el hospital", true],
  );
  const yes = { id, approve: true };
  await bad("nico", "handoverReview", yes, /rol/);
  await bad("rosa", "handoverReview", yes, /rol/);
  await bad("alba", "handoverReview", yes, /rol/);
  await bad("boss", "handoverReview", yes, /rol/);
  await bad("segunda", "handoverReview", yes, /rol/);
  await bad("pia", "handoverReview", { id, approve: false }, /por qué/);
  await good("pia", "handoverReview", { id, approve: false, note: "No le conocemos" });
  await bad("pia", "handoverReview", yes, /ya no está/);
  await bad("segunda", "staffList", west, /rol/);

  // And now somebody they know.
  const again = (await good("boss", "handoverAsk", ask({ userId: "nico" }))).id;
  await good("pia", "handoverReview", { id: again, approve: true });
  await good("nico", "staffList", west);
  await good("nico", "nursingWaiting", west);
  // Whoever left it does not have it back with their account.
  await good("boss", "accountActive", { userId: "olga", active: true });
  await signIn("olga");
  await bad("olga", "staffList", west, /rol/);
  assert.deepEqual(
    (await centre()).leads.map((one: any) => one.id),
    ["nico"],
  );
  const { events } = await good("nico", "centreActivity", west);
  for (const said of [/Pidió el relevo.*olga por segunda.*Dejó/, /Rechazó.*No le/, /Aprobó.*nico/])
    assert.ok(
      events.some((event: any) => said.test(event.message)),
      String(said),
    );
  await assert.rejects(sql`update app_handover set reason = 'otro'`, /only added to/);
  await assert.rejects(sql`delete from app_handover`, /only added to/);
});

test("who answers is never who the password was set for, nor who takes it", async () => {
  const west = { orgId: "oeste" };
  const ask = { ...west, fromId: "nico", userId: "tercera", reason: "Cambio" };
  // Whoever takes care of the data, with a password that somebody else knows.
  await good("boss", "accountReset", { userId: "pia" });
  await sql`update app_person set must_change = false where user_id = 'pia'`;
  await signIn("pia");
  await bad("boss", "handoverAsk", ask, /No hay nadie/);
  await join("oeste", "olga", "registration");
  const { id } = await good("boss", "handoverAsk", ask);
  await bad("pia", "handoverReview", { id, approve: true }, /rol/);
  // The direction sees it, and does not decide about itself.
  const [seen] = (await good("nico", "handoverList")).handovers;
  assert.equal(seen.may, false);
  await bad("nico", "handoverReview", { id, approve: true }, /rol/);
  assert.equal((await good("olga", "handoverList")).handovers[0].may, true);
  // With somebody who takes care of the data again, it is theirs to say.
  await good("nico", "staffRoles", { ...west, userId: "pia", roles: ["privacy"] });
  await bad("olga", "handoverReview", { id, approve: true }, /rol/);
  await bad("pia", "handoverWithdraw", { id }, /rol/);
  await good("boss", "handoverWithdraw", { id });
  await bad("pia", "handoverReview", { id, approve: true }, /ya no está/);

  // The direction over it also answers for the one under it.
  const under = { orgId: "anexo", fromId: "alba", userId: "beto", reason: "Se fue" };
  const asked = (await good("boss", "handoverAsk", under)).id;
  await bad("beto", "handoverReview", { id: asked, approve: true }, /rol/);
  await good("nico", "handoverReview", { id: asked, approve: true });
  await good("beto", "staffList", { orgId: "anexo" });

  // Whose password was set is confirmed in the same way.
  await bad("boss", "handoverAsk", { ...under, fromId: "beto", userId: "beto" }, /ya tiene/);
  await good("boss", "accountReset", { userId: "beto" });
  await sql`update app_person set must_change = false where user_id = 'beto'`;
  await signIn("beto");
  await bad("boss", "centreDirector", { orgId: "anexo", userId: "beto" }, /pacientes/);
  const same = await good("boss", "handoverAsk", { ...under, fromId: "beto", userId: "beto" });
  await good("nico", "handoverReview", { id: same.id, approve: true });
  await good("beto", "staffList", { orgId: "anexo" });
});

test("a centre with nobody of a patient is given again, and who had it loses it", async () => {
  const { id } = await good("boss", "centreCreate", { name: "Vacío" });
  await good("boss", "centreDirector", { orgId: id, userId: "segunda" });
  await good("boss", "accountActive", { userId: "segunda", active: false });
  await good("boss", "centreDirector", { orgId: id, userId: "tercera" });
  await good("boss", "accountActive", { userId: "segunda", active: true });
  await signIn("segunda");
  await bad("segunda", "staffList", { orgId: id }, /rol/);
  await good("tercera", "staffList", { orgId: id });
});

test("the direction says what each role does in its centre, and makes others", async () => {
  const list = async () => (await good("rosa", "roleList", admin)).roles as any[];
  const one = async (id: string) => (await list()).find((role) => role.id === id);
  const save = (more: object) => ({ ...admin, name: "", keys: [], ...more });
  await person("nora");
  await good("rosa", "staffRoles", { ...admin, userId: "nora", roles: ["nursing"] });
  await bad("nora", "clinicAppointments", admin, /acceso|rol/);

  // Nursing gives appointments too, here and at once, and not in another centre.
  const nursing = await one("nursing");
  assert.deepEqual([nursing.changed, nursing.version, nursing.people], [false, 0, ["nora"]]);
  const more = save({ id: "nursing", keys: [...nursing.keys.slice(1), "clinic.appoint"] });
  await bad("dora", "roleSave", more, /rol/);
  await bad("boss", "roleSave", more, /rol/);
  await bad("eva", "roleSave", more, /rol/);
  await good("rosa", "roleSave", more);
  await good("nora", "clinicAppointments", admin);
  assert.equal((await one("nursing")).changed, true);
  const south = (await good("eva", "roleList", { orgId: "sur" })).roles as any[];
  assert.equal(south.find(({ id }) => id === "nursing").keys.includes("clinic.appoint"), false);
  // Whoever had it open from before does not undo it.
  await bad("rosa", "roleSave", more, /Otra persona/);
  await good("rosa", "roleEnd", { ...admin, id: "nursing" });
  await bad("nora", "clinicAppointments", admin, /acceso|rol/);

  // One of its own: with what it asks for, and never who works there.
  const made = save({ name: " Turno de  noche ", keys: ["clinic.register", "centre.staff"] });
  const { id } = await good("rosa", "roleSave", made);
  const night = await one(id);
  assert.equal(night.name, "Turno de noche");
  assert.deepEqual(night.keys, [
    "clinic.use",
    "clinic.patients",
    "clinic.enrol",
    "clinic.register",
  ]);
  await bad("rosa", "roleSave", save({ name: "turno de noche", keys: ["clinic.study"] }), /nombre/);
  await bad("rosa", "roleSave", save({ name: "ENFERMERÍA", keys: ["clinic.study"] }), /nombre/);
  await bad("rosa", "roleSave", save({ name: "Nada", keys: ["centre.staff"] }), /función/);
  await bad("rosa", "roleSave", save({ keys: ["clinic.study"] }), /nombre del rol/);
  await bad("eva", "staffRoles", { orgId: "sur", userId: "libre", roles: [id] }, /ya no está/);
  // It adds up with what they had.
  await good("rosa", "staffRoles", { ...admin, userId: "nora", roles: ["nursing", id] });
  const { centres: reach } = await good("nora", "clinicReach");
  for (const key of ["clinic.nurse", "clinic.register"]) assert.ok(reach[0].keys.includes(key));
  await bad("rosa", "roleEnd", { ...admin, id }, /quítaselo/);
  await assert.rejects(sql`delete from app_role where id = ${id}`);
  await good("rosa", "staffRoles", { ...admin, userId: "nora", roles: [] });
  await good("rosa", "roleEnd", { ...admin, id });
  await bad("rosa", "staffRoles", { ...admin, userId: "nora", roles: [id] }, /ya no está/);
  const { events } = await good("rosa", "centreActivity", admin);
  for (const said of [/Cambió el rol Enfermería.*Citas/, /Creó el rol Turno/, /Borró el rol Turno/])
    assert.ok(
      events.some((event: any) => said.test(event.message)),
      String(said),
    );
});

test("a role that is given until a moment opens nothing from then on", async () => {
  await person("tito");
  const give = (roles: string[], ends: object = {}, zone = "America/Guayaquil") => ({
    ...admin,
    userId: "tito",
    roles,
    ends,
    zone,
  });
  const member = async () =>
    (await good("rosa", "staffList", admin)).staff.find((one: any) => one.id === "tito");
  const past = (role: string) => sql`update app_org_member set ends_at = now() - interval '1 second'
    where user_id = 'tito' and role_id = ${role}`;
  const end = Date.UTC(2090, 0, 3, 12);
  await bad("rosa", "staffRoles", give(["nursing"], { nursing: Date.now() - 1 }), /ya pasó/);
  await bad("rosa", "staffRoles", give(["director"], { director: end }), /Dirección/);
  await bad("rosa", "staffRoles", give(["nursing"], { nursing: end }, "Nowhere"), /completar/);
  await assert.rejects(sql`update app_org_member set ends_at = now() where role_id = 'director'`);

  await good("rosa", "staffRoles", give(["registration", "nursing"], { registration: end }));
  await good("tito", "clinicAppointments", admin);
  assert.deepEqual((await member()).ends, { registration: end });
  const { events } = await good("rosa", "centreActivity", admin);
  assert.match(events[0].message, /Admisión \(hasta 03\/01\/2090 07:00\), Enfermería$/);

  // It ends by itself, and what they have without a date goes on.
  await past("registration");
  await bad("tito", "clinicAppointments", admin, /acceso|rol/);
  await good("tito", "nursingWaiting", admin);
  const after = await member();
  assert.deepEqual([after.roles, Object.keys(after.ended)], [["nursing"], ["registration"]]);
  // Given again, without a date; and saving without what ended clears it.
  await good("rosa", "staffRoles", give(["registration"]));
  await good("tito", "clinicAppointments", admin);
  assert.deepEqual((await member()).ends, {});

  // One of the centre that nobody has any more is deleted.
  const made = { ...admin, name: "Por un turno", keys: ["clinic.study"] };
  const { id } = await good("rosa", "roleSave", made);
  await good("rosa", "staffRoles", give([id], { [id]: end }));
  await bad("rosa", "roleEnd", { ...admin, id }, /quítaselo/);
  await past(id);
  await bad("tito", "clinicReach", {}, /ningún centro/);
  await good("rosa", "roleEnd", { ...admin, id });
  assert.equal(await member(), undefined);
});

test("nobody gives themselves anything by changing a role they have", async () => {
  await bad("rosa", "roleSave", { ...admin, id: "director", keys: ["clinic.study"] }, /Dirección/);
  await bad("rosa", "roleEnd", { ...admin, id: "director" }, /Dirección/);
  await join("norte", "rosa", "research");
  await bad("rosa", "roleSave", { ...admin, id: "research", keys: ["clinic.practise"] }, /Tienes/);
  await bad("rosa", "roleEnd", { ...admin, id: "research" }, /Tienes/);
  await sql`delete from app_org_member where user_id = 'rosa' and role_id = 'research'`;
  // Nor by hand.
  await assert.rejects(sql`insert into app_role (org_id, id, keys)
    values ('norte', 'director', 'clinic.practise')`);
  await assert.rejects(sql`insert into app_role (org_id, id, name, keys)
    values ('norte', 'otro', 'Otro', 'clinic.use,centre.staff')`);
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
