/**
 * What an administrator sees of centres, parts and the log: a centre out of the search is let go,
 * a part says how far it goes and asks before it is turned off, and the log says whose it is.
 * Nobody here is a real person.
 *
 * Against the test stack: node --test tests/e2e/admin-scope.e2e.mjs
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { launch, member, partsOn, query, signIn, until } from "./harness.mjs";

describe("centres, parts and the log", { timeout: 200_000 }, () => {
  const org = `e2ealcance-${Date.now().toString(36)}`;
  const name = `Centro ${org}`;
  const errors = [];
  let browser;
  let boss;
  let rosa;
  let nora;
  const tab = (page) => page.locator('[data-ui="module-tab"]:visible');
  const button = (page, name, box = tab(page)) => box.getByRole("button", { name, exact: true });
  const section = (page, name) =>
    page.locator('[data-ui="clinic-tree"]').getByRole("button", { name, exact: true }).click();
  const row = (page, text) => tab(page).locator("tbody tr").filter({ hasText: text });
  const bar = (page) => tab(page).locator('[data-ui="module-bar"]');
  const shot = async (page, name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/alcance-${name}.png` });
  };
  const open = async (who) => {
    const { page } = await signIn(browser, who);
    page.setDefaultTimeout(12_000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1536, height: 729 });
    return page;
  };
  const isOn = async (id) =>
    (await query("select enabled from app_part where id = $1", [id]))[0].enabled;
  const changes = async () =>
    (await query("select count(*)::int as many from audit_event where area = 'Partes'"))[0].many;

  before(async () => {
    await partsOn("admission", "appointments", "nursing", "care");
    browser = await launch();
    await query("insert into app_org (id, name) values ($1, $2)", [org, name]);
    const who = await member("jefaalcance");
    await query("insert into app_admin (user_id) values ($1)", [who.userId]);
    boss = await open(who);
    nora = await member("noraalcance", org, ["nursing"]);
    rosa = await open(await member("rosaalcance", org, ["director"]));
  });
  after(async () => {
    await partsOn("admission", "appointments", "nursing", "care");
    await browser?.close();
  });

  /** Chosen, out of the search and back: nothing of it is left. */
  const letGo = async (page, { text, search, none, action }) => {
    await row(page, text).click();
    await button(page, action, bar(page)).waitFor();
    await tab(page).getByPlaceholder(search).fill("zzzzzz");
    await tab(page).getByText(none).waitFor();
    assert.equal(await button(page, action).count(), 0);
    assert.equal(await bar(page).isVisible(), false);
    await button(page, "Limpiar filtros").click();
    await row(page, text).waitFor();
    await bar(page).getByText("Nada seleccionado").waitFor();
    assert.equal(await button(page, action).count(), 0);
    assert.equal(await tab(page).locator('tr[aria-selected="true"]').count(), 0);
    await row(page, text).click();
    await button(page, action, bar(page)).waitFor();
  };

  test("a centre out of the search has to be chosen again", async () => {
    await section(boss, "Centros");
    await letGo(boss, {
      text: name,
      search: "Buscar centros",
      none: "Ningún centro coincide con la búsqueda.",
      action: "Datos del centro",
    });
  });

  test("and so does somebody of the team", async () => {
    await section(rosa, "Equipo");
    await letGo(rosa, {
      text: nora.login,
      search: "Buscar en el equipo",
      none: "Nadie coincide con la búsqueda.",
      action: "Cambiar roles",
    });
  });

  test("no part is said to be off before it is known", async () => {
    let wait = true;
    await boss.route(
      (url) => url.pathname.includes("_serverFn"),
      async (route) => {
        while (wait) await new Promise((resolve) => setTimeout(resolve, 50));
        await route.continue();
      },
    );
    await section(boss, "Partes");
    await tab(boss).getByText("Cargando…").waitFor();
    await tab(boss).getByText("para todos los centros de la instalación").waitFor();
    assert.equal(await tab(boss).getByRole("switch").count(), 0);
    await shot(boss, "parts-loading");
    wait = false;
    await tab(boss).getByRole("switch", { name: "Citas" }).waitFor();
    await boss.unrouteAll({ behavior: "wait" });
    assert.equal(await tab(boss).getByRole("switch").count(), 6);
    for (const [part, on] of [
      ["Citas", "true"],
      ["Emergencia", "false"],
    ])
      assert.equal(
        await tab(boss).getByRole("switch", { name: part }).getAttribute("aria-checked"),
        on,
      );
    await shot(boss, "parts");
  });

  test("turning one off asks, and leaving the question changes nothing", async () => {
    const citas = tab(boss).getByRole("switch", { name: "Citas" });
    const sure = boss.getByRole("dialog", { name: "¿Desactivar Citas en todos los centros?" });
    const had = await changes();
    for (const leave of [
      () => boss.keyboard.press("Enter"),
      () => boss.keyboard.press("Escape"),
      () => button(boss, "Cancelar", sure).click(),
    ]) {
      await citas.click();
      await sure.getByText("en todos los centros de la instalación").waitFor();
      assert.ok(
        await button(boss, "Cancelar", sure).evaluate((one) => one === document.activeElement),
      );
      await shot(boss, "parts-sure");
      await leave();
      await sure.waitFor({ state: "detached" });
      assert.equal(await citas.getAttribute("aria-checked"), "true");
    }
    assert.equal(await isOn("appointments"), true);
    assert.equal(await changes(), had);
    // And yes, once.
    await citas.click();
    await button(boss, "Desactivar", sure).dblclick();
    await tab(boss).getByText("Guardado: Citas está desactivado en todos los centros.").waitFor();
    assert.equal(await isOn("appointments"), false);
    assert.equal(await changes(), had + 1);
    await shot(boss, "parts-off");
    // Turning it on does not ask.
    await citas.click();
    await tab(boss).getByText("Guardado: Citas está activado en todos los centros.").waitFor();
    assert.equal(await isOn("appointments"), true);
  });

  test("the log says whose it is, and what it has when it has nothing", async () => {
    await section(boss, "Actividad");
    await tab(boss).getByText("Actividad de toda la instalación").waitFor();
    await row(boss, "Activó appointments").first().waitFor();
    await shot(boss, "activity");
    await section(rosa, "Actividad");
    await tab(rosa).getByText(`Actividad de ${name}`).waitFor();
    await tab(rosa).getByText(`Todavía no hay actividad registrada en ${name}.`).waitFor();
    assert.equal(await tab(rosa).getByText("No hay ninguno.").count(), 0);
    await shot(rosa, "activity-empty");
    await rosa.setViewportSize({ width: 375, height: 740 });
    assert.ok(await rosa.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot(rosa, "activity-375");
  });

  test("on a phone the parts fit too", async () => {
    await boss.setViewportSize({ width: 375, height: 740 });
    await boss.getByRole("button", { name: "Menú", exact: true }).click();
    await section(boss, "Partes");
    await until(async () => (await tab(boss).getByRole("switch").count()) === 6, "the parts");
    assert.ok(await boss.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await shot(boss, "parts-375");
  });

  test("no screen threw an error", () => assert.deepEqual(errors, []));
});
