/**
 * In medicine, nursing and emergency too, what is done is done with what is in sight; and with the
 * keyboard, what is chosen is still chosen on the way to what is done with it. Nobody here is real.
 *
 * Against the test stack: node --test tests/e2e/clinic-stale-care.e2e.mjs
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { card, findIn, launch, member, partsOn, query, signIn, until } from "./harness.mjs";

const WHOLE = ["admission", "appointments", "nursing", "care"];

describe("rows of before, where patients are attended", { timeout: 300_000 }, () => {
  const org = `e2eviejoat-${Date.now().toString(36)}`;
  const errors = [];
  let browser;
  let page;
  const tab = () => page.locator('[data-ui="module-tab"]:visible');
  const section = (name) =>
    page.locator('[data-ui="clinic-tree"]').getByRole("button", { name, exact: true }).click();
  const button = (name, box = tab()) => box.getByRole("button", { name, exact: true });
  const bar = () => tab().locator('[data-ui="module-bar"]');
  const actions = () => bar().getByRole("button").count();
  const rows = () => tab().locator("tbody tr");
  const row = (who) => rows().filter({ hasText: who }).first();
  const inert = () =>
    tab()
      .locator("tbody")
      .evaluate((one) => one.inert);
  const look = (label) => tab().getByLabel("Ver", { exact: true }).selectOption({ label });
  const again = () => page.getByRole("button", { name: "Actualizar" }).first().click();
  const shot = async (name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/viejo-${name}.png` });
  };
  const pick = async (label, name) => {
    await tab().getByRole("combobox", { name: label }).click();
    await page.locator('[data-ui="pick"]').getByRole("option", { name }).first().click();
  };
  /** What is done with each thing that is asked: by what is written in it. */
  const rules = [];
  const fail = (text) => rules.push({ text, act: (route) => route.abort() });
  const hold = (text) => {
    let free;
    const gate = new Promise((resolve) => (free = resolve));
    const one = { text, ready: false, free: () => free() };
    one.act = async (route) => {
      const answer = await route.fetch();
      one.ready = true;
      await gate;
      await route.fulfill({ response: answer }).catch(() => {});
    };
    rules.push(one);
    return one;
  };
  const drop = () => rules.splice(0);
  const nobody = async (label) => {
    assert.equal(await actions(), 0, `${label}: actions`);
    assert.equal(await tab().locator('tr[aria-selected="true"]').count(), 0, `${label}: row`);
  };
  const choose = async (who) => {
    await until(async () => (await row(who).count()) > 0 && !(await inert()), who);
    await row(who).click();
    await until(async () => (await actions()) > 0, "the actions");
  };

  before(async () => {
    await partsOn(...WHOLE, "emergency");
    browser = await launch();
    await query("insert into app_org (id, name) values ($1, $1)", [org]);
    const who = await member("dora", org, ["registration", "nursing", "medicine"]);
    page = (await signIn(browser, who)).page;
    page.setDefaultTimeout(12_000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1536, height: 729 });
    await section("Pacientes");
    for (const name of ["Elsa", "Marta"]) {
      await button("Nuevo paciente").first().click();
      const box = page.locator('[data-ui="clinic-patient-form"]:visible');
      await box.getByLabel("Nombres").fill(name);
      await box.getByLabel("Primer apellido").fill("Ficticia");
      await box.getByLabel("Número").fill(card(`VA${name}`));
      await button("Guardar", box).click();
      await page.locator('[data-ui="clinic-patient"]:visible').waitFor();
      await section("Pacientes");
    }
    const now = Date.now();
    await query(
      `insert into clinic_service (id, org_id, name, code, created_at)
       values ($1, $1, 'Servicio inventado', 'INV', $2)`,
      [org, now],
    );
    await query(
      `insert into clinic_catalog (kind, id, org_id, name, code, created_at)
       values ('professional', $1, $1, 'Nadie Inventado', 'NAD', $2),
         ('contraceptive', $1 || '-c', $1, 'Inyectable', 'INY', $2)`,
      [org, now],
    );
    // Each of them waits for nursing, and for medicine.
    await query(
      `insert into clinic_appointment (id, org_id, patient_id, service_id, professional_id,
         starts_at, minutes, status, stage, reason, notes, created_at)
       select $1 || '-' || p.number || '-' || stage, $1, p.id, $1, $1, $2::bigint, 30, 'arrived',
         stage, '', '', $2::bigint
       from clinic_patient p, unnest(array['nursing', 'ready']) stage where p.org_id = $1`,
      [org, now],
    );
    await page.route("**/_serverFn/**", async (route) => {
      const asked = `${decodeURIComponent(route.request().url())} ${route.request().postData() ?? ""}`;
      const one = rules.find(({ text }) => asked.includes(text));
      if (one) await one.act(route);
      else await route.continue();
    });
    for (const name of ["Elsa", "Marta"]) {
      // One that is not finished, of medicine, and one that is, of nursing.
      await section("Atención médica");
      await button("Atender sin cita").first().click();
      await findIn(page, name);
      await button("Guardar borrador").click();
      await button("Volver").first().click();
      await section("Enfermería");
      await button("Atender sin cita").first().click();
      await pick("Motivo de la atención", "Entrega de anticonceptivos");
      await tab().locator('[data-ui="clinic-find"]').click();
      await findIn(page, name);
      await tab()
        .locator('[data-ui="panes"]')
        .getByRole("tab", { name: "Anticonceptivos" })
        .click();
      await pick("Método", "Inyectable");
      await button("Finalizar atención").click();
      await button("Atender sin cita").first().waitFor();
    }
  });
  after(async () => {
    drop();
    await page?.unrouteAll({ behavior: "ignoreErrors" });
    await partsOn(...WHOLE);
    await browser?.close();
  });

  for (const [name, other] of [
    ["Atención médica", "Sin terminar"],
    ["Enfermería", "Atendidos"],
  ]) {
    const search = () => tab().getByPlaceholder("Buscar paciente");
    const only = (who) =>
      until(
        async () => (await rows().count()) === 1 && (await row(who).count()) === 1,
        `only ${who}`,
      );

    test(`${name}: another search lets go, and a late or failed one brings nothing back`, async () => {
      await section(name);
      await look(other);
      await choose("Elsa");
      const first = hold("elsa");
      await search().fill("elsa");
      await nobody("asked");
      await until(() => first.ready, "asked for");
      assert.equal(await inert(), true);
      const box = await row("Elsa").boundingBox();
      await page.mouse.dblclick(box.x + 40, box.y + box.height / 2);
      await nobody("pointed at");
      await shot(`${name === "Enfermería" ? "nursing" : "care"}-waiting`);
      await search().fill("marta");
      first.free();
      await only("Marta");
      await nobody("late");
      assert.equal(await inert(), false);
      await choose("Marta");
      drop();
      fail("elsa");
      await search().fill("elsa");
      await tab().locator('[data-ui="not-read"]').waitFor();
      await nobody("failed");
      assert.equal(await rows().count(), 0);
      drop();
      await button("Reintentar").click();
      await only("Elsa");
      await nobody("recovered");
      await search().fill("");
      await until(async () => (await rows().count()) === 2, "both");
      await nobody("both");
    });

    test(`${name}: who waits is read again before anything is done with them`, async () => {
      await look("En espera");
      await choose("Elsa");
      // The same again keeps the one that is there.
      await again();
      await page.waitForTimeout(600);
      assert.ok((await actions()) > 0, "still chosen");
      await look(other);
      await nobody("the other list");
      await until(async () => (await rows().count()) === 2 && !(await inert()), "the other list");
      const back = hold(org);
      await look("En espera");
      await until(() => back.ready, "asked for");
      assert.equal(await inert(), true);
      await nobody("coming back");
      back.free();
      drop();
      await choose("Marta");
      fail(org);
      await again();
      await tab().locator('[data-ui="not-read"]').waitFor();
      await nobody("failed");
      drop();
      await button("Reintentar").click();
      await row("Elsa").waitFor();
      await nobody("recovered");
    });
  }

  test("Emergencia: who just came is chosen, and is let go when it cannot be read", async () => {
    await section("Emergencia");
    for (const who of ["Chaqueta roja", "Gorra azul"]) {
      await button("Registrar llegada").first().click();
      await tab().getByLabel("Cómo reconocerle").fill(who);
      await button("Registrar llegada").click();
      await bar().getByText(who).waitFor();
    }
    await again();
    await page.waitForTimeout(600);
    await bar().getByText("Gorra azul").waitFor();
    fail(org);
    await again();
    await tab().locator('[data-ui="not-read"]').waitFor();
    await nobody("failed");
    // Nor are they counted.
    assert.equal(await tab().locator('[data-ui="clinic-emergency-count"]').innerText(), "");
    drop();
    await button("Reintentar").click();
    await row("Gorra azul").waitFor();
    await nobody("recovered");
  });

  test("Emergencia: coming back from who left, nobody is attended until it is read", async () => {
    await choose("Chaqueta roja");
    await look("Egresos");
    await nobody("who left");
    await tab().getByText("Todavía no hay egresos.").waitFor();
    const back = hold(org);
    await look("En emergencia");
    await nobody("coming back");
    await until(() => back.ready, "asked for");
    // Away again: what was on its way is not for this list.
    await look("Egresos");
    back.free();
    drop();
    await tab().getByText("Todavía no hay egresos.").waitFor();
    await page.waitForTimeout(400);
    assert.equal(await rows().count(), 0);
    await look("En emergencia");
    await row("Chaqueta roja").waitFor();
    await nobody("back");
  });

  test("with the keyboard, what is chosen is still chosen in its bar", async () => {
    await section("Pacientes");
    await until(async () => (await rows().count()) === 2, "both");
    const names = await rows().allInnerTexts();
    const last = names[1].includes("Elsa") ? "Elsa" : "Marta";
    await rows().first().focus();
    await page.keyboard.press("ArrowDown");
    await bar().getByText(last).waitFor();
    const inBar = () =>
      page.evaluate(() => Boolean(document.activeElement.closest('[data-ui="module-bar"]')));
    for (let at = 0; at < 20 && !(await inBar()); at += 1) await page.keyboard.press("Shift+Tab");
    assert.ok(await inBar(), "in the bar");
    await bar().getByText(last).waitFor();
    // And back in the rows, in the same one.
    const inRows = () =>
      page.evaluate(() => document.activeElement.closest("tr[data-row]")?.innerText ?? "");
    for (let at = 0; at < 20 && !(await inRows()); at += 1) await page.keyboard.press("Tab");
    assert.ok((await inRows()).includes(last), "the same row");
    assert.equal(await tab().locator('tr[tabindex="0"]').count(), 1);
    // Let go, going out and coming back is still there.
    await page.keyboard.press("Escape");
    await nobody("let go");
    await page.keyboard.press("Shift+Tab");
    assert.equal(await inRows(), "", "out of the rows at once");
    await page.keyboard.press("Tab");
    assert.ok((await inRows()).includes(last), "where it was");
    // And what it says is what it does.
    for (let at = 0; at < 20 && !(await inBar()); at += 1) await page.keyboard.press("Shift+Tab");
    await button("Abrir", bar()).focus();
    await page.keyboard.press("Enter");
    await page
      .locator('[data-ui="clinic-patient"]:visible')
      .getByText(`${last} Ficticia`)
      .first()
      .waitFor();
  });

  test("no screen threw an error", () => assert.deepEqual(errors, []));
});
