/**
 * Who comes in, and to what: whoever runs the installation makes the accounts and the centres and
 * sees no patient; the direction gives the roles; a password that somebody else set leaves them
 * waiting; and what is being written survives the end of a session. Nobody here is a real person.
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { base, enter, launch, member, PASSWORD, partsOn, query, until } from "./harness.mjs";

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
  const place = (page, name) =>
    page.getByRole("navigation", { name: "Lugares" }).getByRole("button", { name }).click();
  const create = async (name, login) => {
    const box = boss.getByRole("region", { name: "Cuentas" });
    await box.getByLabel("Nombre y apellido").fill(name);
    await box.getByLabel("Usuario").fill(login);
    await box.getByRole("button", { name: "Crear cuenta" }).click();
    await box.locator('[data-ui="given-password"]', { hasText: login }).waitFor();
    return box.locator('[data-ui="given-password"] code').innerText();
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
    await boss.getByRole("heading", { name: "Cuentas" }).waitFor();
    assert.equal(await boss.locator('[data-ui="clinic-tree"]').count(), 0);
    given = [await create("Rosa Inventada", `rosa-${mark}`)];
    given.push(await create("Nora Inventada", `nora-${mark}`));
    const box = boss.getByRole("region", { name: "Centros" });
    await box.getByLabel("Nombre del centro").fill(centre);
    await box.getByRole("button", { name: "Crear centro" }).click();
    const row = box.getByRole("listitem").filter({ hasText: centre });
    await row.getByRole("combobox").selectOption({ label: `Rosa Inventada (rosa-${mark})` });
    await row.getByText("Dirección: Rosa Inventada").waitFor();
    await shot(boss, "admin");
  });

  test("the direction chooses its password and gives the roles, and none to itself", async () => {
    rosa = await open();
    await own(rosa, `rosa-${mark}`, given[0], OWN);
    await place(rosa, "Equipo");
    const box = rosa.getByRole("region", { name: "Equipo" });
    const mine = box.getByRole("group", { name: `Roles de rosa-${mark}` });
    assert.equal(await mine.getByLabel("Medicina").isDisabled(), true);
    await box.getByLabel("Usuario").fill(`nora-${mark}`);
    await box.getByRole("button", { name: "Agregar al equipo" }).click();
    const hers = box.getByRole("group", { name: `Roles de nora-${mark}` });
    await hers.getByLabel("Admisión").click();
    await until(() => hers.getByLabel("Admisión").isChecked(), "given");
    await until(() => hers.getByLabel("Enfermería").isEnabled(), "saved");
    await hers.getByLabel("Enfermería").click();
    await until(() => hers.getByLabel("Enfermería").isChecked(), "given too");
    await shot(rosa, "team");
  });

  test("what is being written waits for its owner when the session ends", async () => {
    nora = await open();
    await own(nora, `nora-${mark}`, given[1], OWN);
    assert.equal(
      await nora.getByRole("navigation", { name: "Lugares" }).getByRole("button").count(),
      0,
    );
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
    const row = boss
      .getByRole("region", { name: "Cuentas" })
      .getByRole("listitem")
      .filter({ hasText: `nora-${mark}` });
    await row.getByRole("button", { name: `Acciones de nora-${mark}` }).click();
    await boss.getByRole("menuitem", { name: "Restablecer la contraseña" }).click();
    await boss.getByRole("dialog").getByRole("button", { name: "Restablecer" }).click();
    const box = boss.locator('[data-ui="given-password"]', { hasText: `nora-${mark}` });
    await box.waitFor();
    const page = await open();
    await own(page, `nora-${mark}`, await box.locator("code").innerText(), PASSWORD);
    await page.getByText("Todavía no tienes un rol en ningún centro.").waitFor();
    await rosa.getByRole("button", { name: "Actualizar", exact: true }).click();
    await rosa.getByRole("button", { name: "Confirmar" }).click();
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
