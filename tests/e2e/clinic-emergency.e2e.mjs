/**
 * Emergencia in the browser: somebody nobody knows comes, a nurse says how urgent they are, they
 * are named, a physician sees them and they leave; and the same on a phone. Nobody here is real.
 *
 * Against the test stack: node --test tests/e2e/clinic-emergency.e2e.mjs
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { card, launch, member, partsOn, query, signIn, until } from "./harness.mjs";

describe("clinic emergency", { timeout: 300_000 }, () => {
  const mark = Date.now().toString(36);
  const org = `e2eeme-${mark}`;
  const errors = [];
  let browser;
  let nora;
  let dora;
  const tab = (page) => page.locator('[data-ui="module-tab"]:visible');
  const section = (page, name) =>
    page.locator('[data-ui="clinic-tree"]').getByRole("button", { name, exact: true }).click();
  const button = (page, name) => tab(page).getByRole("button", { name, exact: true });
  const bar = (page, name) =>
    tab(page)
      .locator('[data-ui="module-bar"]:visible')
      .getByRole("button", { name, exact: true })
      .click();
  const rows = (page) => tab(page).locator('[data-ui="clinic-emergency"] tbody tr');
  const shot = async (page, name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/emergencia-${name}.png` });
  };
  const pick = async (page, label, name) => {
    const field = tab(page).getByRole("combobox", { name: label });
    await field.click();
    await field.fill(name);
    await page.locator('[data-ui="pick"]').getByRole("option", { name }).first().waitFor();
    await page.keyboard.press("Enter");
  };
  const triage = async (page, level, why) => {
    const form = tab(page).locator('[data-ui="clinic-triage"]');
    await pick(page, "Vía aérea", "Libre");
    await pick(page, "Respiración", "Sin dificultad");
    await pick(page, "Circulación", "Sin compromiso");
    await form.getByRole("radio", { name: level }).check();
    await form.getByLabel("Por qué este nivel").fill(why);
    await form.getByLabel("Frecuencia cardíaca").fill("88");
    await shot(page, `triage-${page.viewportSize().width}`);
    await button(page, "Guardar triaje").click();
  };

  before(async () => {
    await partsOn("admission", "care", "nursing", "emergency");
    browser = await launch();
    await query("insert into app_org (id, name) values ($1, $1)", [org]);
    const open = async (name, roles) => {
      const { page } = await signIn(browser, await member(name, org, roles));
      page.setDefaultTimeout(12_000);
      page.on("pageerror", (error) => errors.push(error.message));
      await page.setViewportSize({ width: 1536, height: 816 });
      return page;
    };
    nora = await open("nora", ["nursing", "director"]);
    dora = await open("dora", ["medicine"]);
  });
  after(async () => {
    await partsOn("admission", "appointments", "nursing", "care");
    await browser?.close();
  });

  test("somebody nobody knows comes, and a nurse says how urgent they are", async () => {
    await section(nora, "Emergencia");
    await tab(nora).getByText("No hay nadie en emergencia.").waitFor();
    await button(nora, "Registrar llegada").first().click();
    await tab(nora).getByLabel("Cómo reconocerle").fill("Chaqueta roja");
    await tab(nora).getByLabel("Motivo").fill("Motivo inventado");
    await shot(nora, "arrive");
    await button(nora, "Registrar llegada").click();
    await rows(nora).getByText("Sin identificar: Chaqueta roja").waitFor();
    await rows(nora).getByText("Espera triaje").waitFor();
    await rows(nora).first().click();
    await bar(nora, "Triaje");
    // Without a level nothing is saved, and none is suggested.
    await button(nora, "Guardar triaje").click();
    await tab(nora).getByText("Elige un nivel.").waitFor();
    assert.equal(await tab(nora).locator('input[type="radio"]:checked').count(), 0);
    await triage(nora, /Amarillo/, "Puede esperar un poco");
    await rows(nora).getByText("Amarillo · Urgente").waitFor();
    await tab(nora)
      .getByText("Esperan triaje: 0 · Esperan atención: 1 · Fuera de tiempo: 0")
      .waitFor();
    await shot(nora, "board");
    await query(
      "update clinic_emergency set arrived_at = arrived_at - 7200000, triaged_at = triaged_at - 7200000 where org_id = $1",
      [org],
    );
  });

  test("they are named, and looked at again once their time is over", async () => {
    await rows(nora).first().dblclick();
    await tab(nora).getByText("repite el triaje").waitFor();
    await button(nora, "Decir quién es").click();
    await button(nora, "Nuevo paciente").click();
    const form = nora.locator('[data-ui="clinic-patient-form"]:visible');
    await form.getByLabel("Nombres").fill("Elsa");
    await form.getByLabel("Primer apellido").fill("Ficticia");
    await form.getByLabel("Número").fill(card("EM1"));
    await form.getByRole("button", { name: "Guardar", exact: true }).click();
    await button(nora, "Es esta persona").click();
    await tab(nora)
      .getByRole("heading", { name: /Elsa Ficticia/ })
      .waitFor();
    await button(nora, "Nuevo triaje").click();
    await triage(nora, /Naranja/, "Ha empeorado");
    await until(
      async () => (await tab(nora).locator('[data-ui="clinic-triage-done"]').count()) === 2,
      "both of them",
    );
    await shot(nora, "page");
  });

  test("a physician sees them, writes the attention and lets them go", async () => {
    await section(dora, "Emergencia");
    await rows(dora).first().click();
    await bar(dora, "Atender");
    await tab(dora)
      .getByRole("heading", { name: /Elsa Ficticia/ })
      .waitFor();
    await button(dora, "Escribir la atención").click();
    const care = tab(dora).locator('[data-ui="clinic-care"]');
    await care.waitFor();
    assert.equal(
      await care.getByRole("textbox", { name: "Motivo de consulta" }).inputValue(),
      "Motivo inventado",
    );
    await button(dora, "Guardar borrador").click();
    await until(
      async () =>
        (
          await query("select 1 from clinic_care where org_id = $1 and emergency_id is not null", [
            org,
          ])
        ).length === 1,
      "the draft",
    );
    await button(dora, "Volver").click();
    await tab(dora).getByText("Sin terminar").waitFor();
    await button(dora, "Egreso").click();
    await pick(dora, "Destino", "Domicilio");
    await pick(dora, "Condición al salir", "Estable");
    await shot(dora, "leave");
    await button(dora, "Registrar egreso").click();
    await button(dora, "Anular egreso").waitFor();
    await section(dora, "Emergencia");
    await tab(dora).getByText("No hay nadie en emergencia.").waitFor();
    await tab(dora).getByLabel("Ver").selectOption({ label: "Egresos" });
    await tab(dora)
      .locator('[data-ui="clinic-emergency-left"] tbody tr')
      .getByText("Domicilio")
      .waitFor();
  });

  test("whoever directs the centre sets the times", async () => {
    await section(nora, "Tiempos de triaje");
    await tab(nora).getByLabel("Naranja · Muy urgente").fill("90");
    await button(nora, "Guardar").click();
    await tab(nora).getByText("a cada nivel no menos que al anterior").waitFor();
    await tab(nora).getByLabel("Naranja · Muy urgente").fill("15");
    await button(nora, "Guardar").click();
    await until(async () => await button(nora, "Guardar").isDisabled(), "saved");
    await shot(nora, "times");
    assert.match(
      (await query("select minutes from clinic_triage_scale where org_id = $1", [org]))[0].minutes,
      /15/,
    );
  });

  test("on a phone nothing is out of sight", async () => {
    await section(nora, "Emergencia");
    await nora.setViewportSize({ width: 375, height: 812 });
    const fits = async (name) => {
      await shot(nora, `phone-${name}`);
      assert.ok(
        await nora.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        name,
      );
      const body = tab(nora).locator("[data-form-body]:visible");
      if (await body.count())
        assert.ok(await body.first().evaluate((box) => box.scrollWidth <= box.clientWidth), name);
    };
    await button(nora, "Registrar llegada").first().click();
    await fits("arrive");
    await tab(nora).getByLabel("Motivo").fill("Otro motivo");
    await button(nora, "Registrar llegada").click();
    await rows(nora).first().waitFor();
    await fits("board");
    await rows(nora).first().click();
    await bar(nora, "Triaje");
    await fits("form");
    await triage(nora, /Rojo/, "De inmediato");
    await rows(nora).getByText("Atender ya").waitFor();
    await bar(nora, "Abrir");
    await tab(nora).locator('[data-ui="clinic-emergency-page"]').waitFor();
    await fits("page");
  });

  test("nothing failed in the page", () => assert.deepEqual(errors, []));
});
