/**
 * What is said where there is nothing yet: a quarter without arrivals sends nobody to a figure that
 * is not there, and the studies have no empty strips, nor anything that may not be done. Nobody here
 * is a real person.
 *
 * Against the test stack: node --test tests/e2e/clinic-empty.e2e.mjs
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { launch, member, partsOn, query, signIn } from "./harness.mjs";

describe("nothing yet", { timeout: 200_000 }, () => {
  const org = `e2evacio-${Date.now().toString(36)}`;
  const errors = [];
  let browser;
  let dora;
  const tab = (page) => page.locator('[data-ui="module-tab"]:visible');
  const button = (page, name) => tab(page).getByRole("button", { name, exact: true });
  const section = (page, name) =>
    page.locator('[data-ui="clinic-tree"]').getByRole("button", { name, exact: true }).click();
  const shot = async (page, name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/vacio-${name}.png` });
  };
  const enter = async (name, roles) => {
    const { page } = await signIn(browser, await member(name, org, roles));
    page.setDefaultTimeout(12_000);
    page.on("pageerror", (error) => errors.push(error.message));
    return page;
  };
  const quality = () => tab(dora).locator('[data-ui="clinic-emergency-quality"]');
  const none = () => quality().locator('[data-ui="clinic-emergency-none"]');
  const waits = () => quality().locator('[data-ui="clinic-emergency-waits"]');
  /** Read again, with what was changed behind it. */
  const again = async () => {
    await dora.reload();
    await section(dora, "Calidad de emergencia");
    await quality().getByText("Revisión de triajes").waitFor();
  };
  const fits = async (page) =>
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));

  before(async () => {
    await partsOn("admission", "appointments", "nursing", "care", "emergency");
    browser = await launch();
    await query("insert into app_org (id, name) values ($1, $1)", [org]);
    dora = await enter("dora", ["nursing", "director"]);
  });
  after(async () => {
    await partsOn("admission", "appointments", "nursing", "care");
    await browser?.close();
  });

  test("a quarter without arrivals says so, and gives no figure to look at", async () => {
    await section(dora, "Calidad de emergencia");
    await none().getByText("sin llegadas a emergencia").waitFor();
    await none().getByText("El trimestre sigue en curso").waitFor();
    assert.equal(await waits().count(), 0);
    assert.ok(!/mediana|—/.test(await quality().innerText()));
    await quality().getByText("En este periodo no hay triajes que revisar.").waitFor();
    await shot(dora, "quality");
    // One that is over says it in another way, with its days.
    await quality().getByLabel("Periodo").selectOption("1");
    await none().getByText("Sin llegadas no hay tiempos").waitFor();
    await none()
      .getByText(/Del 1 de .* al 3[01] de /)
      .waitFor();
    await dora.setViewportSize({ width: 375, height: 740 });
    await fits(dora);
    await shot(dora, "quality-375");
    await dora.setViewportSize({ width: 1280, height: 860 });
  });

  test("the median is only mentioned when there is one", async () => {
    await section(dora, "Emergencia");
    await button(dora, "Registrar llegada").first().click();
    await tab(dora).getByLabel("Cómo reconocerle").fill("Chaqueta inventada");
    await button(dora, "Registrar llegada").click();
    await tab(dora).getByText("Sin identificar: Chaqueta inventada", { exact: true }).waitFor();
    // Somebody red who still waits.
    await query(
      `update clinic_emergency set level = 1, triages = 1, first_triage_at = arrived_at,
         triaged_at = arrived_at where org_id = $1`,
      [org],
    );
    await again();
    assert.equal(await none().count(), 0);
    const red = waits().locator("li").nth(1);
    await red.getByText("De inmediato: nadie atendido todavía").waitFor();
    assert.equal(await quality().getByText("mira la mediana").count(), 0);
    await shot(dora, "quality-waiting");
    await query(
      `update clinic_emergency set status = 'care', care_at = arrived_at + 120000
       where org_id = $1`,
      [org],
    );
    await again();
    await red.getByText("De inmediato: mira la mediana").waitFor();
    assert.match(await red.innerText(), /2 min/);
    await shot(dora, "quality-seen");
  });

  test("whoever only reviews studies has no strip, no selection and nothing to press", async () => {
    const pia = await enter("pia", ["privacy"]);
    await section(pia, "Estudios");
    const said = tab(pia).locator('[data-ui="clinic-no-studies"]');
    await said.getByText("Todavía no hay estudios.").waitFor();
    await said.getByText("verás aquí quién lo pidió").waitFor();
    assert.equal(await tab(pia).locator('[data-ui="module-bar"]').isVisible(), false);
    assert.equal(await tab(pia).locator("[data-list-tools]:visible").count(), 0);
    assert.equal(await tab(pia).getByRole("button").count(), 0);
    await shot(pia, "studies");
    await pia.setViewportSize({ width: 375, height: 740 });
    await fits(pia);
    await shot(pia, "studies-375");
  });

  test("whoever may ask for one still can", async () => {
    const ines = await enter("ines", ["research"]);
    const said = tab(ines).locator('[data-ui="clinic-no-studies"]');
    await said.getByText("Aquí verás los que pidas").waitFor();
    assert.equal(await tab(ines).locator('[data-ui="module-bar"]').isVisible(), false);
    await shot(ines, "studies-asks");
    await button(ines, "Nuevo estudio").click();
    await button(ines, "Pedir los datos").waitFor();
  });

  test("the reasons and what was received say what is missing, each in its own way", async () => {
    await partsOn("admission", "appointments", "nursing", "care", "emergency", "exchange");
    const pia = await enter("piados", ["privacy", "registration"]);
    await section(pia, "Motivos de acceso");
    const reasons = tab(pia).locator('[data-ui="clinic-no-reasons"]');
    await reasons.getByText("No hay accesos por revisar.").waitFor();
    const bar = tab(pia).locator('[data-ui="module-bar"]');
    assert.equal(await bar.isVisible(), false);
    await shot(pia, "reasons");
    await tab(pia).getByRole("combobox", { name: "Ver" }).selectOption("reviewed");
    await reasons.getByText("Todavía no se ha revisado ningún acceso.").waitFor();
    assert.equal(await bar.isVisible(), false);
    await shot(pia, "reasons-reviewed");
    await section(pia, "Recibidos");
    await tab(pia).getByText("No hay historias recibidas por revisar.").waitFor();
    assert.equal(await bar.isVisible(), false);
    await shot(pia, "received");
  });

  test("the dates of the appointments say what they are of", async () => {
    const ada = await enter("ada", ["registration"]);
    await section(ada, "Citas");
    const dates = tab(ada).getByRole("combobox", { name: "Fecha", exact: true });
    await tab(ada).getByText("Todavía no hay citas.").waitFor();
    for (const [width, height] of [
      [1536, 729],
      [375, 740],
    ]) {
      await ada.setViewportSize({ width, height });
      assert.equal(
        await dates.evaluate((one) => one.selectedOptions[0].textContent),
        "Todas las fechas",
      );
      // Whole, and not cut by its arrow.
      assert.ok(await dates.evaluate((one) => one.scrollWidth <= one.clientWidth), `${width}`);
      await shot(ada, `dates-${width}`);
    }
  });

  test("the choice of columns has its actions in sight, however low the window is", async () => {
    const ada = await enter("adados", ["registration"]);
    await section(ada, "Citas");
    const dialog = ada.getByRole("dialog", { name: "Columnas" });
    const whole = async (one, height, what) => {
      const box = await one.boundingBox();
      assert.ok(box && box.y >= 0 && box.y + box.height <= height, `${what} ${height}`);
    };
    for (const [width, height] of [
      [1536, 729],
      [768, 365],
      [512, 243],
      [375, 740],
    ]) {
      await ada.setViewportSize({ width, height });
      await tab(ada).getByRole("button", { name: "Columnas" }).click();
      const last = dialog.locator("li").last();
      assert.equal(await dialog.locator("li").count(), 13);
      const inSight = async () => {
        for (const name of ["Cerrar", "Restablecer", "Listo"])
          await whole(dialog.getByRole("button", { name, exact: true }), height, name);
      };
      await inSight();
      await shot(ada, `columns-${width}`);
      // The last one is reached with the wheel, and the actions have not moved.
      const body = await dialog.locator('[data-ui="dialog-body"]').boundingBox();
      await ada.mouse.move(body.x + 40, body.y + body.height / 2);
      await ada.mouse.wheel(0, 2_000);
      await ada.waitForTimeout(150);
      const end = await last.boundingBox();
      assert.ok(end.y + end.height <= body.y + body.height + 1, `the last ${width}`);
      await inSight();
      await ada.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
      await tab(ada).getByRole("button", { name: "Columnas" }).click();
      await dialog.getByRole("button", { name: "Cerrar", exact: true }).click();
      await dialog.waitFor({ state: "detached" });
    }
  });

  test("no screen threw an error", async () => {
    assert.deepEqual(errors, []);
  });
});
