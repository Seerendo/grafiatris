/**
 * The accounts with the page enlarged two and three times, where there is hardly any height: the
 * rows and what is done with them are reached. And where the keyboard is, always drawn, in both
 * themes. Nobody here is a real person.
 *
 * Against the test stack: node --test tests/e2e/accounts-low.e2e.mjs
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { launch, member, query, signIn, until, still } from "./harness.mjs";

const LOW = [
  [512, 243],
  [768, 365],
];

describe("accounts in little height, and the keyboard", { timeout: 300_000 }, () => {
  const errors = [];
  let browser;
  let page;
  let other;
  const tab = () => page.locator('[data-ui="module-tab"]:visible');
  const list = () => tab().locator("[data-finds]:visible");
  const row = () => list().locator("tbody tr").filter({ hasText: other.login }).first();
  const bar = () => tab().locator('[data-ui="module-bar"]');
  const button = (name, box = tab()) => box.getByRole("button", { name, exact: true });
  const shot = async (name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/bajo-${name}.png` });
  };
  /** How many rows are seen at least in part, over the bar. */
  const rowsSeen = () =>
    list().evaluate((one) => {
      const box = one.getBoundingClientRect();
      return [...one.querySelectorAll("tbody tr")].filter((row) => {
        const own = row.getBoundingClientRect();
        const top = Math.max(own.top, box.top) + 8;
        const at = document.elementFromPoint(own.left + 30, top);
        return top < box.bottom && top < own.bottom && row.contains(at);
      }).length;
    });

  before(async () => {
    browser = await launch();
    const who = await member("jefabaja");
    await query("insert into app_admin (user_id) values ($1)", [who.userId]);
    for (let at = 0; at < 30; at += 1) other = await member(`ajena${at}`);
    page = (await signIn(browser, who)).page;
    page.setDefaultTimeout(12_000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page
      .locator('[data-ui="clinic-tree"]')
      .getByRole("button", { name: "Cuentas", exact: true })
      .click();
    await row().waitFor();
  });
  after(() => browser?.close());

  test("rows and actions are reached with the wheel", async () => {
    for (const [width, height] of LOW) {
      await page.setViewportSize({ width, height });
      await list().evaluate((one) => one.scrollTo(0, 0));
      const box = await list().boundingBox();
      await page.mouse.move(box.x + 60, box.y + 40);
      await page.mouse.wheel(0, 200);
      await until(async () => (await rowsSeen()) > 0, `rows ${width}`);
      // One of somebody else, far down.
      for (
        let at = 0;
        at < 200 &&
        !(await row().evaluate((one) => {
          const own = one.getBoundingClientRect();
          return own.top > 100 && own.top + 20 < window.innerHeight;
        }));
        at += 1
      ) {
        await page.mouse.wheel(0, 60);
        await page.waitForTimeout(30);
      }
      await row().click();
      await bar().getByText(other.login).waitFor();
      assert.ok((await rowsSeen()) > 0, `rows with one chosen ${width}`);
      await shot(`chosen-${width}`);
      // Every action, with its button wholly in the window.
      const more = button("Ver más acciones", bar());
      const less = button("Ver acciones anteriores", bar());
      await still(page);
      while ((await less.count()) && !(await less.isDisabled())) {
        await less.click();
        await still(page);
      }
      for (const name of ["Restablecer la contraseña", "Dar la administración", "Desactivar"]) {
        const whole = () =>
          button(name, bar()).evaluate((one) => {
            const own = one.getBoundingClientRect();
            const line = one.parentElement.parentElement.getBoundingClientRect();
            return (
              own.left >= line.left - 1 &&
              own.right <= line.right + 1 &&
              own.top >= 0 &&
              own.bottom <= window.innerHeight
            );
          });
        for (let at = 0; at < 5 && !(await whole()); at += 1) {
          await more.click();
          await still(page);
        }
        assert.ok(await whole(), `${name} ${width}`);
      }
      await shot(`actions-${width}`);
      // It asks, over it, and is left.
      await button("Dar la administración", bar()).click();
      const sure = page.getByRole("dialog");
      const yes = await button("Dar", sure).boundingBox();
      assert.ok(yes.y + yes.height <= height, `the answer is in sight ${width}`);
      await page.keyboard.press("Escape");
      await sure.waitFor({ state: "detached" });
    }
  });

  test("and with the keyboard, the row is never under the bar", async () => {
    for (const [width, height] of LOW) {
      await page.setViewportSize({ width, height });
      await list().locator("tbody tr").first().focus();
      for (let at = 0; at < 12; at += 1) {
        await page.keyboard.press("ArrowDown");
        const seen = await page.evaluate(() => {
          const own = document.activeElement.getBoundingClientRect();
          const bar = [...document.querySelectorAll('[data-ui="module-bar"]')].find(
            (one) => one.getClientRects().length,
          );
          return { top: own.top, bar: bar ? bar.getBoundingClientRect().top : innerHeight };
        });
        assert.ok(seen.top >= 0 && seen.top + 20 < seen.bar, `${width} ${JSON.stringify(seen)}`);
      }
    }
  });

  test("the actions are reached with the keyboard too, and each is in sight", async () => {
    for (const [width, height] of LOW) {
      await page.setViewportSize({ width, height });
      // One of this file, far down: it is still the chosen one when its bar is reached.
      await row().focus();
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("ArrowDown");
      await button("Desactivar", bar()).waitFor();
      const seen = [];
      for (let at = 0; at < 40 && seen.length < 3; at += 1) {
        await page.keyboard.press("Shift+Tab");
        const now = await page.evaluate(() => {
          const one = document.activeElement;
          const line = one.closest('[data-ui="module-bar"]');
          if (!line) return null;
          const [own, box] = [
            one.getBoundingClientRect(),
            one.parentElement.parentElement.getBoundingClientRect(),
          ];
          return {
            name: one.innerText,
            whole:
              own.left >= box.left - 1 && own.right <= box.right + 1 && own.bottom <= innerHeight,
          };
        });
        if (now) seen.push(now);
      }
      assert.deepEqual(
        seen,
        ["Desactivar", "Dar la administración", "Restablecer la contraseña"].map((name) => ({
          name,
          whole: true,
        })),
        `${width}`,
      );
    }
  });

  test("with room, the bar and the table are as they were", async () => {
    await page.setViewportSize({ width: 1536, height: 729 });
    await row().click();
    assert.equal(await button("Ver más acciones", bar()).count(), 0);
    const [above, table] = [await bar().boundingBox(), await list().locator("table").boundingBox()];
    assert.ok(above.y < table.y || above.y < 200);
    assert.ok(Math.abs(above.height - 49) <= 1, `${above.height}`);
    await shot("room");
  });

  test("where the keyboard is is drawn in both themes, and moves nothing", async () => {
    await button("Nueva cuenta").click();
    const box = tab().locator('[data-ui="account-form"]');
    const name = box.getByLabel("Nombre y apellido");
    const login = box.getByLabel("Usuario");
    const look = (one) =>
      one.evaluate((field) => {
        const style = getComputedStyle(field);
        const own = field.getBoundingClientRect();
        return {
          line: style.outlineStyle === "solid" ? style.outlineWidth : "none",
          inside: Number.parseFloat(style.outlineOffset) <= -3,
          color: style.outlineColor,
          edge: style.borderColor,
          size: [own.x, own.y, own.width, own.height].join(),
        };
      });
    // With the mouse, only the caret.
    await name.click();
    assert.equal((await look(name)).line, "none");
    const seen = new Set();
    for (const tone of ["light", "dark"]) {
      await page.evaluate((to) => (document.documentElement.dataset.tone = to), tone);
      await name.click();
      const rest = await look(login);
      await page.keyboard.press("Tab");
      const on = await look(login);
      assert.equal(on.line, "2px", tone);
      assert.ok(on.inside, tone);
      assert.equal(on.size, rest.size, "it moves nothing");
      seen.add(on.color);
      // It stays while it is written in.
      await page.keyboard.type("abc");
      assert.equal((await look(login)).line, "2px");
      await shot(`focus-${tone}`);
      await login.fill("");
    }
    assert.equal(seen.size, 2, "each theme has its own");
    // What is wrong keeps its edge.
    await page.keyboard.press("Enter");
    await box.getByText("Escribe el usuario.").waitFor();
    await name.focus();
    await page.keyboard.press("Tab");
    const wrong = await look(login);
    assert.equal(wrong.line, "2px");
    assert.notEqual(wrong.edge, wrong.color);
    assert.equal(
      wrong.edge,
      await box.getByText("Escribe el usuario.").evaluate((one) => getComputedStyle(one).color),
    );
    await shot("focus-wrong");
    // The form is used in little height too.
    await page.setViewportSize({ width: 512, height: 243 });
    await login.scrollIntoViewIfNeeded();
    await shot("form-512");
    await page.setViewportSize({ width: 1536, height: 729 });
  });

  test("a search is drawn by its box", async () => {
    await button("Volver").click();
    const search = list().getByPlaceholder("Buscar cuentas");
    await search.click();
    const line = () =>
      search.evaluate((one) => [
        getComputedStyle(one.closest("[data-field]")).outlineStyle,
        getComputedStyle(one).outlineStyle,
      ]);
    assert.deepEqual(await line(), ["none", "none"]);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    assert.deepEqual(await line(), ["solid", "none"]);
    await shot("focus-search");
  });

  test("no screen threw an error", () => assert.deepEqual(errors, []));
});
