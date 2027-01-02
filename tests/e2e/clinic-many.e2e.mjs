/**
 * Choosing a patient among hundreds: a window over the form, which stays as long as it was. The
 * same for any other list that is long. Nobody here is a real person.
 *
 * Against the test stack: node --test tests/e2e/clinic-many.e2e.mjs
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { card, findIn, launch, member, partsOn, query, signIn, until } from "./harness.mjs";

const MANY = 400;
describe("clinic with many patients", { timeout: 600_000 }, () => {
  const org = `e2emuchos-${Date.now().toString(36)}`;
  const errors = [];
  let browser;
  let page;
  const tab = () => page.locator('[data-ui="module-tab"]:visible');
  const section = (name) =>
    page.locator('[data-ui="clinic-tree"]').getByRole("button", { name, exact: true }).click();
  const button = (name, box = tab()) => box.getByRole("button", { name, exact: true });
  const finder = () => page.getByRole("dialog", { name: "Buscar paciente" });
  const rows = () => finder().locator("tbody tr");
  const form = () => page.locator('[data-ui="clinic-emergency-arrive"]:visible');
  /** How long the form is, with all that it has. */
  const long = () =>
    form()
      .locator("[data-form-body]")
      .evaluate((one) => one.scrollHeight);
  const shot = async (name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/muchos-${name}.png` });
  };

  before(async () => {
    await partsOn("admission", "appointments", "nursing", "care", "emergency");
    browser = await launch();
    await query("insert into app_org (id, name) values ($1, $1)", [org]);
    page = (
      await signIn(
        browser,
        await member("ada", org, ["registration", "nursing", "medicine", "director"]),
      )
    ).page;
    page.setDefaultTimeout(15_000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1280, height: 860 });
  });
  after(async () => {
    await partsOn("admission", "appointments", "nursing", "care");
    await browser?.close();
  });

  test("hundreds of them are registered", async () => {
    await button("Nuevo paciente").first().click();
    const box = page.locator('[data-ui="clinic-patient-form"]:visible');
    const first = card("first");
    await box.getByLabel("Nombres").fill("Persona Primera");
    await box.getByLabel("Primer apellido").fill("Inventada");
    await box.getByLabel("Número").fill(first);
    const sent = page.waitForRequest((one) => (one.postData() ?? "").includes("Persona Primera"));
    await button("Guardar", box).click();
    const request = await sent;
    await page.locator('[data-ui="clinic-patient"]:visible').waitFor();
    // The same that the form sends, with another name, document and id each time.
    const text = request.postData();
    const id = /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(text)[0];
    const bodies = Array.from({ length: MANY }, (_, at) =>
      text
        .replaceAll(id, randomUUID())
        .replaceAll("Persona Primera", `Persona Numero${at}`)
        .replaceAll(first, card(`many${at}`)),
    );
    const { "content-length": _, ...headers } = request.headers();
    const failed = await page.evaluate(
      async ({ url, headers, bodies }) => {
        let failed = 0;
        for (const body of bodies) {
          const answer = await fetch(url, { method: "POST", headers, body });
          if (!answer.ok) failed += 1;
        }
        return failed;
      },
      { url: request.url(), headers, bodies },
    );
    assert.equal(failed, 0);
    const [{ count }] = await query(
      "select count(*)::int as count from clinic_patient where org_id = $1",
      [org],
    );
    assert.ok(count > MANY * 0.95, `${count}`);
  });

  test("the form is as long as it was, and the window has them by pages", async () => {
    await section("Emergencia");
    await button("Registrar llegada").first().click();
    const before = await long();
    assert.equal(await form().locator("li, tbody tr").count(), 0);
    await shot("field");
    await form().locator('[data-ui="clinic-find"]').click();
    await rows().first().waitFor();
    assert.equal(await rows().count(), 50);
    assert.equal(await long(), before);
    await shot("window");
    const first = await rows().first().getAttribute("data-row");
    await button("Siguiente", finder()).click();
    await until(
      async () => (await rows().first().getAttribute("data-row")) !== first,
      "another page",
    );
    await finder().getByText("Página 2").waitFor();
  });

  test("found by writing, and taken with the keyboard alone", async () => {
    const search = finder().getByPlaceholder("Buscar paciente");
    await search.fill("numero237");
    await until(async () => (await rows().count()) === 1, "the one that was looked for");
    // It goes back to the first page.
    assert.equal(await button("Elegir", finder()).isDisabled(), true);
    await search.press("Enter");
    await until(async () => !(await button("Elegir", finder()).isDisabled()), "in sight");
    await shot("found");
    await page.keyboard.press("Enter");
    await finder().waitFor({ state: "detached" });
    const chosen = form().locator('[data-ui="clinic-chosen"]');
    await chosen.getByText("Persona Numero237 Inventada").waitFor();
    // Cambiar looks for another, and who was chosen stays until then.
    await button("Cambiar", chosen).click();
    await rows().first().waitFor();
    await page.keyboard.press("Escape");
    await finder().waitFor({ state: "detached" });
    await chosen.getByText("Persona Numero237 Inventada").waitFor();
    await button("Cambiar", chosen).click();
    await finder().getByPlaceholder("Buscar paciente").fill("numero12");
    await until(async () => (await rows().count()) === 11, "those that begin so");
    await rows().filter({ hasText: "Numero120" }).click();
    await button("Elegir", finder()).click();
    await chosen.getByText("Persona Numero120 Inventada").waitFor();
    await button("Quitar", chosen).click();
    await form().locator('[data-ui="clinic-find"]').waitFor();
  });

  test("on a phone it is a card each, and nothing is wider than the screen", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await form().locator('[data-ui="clinic-find"]').click();
    await finder().getByPlaceholder("Buscar paciente").fill("");
    await until(async () => (await rows().count()) === 50, "all of them");
    await shot("phone");
    const box = await finder().boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 844);
    assert.ok(await finder().evaluate((one) => one.scrollWidth <= one.clientWidth));
    const choose = await button("Elegir", finder()).boundingBox();
    assert.ok(choose.y + choose.height <= 844, "the button is in sight");
    await findIn(page, "Persona");
    await button("Volver", form()).click();
    await page.getByRole("button", { name: "Salir sin guardar" }).click();
    await page.setViewportSize({ width: 1280, height: 860 });
  });

  test("another long list is looked for in a window too", async () => {
    await section("Pacientes");
    await button("Nuevo paciente").first().click();
    const box = page.locator('[data-ui="clinic-patient-form"]:visible');
    await box
      .locator('[data-ui="panes"]')
      .getByRole("tab", { name: "Datos de nacimiento", exact: true })
      .click();
    const country = box.getByRole("combobox").first();
    const label = await country.evaluate((one) => one.labels[0].textContent.replace("*", ""));
    await country.click();
    await page.getByRole("button", { name: "Buscar en una ventana" }).waitFor();
    await shot("pick");
    await page.keyboard.press("F2");
    const list = page.getByRole("dialog", { name: label });
    await list.locator("tbody tr").nth(10).waitFor();
    await shot("pick-window");
    const wanted = await list.locator("tbody tr td").first().innerText();
    await list.getByPlaceholder("Buscar…").fill(wanted);
    await list.locator("tbody tr").first().dblclick();
    await list.waitFor({ state: "detached" });
    assert.ok((await country.inputValue()).length > 0);
  });

  test("no screen threw an error", () => assert.deepEqual(errors, []));
});
