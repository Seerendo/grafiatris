/**
 * What does not fit is still reached: the sections of a page have a button on each side and no bar
 * of the browser, the chosen one is in sight, and the names of the menu are whole with their star.
 * Nobody here is a real person.
 *
 * Against the test stack: node --test tests/e2e/clinic-strips.e2e.mjs
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { card, findIn, launch, member, partsOn, query, signIn, until, still } from "./harness.mjs";

const SIZES = [
  [1536, 730],
  [1366, 768],
  [768, 1024],
  [390, 844],
  [360, 740],
];

describe("strips and menu", { timeout: 300_000 }, () => {
  const org = `e2etiras-${Date.now().toString(36)}`;
  const errors = [];
  let browser;
  let page;
  const tab = () => page.locator('[data-ui="module-tab"]:visible');
  const button = (name, box = tab()) => box.getByRole("button", { name, exact: true });
  const form = () => page.locator('[data-ui="clinic-care"]:visible');
  const strip = () => form().locator('[data-ui="panes"]');
  const tabs = () => strip().getByRole("tab");
  const more = () => button("Ver más secciones", strip());
  const less = () => button("Ver secciones anteriores", strip());
  const reason = () =>
    form()
      .getByRole("textbox", { name: /^Motivo/ })
      .first();
  const shot = async (name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/tiras-${name}.png` });
  };
  /** Whether a tab is whole between the two buttons. */
  const inSight = (one) =>
    one.evaluate((tab) => {
      const box = tab.closest('[role="tablist"]').parentElement.getBoundingClientRect();
      const own = tab.getBoundingClientRect();
      return own.left >= box.left - 1 && own.right <= box.right + 1;
    });
  const chosen = () => strip().locator('[aria-selected="true"]');
  const chosenInSight = (label) => until(() => inSight(chosen()), `${label} in sight`);
  const overflows = () =>
    strip().evaluate((one) => {
      const list = one.querySelector('[role="tablist"]');
      return list.offsetWidth > one.clientWidth;
    });

  before(async () => {
    await partsOn("admission", "appointments", "nursing", "care", "emergency");
    browser = await launch();
    await query("insert into app_org (id, name) values ($1, $1)", [org]);
    page = (
      await signIn(
        browser,
        await member("dora", org, ["registration", "nursing", "medicine", "director"]),
      )
    ).page;
    page.setDefaultTimeout(12_000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1536, height: 730 });
    await button("Nuevo paciente").first().click();
    const patient = page.locator('[data-ui="clinic-patient-form"]:visible');
    await patient.getByLabel("Nombres").fill("Elsa");
    await patient.getByLabel("Primer apellido").fill("Ficticia");
    await patient.getByLabel("Número").fill(card("TI1"));
    await button("Guardar", patient).click();
    await page.locator('[data-ui="clinic-patient"]:visible').waitFor();
  });
  after(async () => {
    await partsOn("admission", "appointments", "nursing", "care");
    await browser?.close();
  });

  test("the names of the menu are whole, and their star is free", async () => {
    const menu = page.locator('[data-ui="clinic-menu"]');
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      if (!(await menu.isVisible()))
        await page.getByRole("button", { name: "Menú", exact: true }).click();
      await menu.waitFor();
      for (const name of ["Calidad de emergencia", "Ajustes de emergencia"]) {
        const line = menu
          .locator('[data-ui="clinic-tree"]')
          .getByRole("button", { name, exact: true });
        await line.scrollIntoViewIfNeeded();
        const seen = await line.evaluate((one) => {
          const text = one.querySelector("span");
          const star = one.nextElementSibling;
          const at = star.getBoundingClientRect();
          const top = document.elementFromPoint(at.x + at.width / 2, at.y + at.height / 2);
          return {
            cut: text.scrollWidth > text.clientWidth || text.scrollHeight > text.clientHeight,
            over: text.getBoundingClientRect().right > at.left,
            free: star.contains(top),
          };
        });
        assert.deepEqual(seen, { cut: false, over: false, free: true }, `${name} ${width}`);
      }
      await shot(`menu-${width}`);
      // The favourite still works.
      const star = menu
        .locator('[data-ui="clinic-tree"]')
        .getByRole("button", { name: "Favorito: Ajustes de emergencia" });
      await star.click();
      assert.equal(await star.getAttribute("aria-pressed"), "true");
      await star.click();
    }
    // On a phone it is over the page: shut again.
    await page.getByRole("button", { name: "Menú", exact: true }).click();
    await page.setViewportSize({ width: 1536, height: 730 });
    await menu.waitFor();
  });

  test("all the sections are reached with the buttons, without a bar", async () => {
    await page
      .locator('[data-ui="clinic-tree"]')
      .getByRole("button", { name: "Atención médica", exact: true })
      .click();
    await button("Atender sin cita").first().click();
    await findIn(page, "Elsa");
    await form().waitFor();
    await reason().fill("Motivo inventado que no se pierde");
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await tabs().first().click();
      await chosenInSight(`first ${width}`);
      const wide = await overflows();
      await until(async () => (await more().isVisible()) === wide, `buttons ${width}`);
      assert.equal(
        await strip().evaluate((one) => {
          const box = one.querySelector('[role="tablist"]').parentElement;
          return box.offsetHeight - box.clientHeight;
        }),
        0,
        "no bar",
      );
      await shot(`start-${width}`);
      if (!wide) continue;
      await still(page);
      assert.equal(await less().isDisabled(), true);
      for (let at = 0; at < 20 && !(await more().isDisabled()); at += 1) {
        await more().click();
        await still(page);
      }
      assert.equal(await inSight(tabs().last()), true, `last ${width}`);
      assert.equal(await less().isDisabled(), false);
      // Looking for one chooses none.
      assert.equal(await tabs().first().getAttribute("aria-selected"), "true");
      await shot(`end-${width}`);
      // And it is chosen from there.
      await tabs().last().click();
      await chosenInSight(`last chosen ${width}`);
    }
    assert.ok(await overflows(), "at 360 they do not fit");
  });

  test("with the keyboard the chosen one is always in sight", async () => {
    for (const [width, height] of SIZES) {
      await page.setViewportSize({ width, height });
      await tabs().first().click();
      const count = await tabs().count();
      for (let at = 1; at <= count; at += 1) {
        await page.keyboard.press("ArrowRight");
        assert.equal(
          await tabs()
            .nth(at % count)
            .getAttribute("aria-selected"),
          "true",
        );
        await chosenInSight(`${at} ${width}`);
        assert.ok(await chosen().evaluate((one) => one === document.activeElement));
      }
      await page.keyboard.press("End");
      await chosenInSight(`end ${width}`);
    }
    // A narrower window does not leave it out.
    await page.setViewportSize({ width: 1536, height: 730 });
    await page.setViewportSize({ width: 390, height: 844 });
    await chosenInSight("after resizing");
  });

  test("what was being written is still there, and its draft is kept", async () => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await tabs().first().click();
    assert.equal(await reason().inputValue(), "Motivo inventado que no se pierde");
    await button("Guardar borrador", form()).click();
    await until(
      async () =>
        (await query("select 1 from clinic_care where org_id = $1 and status = 'draft'", [org]))
          .length === 1,
      "the draft",
    );
    assert.equal(await reason().inputValue(), "Motivo inventado que no se pierde");
  });

  test("what is missing brings its tab into sight, wherever the strip was left", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await tabs().first().click();
    const toEnd = async () => {
      await still(page);
      for (let at = 0; at < 20 && !(await more().isDisabled()); at += 1) {
        await more().click();
        await still(page);
      }
      assert.equal(await inSight(chosen()), false, "left out of sight");
    };
    for (const again of [false, true]) {
      await toEnd();
      await button("Finalizar atención", form()).click();
      // The page chooses it the first time; the second it is the one that was open.
      await until(
        async () => (await chosen().getAttribute("data-pane")) === "background",
        "the one with what is missing",
      );
      await chosenInSight(`missing, again ${again}`);
      await shot(`missing-${again ? "again" : "first"}`);
    }
    await tabs().first().click();
    assert.equal(await reason().inputValue(), "Motivo inventado que no se pierde");
  });

  test("a very low window leaves rows to choose from in the search too", async () => {
    await page.setViewportSize({ width: 512, height: 243 });
    await button("Volver", form()).click();
    const sure = page.getByRole("button", { name: "Salir sin guardar" });
    if (await sure.isVisible()) await sure.click();
    await button("Atender sin cita").first().click();
    const finder = page.getByRole("dialog");
    const row = finder.locator("tbody tr").first();
    await row.waitFor();
    await shot("finder-low");
    await row.click();
    const choose = await button("Elegir", finder).boundingBox();
    assert.ok(choose.y >= 0 && choose.y + choose.height <= 243, JSON.stringify(choose));
    await button("Cancelar", finder).click();
    await finder.waitFor({ state: "detached" });
  });

  test("a select and a field that is a list are drawn as focused, in both themes", async () => {
    await page.setViewportSize({ width: 1366, height: 768 });
    const drawn = async (field, name) => {
      const look = () =>
        field.evaluate((one) => {
          const own = one.getBoundingClientRect();
          return [getComputedStyle(one).outlineStyle, [own.x, own.y, own.width, own.height].join()];
        });
      for (const tone of ["light", "dark"]) {
        await page.evaluate((to) => (document.documentElement.dataset.tone = to), tone);
        const size = (await look())[1];
        // To the next one and back.
        await field.focus();
        await page.keyboard.press("Tab");
        await page.keyboard.press("Shift+Tab");
        assert.ok(await field.evaluate((one) => one === document.activeElement));
        assert.deepEqual(await look(), ["solid", size], `${name} ${tone}`);
        await shot(`${name}-${tone}`);
      }
      await page.evaluate(() => (document.documentElement.dataset.tone = "light"));
    };
    await page
      .locator('[data-ui="clinic-tree"]')
      .getByRole("button", { name: "Enfermería", exact: true })
      .click();
    await drawn(tab().locator("select:visible").first(), "select");
    await button("Atender sin cita").first().click();
    await drawn(tab().getByRole("combobox", { name: "Motivo de la atención" }), "pick");
  });

  test("no screen threw an error", () => assert.deepEqual(errors, []));
});
