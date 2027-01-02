/**
 * Who comes in, and to what: whoever runs the installation makes the accounts and the centres and
 * sees no patient; the direction gives the roles; a password that somebody else set leaves them
 * waiting; and what is being written survives the end of a session. Nobody here is a real person.
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { base, card, enter, launch, member, PASSWORD, partsOn, query, until } from "./harness.mjs";

describe("accounts", { timeout: 300_000 }, () => {
  const mark = Date.now().toString(36);
  const centre = `Centro ${mark}`;
  const OWN = "Otra-Propia-2026";
  const errors = [];
  let browser;
  let boss;
  let rosa;
  let nora;
  let given;
  const shot = async (page, name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/accounts-${name}.png` });
  };
  const open = async () => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 860 },
      locale: "es",
      timezoneId: "UTC",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/`);
    return page;
  };
  const tree = (page) => page.locator('[data-ui="clinic-tree"]');
  const names = async (page) =>
    (await tree(page).locator("li > div > button:first-child").allInnerTexts()).map((name) =>
      name.trim(),
    );
  const section = (page, name) => tree(page).getByRole("button", { name, exact: true }).click();
  /** The tab in sight. */
  const tab = (page) => page.locator('[data-ui="module-tab"]:visible');
  const row = (page, text) => tab(page).locator("tbody tr").filter({ hasText: text });
  const create = async (name, login) => {
    await section(boss, "Cuentas");
    await tab(boss).getByRole("button", { name: "Nueva cuenta" }).click();
    const box = tab(boss).locator('[data-ui="account-form"]');
    await box.getByLabel("Nombre y apellido").fill(name);
    await box.getByLabel("Usuario").fill(login);
    await box.getByRole("button", { name: "Crear cuenta" }).click();
    const told = tab(boss).locator('[data-ui="given-password"]', { hasText: login });
    await told.waitFor();
    return told.locator("code").innerText();
  };
  const own = async (page, login, password, next) => {
    await enter(page, login, password);
    await page.getByRole("heading", { name: "Elige tu contraseña" }).waitFor();
    await page.getByLabel("Contraseña actual").fill(password);
    await page.getByLabel(/^Contraseña nueva/).fill(next);
    await page.getByLabel("Otra vez la nueva").fill(next);
    await page.getByRole("button", { name: "Guardar" }).click();
    await page.locator('[data-ui="shell"]').waitFor();
  };

  before(async () => {
    await partsOn("admission", "appointments", "nursing", "care");
    browser = await launch();
    const who = await member("jefa");
    await query("insert into app_admin (user_id) values ($1)", [who.userId]);
    boss = await open();
    await shot(boss, "login");
    await enter(boss, who.login, "no es esta");
    await boss.getByRole("alert").filter({ hasText: "no son correctos" }).waitFor();
    await enter(boss, who.login, PASSWORD);
  });
  after(() => browser?.close());

  test("who runs the installation makes accounts and centres, and has no patients", async () => {
    await tree(boss).waitFor();
    // Their part of the tree, and nothing of care in it.
    assert.deepEqual(await names(boss), ["Cuentas", "Centros", "Partes", "Actividad"]);
    given = [await create("Rosa Inventada", `rosa-${mark}`)];
    given.push(await create("Nora Inventada", `nora-${mark}`));
    await shot(boss, "accounts");
    await section(boss, "Centros");
    await tab(boss).getByRole("button", { name: "Nuevo centro" }).click();
    const box = tab(boss).locator('[data-ui="centre-form"]');
    await box.getByLabel("Nombre del centro").fill(centre);
    await box.getByRole("button", { name: "Crear centro" }).click();
    await row(boss, centre).click();
    await tab(boss).getByRole("button", { name: "Dar la dirección" }).click();
    const form = tab(boss).locator('[data-ui="director-form"]');
    await form.getByLabel("Cuenta").click();
    await boss.getByRole("option", { name: `Rosa Inventada (rosa-${mark})` }).click();
    await form.getByRole("button", { name: "Dar la dirección" }).click();
    await row(boss, centre).filter({ hasText: "Rosa Inventada" }).waitFor();
    // It has one: from now on it names the others.
    await row(boss, centre).click();
    assert.equal(await tab(boss).getByRole("button", { name: "Dar la dirección" }).count(), 0);
    await shot(boss, "admin");
    // What other systems know it by, and what is wrong with it.
    await tab(boss).getByRole("button", { name: "Datos del centro" }).click();
    await box.getByRole("heading", { name: "Datos del centro" }).waitFor();
    await box.getByLabel("Unicódigo").fill(`E2E-${mark}`.slice(0, 20));
    await box.getByLabel("RUC").fill("123");
    await box.getByRole("button", { name: "Guardar" }).click();
    await box.getByText("El RUC no es válido: revisa los 13 dígitos.").waitFor();
    await box.getByLabel("RUC").fill(`${card(mark)}001`);
    for (const [label, name] of [
      ["Red de salud", "Red Pública Integral de Salud"],
      ["Tipología", "Centro de salud tipo C"],
      ["Provincia", "Pichincha"],
      ["Cantón", "Rumiñahui"],
      ["Parroquia", "Sangolquí"],
    ]) {
      await box.getByLabel(label).click();
      await boss.getByRole("option", { name }).first().click();
    }
    await shot(boss, "codes");
    await box.getByRole("button", { name: "Guardar" }).click();
    await row(boss, centre)
      .filter({ hasText: `${card(mark)}001` })
      .waitFor();
    await section(boss, "Partes");
    await tab(boss).getByRole("switch", { name: "Citas" }).waitFor();
    await shot(boss, "parts");
    await section(boss, "Actividad");
    await row(boss, `Dio la dirección a rosa-${mark}`).waitFor();
    await shot(boss, "activity");
  });

  test("the direction chooses its password and gives the roles, and none to itself", async () => {
    rosa = await open();
    await own(rosa, `rosa-${mark}`, given[0], OWN);
    await tree(rosa).waitFor();
    assert.deepEqual(await names(rosa), [
      "Panel general",
      "Equipo",
      "Roles",
      "Actividad",
      "Catálogos",
    ]);
    // It is what the direction begins with.
    await tab(rosa).locator('[data-ui="clinic-overview"]').waitFor();
    await section(rosa, "Equipo");
    await row(rosa, `rosa-${mark}`).click();
    assert.equal(await tab(rosa).getByRole("button", { name: "Cambiar roles" }).count(), 0);
    await tab(rosa).getByRole("button", { name: "Agregar al equipo" }).click();
    const form = tab(rosa).locator('[data-ui="staff-form"]');
    await form.getByLabel("Usuario").fill(`nora-${mark}`);
    await form.getByRole("button", { name: "Buscar" }).click();
    await form.getByLabel("Admisión").check();
    await form.getByLabel("Enfermería", { exact: true }).check();
    // What they add up to is said before it is given.
    await form.getByText("Dar y cambiar citas").waitFor();
    await form.getByText("Atender en enfermería").waitFor();
    await shot(rosa, "member");
    await form.getByRole("button", { name: "Guardar" }).click();
    await row(rosa, `nora-${mark}`).filter({ hasText: "Admisión, Enfermería" }).waitFor();
    await shot(rosa, "team");
  });

  test("the direction sees what each role does, changes it and makes others", async () => {
    await section(rosa, "Roles");
    await row(rosa, "Enfermería").waitFor();
    await shot(rosa, "roles");
    const form = tab(rosa).locator('[data-ui="role-form"]');
    await row(rosa, "Dirige el centro").dblclick();
    await form.getByText("no se cambia").waitFor();
    assert.equal(await form.getByRole("button", { name: "Guardar" }).count(), 0);
    assert.equal(await form.getByLabel("Cambiar los catálogos del centro").isDisabled(), true);
    await form.getByRole("button", { name: "Volver" }).click();
    await row(rosa, "Mide, administra").click();
    await tab(rosa).getByRole("button", { name: "Editar" }).click();
    await form.getByText("Nora Inventada").waitFor();
    await form.getByLabel("Dar y cambiar citas").check();
    await shot(rosa, "role");
    await form.getByRole("button", { name: "Guardar" }).click();
    await row(rosa, "Mide, administra").filter({ hasText: "Modificado" }).waitFor();
    await tab(rosa).getByRole("button", { name: "Restablecer" }).click();
    await rosa.getByRole("dialog").getByRole("button", { name: "Restablecer" }).click();
    await rosa.getByText("Modificado").waitFor({ state: "detached" });
    // A copy of it begins with what it does, and what something needs comes with it.
    await tab(rosa).getByRole("button", { name: "Copiar" }).click();
    await form.getByRole("button", { name: "Guardar" }).click();
    await form.getByText("Escribe el nombre del rol.").waitFor();
    await form.getByLabel("Nombre del rol").fill("Enfermería de noche");
    await form.getByLabel("Cambiar sus datos y unir duplicados").check();
    assert.equal(await form.getByLabel("Ver quiénes son").isDisabled(), true);
    await shot(rosa, "new-role");
    await form.getByRole("button", { name: "Guardar" }).click();
    await row(rosa, "Enfermería de noche").filter({ hasText: "Creado aquí" }).waitFor();
    await rosa.setViewportSize({ width: 390, height: 844 });
    await shot(rosa, "roles-phone");
    await tab(rosa).getByRole("button", { name: "Editar" }).click();
    await shot(rosa, "role-phone");
    const body = form.locator("[data-form-body]");
    assert.ok(await body.evaluate((box) => box.scrollWidth <= box.clientWidth));
    await form.getByRole("button", { name: "Volver" }).click();
    await rosa.setViewportSize({ width: 1280, height: 860 });
    await section(rosa, "Equipo");
    await row(rosa, `nora-${mark}`).dblclick();
    await tab(rosa).locator('[data-ui="staff-form"]').getByLabel("Enfermería de noche").check();
    await rosa.setViewportSize({ width: 390, height: 844 });
    await shot(rosa, "member-phone");
    await rosa.setViewportSize({ width: 1280, height: 860 });
    await tab(rosa).getByRole("button", { name: "Guardar" }).click();
    await row(rosa, `nora-${mark}`).filter({ hasText: "Enfermería de noche" }).waitFor();
  });

  test("a role is given until a day, and the team says when it ended", async () => {
    const form = tab(rosa).locator('[data-ui="staff-form"]');
    const mine = () => row(rosa, `nora-${mark}`);
    await mine().dblclick();
    const end = form.getByRole("group", { name: "Fecha de fin de Enfermería de noche" });
    await end.getByLabel("Fecha de fin").fill("03/01/2020");
    await form.getByRole("button", { name: "Guardar" }).click();
    await end.getByText("La fecha de fin ya pasó.").waitFor();
    await end.getByLabel("Fecha de fin").fill("03/01/2090");
    await end.getByLabel("Hora de fin").fill("07:00");
    await shot(rosa, "until");
    await rosa.setViewportSize({ width: 390, height: 844 });
    await end.scrollIntoViewIfNeeded();
    await shot(rosa, "until-phone");
    const body = form.locator("[data-form-body]");
    assert.ok(await body.evaluate((box) => box.scrollWidth <= box.clientWidth));
    await rosa.setViewportSize({ width: 1280, height: 860 });
    await form.getByRole("button", { name: "Guardar" }).click();
    await mine()
      .filter({ hasText: /Enfermería de noche \(hasta 3 ene 2090/ })
      .waitFor();
    await query(
      `update app_org_member set ends_at = now() - interval '1 minute' where ends_at is not null
        and user_id = (select user_id from app_person where login = $1)`,
      [`nora-${mark}`],
    );
    await rosa.getByRole("button", { name: "Actualizar", exact: true }).click();
    await mine().filter({ hasText: "Enfermería de noche (terminó:" }).waitFor();
    await shot(rosa, "ended");
    await mine().dblclick();
    await form.getByText("Terminó:").waitFor();
    assert.equal(await form.getByLabel("Enfermería de noche", { exact: true }).isChecked(), false);
    await form.getByRole("button", { name: "Guardar" }).click();
    await mine().filter({ hasText: "terminó" }).waitFor({ state: "detached" });
  });

  test("what is being written waits for its owner when the session ends", async () => {
    nora = await open();
    await own(nora, `nora-${mark}`, given[1], OWN);
    await tree(nora).waitFor();
    assert.equal((await names(nora)).includes("Equipo"), false);
    await nora.getByRole("button", { name: "Nuevo paciente" }).first().click();
    await nora.getByLabel("Nombres").first().fill("Elsa Ficticia");
    await query(
      `delete from "session" where "userId" = (select user_id from app_person where login = $1)`,
      [`nora-${mark}`],
    );
    await nora.getByRole("button", { name: "Actualizar", exact: true }).click();
    await nora.getByRole("heading", { name: "Entrar" }).waitFor();
    assert.equal(await nora.getByLabel("Nombres").first().isVisible(), false);
    await enter(nora, `nora-${mark}`, OWN);
    await until(() => nora.getByLabel("Nombres").first().isVisible(), "back");
    assert.equal(await nora.getByLabel("Nombres").first().inputValue(), "Elsa Ficticia");
    await shot(nora, "back");
  });

  test("a password set by somebody else leaves the roles waiting for the direction", async () => {
    await section(boss, "Cuentas");
    await row(boss, `nora-${mark}`).click();
    await tab(boss).getByRole("button", { name: "Restablecer la contraseña" }).click();
    await boss.getByRole("dialog").getByRole("button", { name: "Restablecer" }).click();
    const box = boss.locator('[data-ui="given-password"]', { hasText: `nora-${mark}` });
    await box.waitFor();
    const page = await open();
    await own(page, `nora-${mark}`, await box.locator("code").innerText(), PASSWORD);
    await page.getByText("Todavía no tienes un rol en ningún centro.").waitFor();
    await rosa.getByRole("button", { name: "Actualizar", exact: true }).click();
    await row(rosa, `nora-${mark}`).filter({ hasText: "Espera confirmación" }).click();
    await tab(rosa).getByRole("button", { name: "Confirmar" }).click();
    await rosa.getByText("Espera confirmación").waitFor({ state: "detached" });
    await page.reload();
    await page.locator('[data-ui="clinic-tree"]').waitFor();
  });

  test("out, nothing of them stays; and on a phone nothing is wider than the screen", async () => {
    await rosa.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await rosa.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
      true,
    );
    await shot(rosa, "team-phone");
    await rosa.getByRole("button", { name: "Rosa Inventada" }).click();
    await rosa.getByRole("menuitem", { name: "Salir" }).click();
    await rosa.getByRole("heading", { name: "Entrar" }).waitFor();
    await rosa.reload();
    await rosa.getByRole("heading", { name: "Entrar" }).waitFor();
  });

  test("one account cannot be tried without end, and the others still come in", async () => {
    const page = await open();
    const { login } = await member("otra");
    const tries = (one) =>
      page.evaluate(
        async ({ email, password }) => {
          const answer = await fetch("/api/auth/sign-in/email", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email, password }),
          });
          return answer.status;
        },
        { email: `${one}@grafiatris.invalid`, password: "no es esta otra" },
      );
    const said = [];
    for (let at = 0; at < 12; at += 1) said.push(await tries(`nora-${mark}`));
    assert.equal(said[0], 401);
    assert.equal(said.at(-1), 429);
    await enter(page, login);
    await page.locator('[data-ui="shell"]').waitFor();
  });

  test("no screen threw an error", () => assert.deepEqual(errors, []));
});
