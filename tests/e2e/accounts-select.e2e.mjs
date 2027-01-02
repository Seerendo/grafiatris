/**
 * The account that is chosen: out of what is searched it is let go and does not come back alone, and
 * it is turned off only after saying yes, once. Nobody here is a real person.
 *
 * Against the test stack: node --test tests/e2e/accounts-select.e2e.mjs
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { launch, member, query, signIn, until } from "./harness.mjs";

describe("accounts, the one that is chosen", { timeout: 200_000 }, () => {
  const NAME = "Elsa Ficticia Apagada";
  const errors = [];
  const sent = [];
  let browser;
  let page;
  let boss;
  let other;
  const tab = () => page.locator('[data-ui="module-tab"]:visible');
  const button = (name, box = tab()) => box.getByRole("button", { name, exact: true });
  const bar = () => tab().locator('[data-ui="module-bar"]');
  const help = () => tab().locator('[data-ui="accounts-help"]');
  const search = () => tab().getByPlaceholder("Buscar cuentas");
  const row = () => tab().locator("tbody tr").filter({ hasText: other.login });
  const chosen = () => tab().locator('tbody tr[aria-selected="true"]');
  const sure = () => page.getByRole("dialog", { name: `¿Desactivar la cuenta de ${other.login}?` });
  const active = async () =>
    (await query("select active from app_person where user_id = $1", [other.userId]))[0].active;
  const focused = (one) => one.evaluate((now) => now === document.activeElement);
  const shot = async (name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/elegida-${name}.png` });
  };
  const nothing = async () => {
    await help().getByText("Selecciona una fila").waitFor();
    assert.equal(await chosen().count(), 0);
    for (const name of ["Restablecer la contraseña", "Dar la administración", "Desactivar"])
      assert.equal(await button(name, bar()).count(), 0, name);
  };

  before(async () => {
    browser = await launch();
    boss = await member("jefaelige");
    await query("insert into app_admin (user_id) values ($1)", [boss.userId]);
    other = await member("apagada");
    await query(`update "user" set name = $2 where id = $1`, [other.userId, NAME]);
    page = (await signIn(browser, boss)).page;
    page.setDefaultTimeout(12_000);
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (one) => {
      if (one.method() === "POST" && (one.postData() ?? "").includes(other.userId))
        sent.push(one.url());
    });
    await page.setViewportSize({ width: 1536, height: 729 });
    await page
      .locator('[data-ui="clinic-tree"]')
      .getByRole("button", { name: "Cuentas", exact: true })
      .click();
    await row().waitFor();
  });
  after(() => browser?.close());

  test("out of the search it is let go, and has to be chosen again", async () => {
    await nothing();
    await shot("help");
    await row().click();
    await button("Desactivar", bar()).waitFor();
    await shot("chosen");
    await search().fill("zzzzzz");
    await tab().getByText("Ninguna cuenta coincide con la búsqueda.").waitFor();
    await nothing();
    await button("Limpiar filtros").click();
    await row().waitFor();
    await nothing();
    await row().click();
    await button("Desactivar", bar()).waitFor();
    // One that still has it leaves it chosen.
    await search().fill(other.login);
    await until(async () => (await tab().locator("tbody tr").count()) === 1, "only that one");
    assert.equal(await chosen().count(), 1);
    await search().fill("");
  });

  test("it is let go with Escape or with the help, also with the keyboard", async () => {
    await row().click();
    await page.keyboard.press("Escape");
    await nothing();
    await row().click();
    await button("quita la selección", help()).click();
    await nothing();
    await row().click();
    await button("quita la selección", help()).focus();
    await page.keyboard.press("Enter");
    await nothing();
  });

  test("turning it off looks like no other, and leaving the question sends nothing", async () => {
    await row().click();
    const color = (name) =>
      button(name, bar()).evaluate((one) => {
        const style = getComputedStyle(one);
        return [style.color, style.borderColor, one.querySelectorAll("svg").length];
      });
    const [off, admin] = [await color("Desactivar"), await color("Dar la administración")];
    for (const at of [0, 1, 2]) assert.notEqual(off[at], admin[at]);

    const open = async () => {
      await button("Desactivar", bar()).click();
      await sure().getByText(`${NAME} (usuario ${other.login})`).waitFor();
      assert.ok(await focused(button("Cancelar", sure())), "it begins in Cancelar");
    };
    await open();
    await shot("sure");
    await page.keyboard.press("Enter");
    await sure().waitFor({ state: "detached" });
    await open();
    await page.keyboard.press("Escape");
    await sure().waitFor({ state: "detached" });
    await open();
    await button("Cancelar", sure()).click();
    await sure().waitFor({ state: "detached" });
    await page.waitForTimeout(300);
    assert.deepEqual(sent, []);
    assert.equal(await active(), true);
    // It is still the chosen one.
    assert.equal(await chosen().count(), 1);
  });

  test("saying yes sends it once, and it is turned on without asking", async () => {
    await button("Desactivar", bar()).click();
    await button("Desactivar", sure()).dblclick();
    await sure().waitFor({ state: "detached" });
    await button("Activar", bar()).waitFor();
    assert.equal(sent.length, 1);
    assert.equal(await active(), false);
    await row().getByText("Desactivada").waitFor();
    await shot("off");
    await button("Activar", bar()).click();
    await button("Desactivar", bar()).waitFor();
    assert.equal(sent.length, 2);
    assert.equal(await active(), true);
  });

  test("on a phone and in little height the question and the help are whole", async () => {
    for (const [width, height] of [
      [390, 844],
      [512, 243],
    ]) {
      await page.setViewportSize({ width, height });
      await search().fill(other.login);
      await row().click();
      await help().scrollIntoViewIfNeeded();
      assert.ok(await help().evaluate((one) => one.scrollWidth <= one.clientWidth));
      await shot(`chosen-${width}`);
      await button("Desactivar", bar()).click();
      const text = sure().getByText(NAME);
      await text.scrollIntoViewIfNeeded();
      assert.ok(await text.evaluate((one) => one.scrollWidth <= one.clientWidth));
      await shot(`sure-${width}`);
      const cancel = button("Cancelar", sure());
      await cancel.click();
      await sure().waitFor({ state: "detached" });
    }
    assert.equal(sent.length, 2);
  });

  test("no screen threw an error", () => assert.deepEqual(errors, []));
});
