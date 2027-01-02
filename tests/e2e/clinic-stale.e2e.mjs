/**
 * What is done is done with what is in sight: when something else is asked for, or cannot be read,
 * the one that was chosen and the rows of before are nobody's, and a late answer does not bring them
 * back. Nobody here is a real person.
 *
 * Against the test stack: node --test tests/e2e/clinic-stale.e2e.mjs
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { card, launch, member, partsOn, query, signIn, until } from "./harness.mjs";

const LISTS = [
  ["Pacientes", "clinic-patients", "Buscar paciente"],
  ["Personas", "clinic-persons", "Buscar persona"],
  ["Citas", "clinic-appointments", "Buscar paciente"],
];

describe("rows and selections of before", { timeout: 300_000 }, () => {
  const org = `e2eviejo-${Date.now().toString(36)}`;
  const errors = [];
  let browser;
  let page;
  const tab = () => page.locator('[data-ui="module-tab"]:visible');
  const section = (name) =>
    page.locator('[data-ui="clinic-tree"]').getByRole("button", { name, exact: true }).click();
  const button = (name, box = tab()) => box.getByRole("button", { name, exact: true });
  const bar = () => tab().locator('[data-ui="module-bar"]');
  const shot = async (name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/viejo-${name}.png` });
  };
  /** What is done with each thing that is asked: by what is written in it. */
  const rules = [];
  const rule = (text, act) => {
    const one = { text, act, met: 0 };
    rules.push(one);
    return one;
  };
  const fail = (text) => rule(text, (route) => route.abort());
  /** Asked for, and its answer kept until it is let go. */
  const hold = (text) => {
    let free;
    const gate = new Promise((resolve) => (free = resolve));
    const one = rule(text, async (route) => {
      const answer = await route.fetch();
      one.ready = true;
      await gate;
      await route.fulfill({ response: answer }).catch(() => {});
    });
    one.free = () => free();
    return one;
  };
  const drop = () => rules.splice(0);
  const nobody = async (label) => {
    assert.equal(await button("Abrir").count(), 0, `${label}: Abrir`);
    assert.equal(await button("Ver ficha").count(), 0, `${label}: Ver ficha`);
    assert.equal(await button("Dar cita").count(), 0, `${label}: Dar cita`);
    assert.equal(await tab().locator('tr[aria-selected="true"]').count(), 0, `${label}: row`);
  };

  before(async () => {
    await partsOn("admission", "appointments", "nursing", "care");
    browser = await launch();
    await query("insert into app_org (id, name) values ($1, $1)", [org]);
    page = (await signIn(browser, await member("ada", org, ["registration", "director"]))).page;
    page.setDefaultTimeout(12_000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1536, height: 729 });
    await section("Pacientes");
    for (const name of ["Elsa", "Marta"]) {
      await button("Nuevo paciente").first().click();
      const box = page.locator('[data-ui="clinic-patient-form"]:visible');
      await box.getByLabel("Nombres").fill(name);
      await box.getByLabel("Primer apellido").fill("Ficticia");
      await box.getByLabel("Número").fill(card(`VI${name}`));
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
       values ('professional', $1, $1, 'Nadie Inventado', 'NAD', $2)`,
      [org, now],
    );
    // More than a page of them.
    await query(
      `insert into clinic_appointment (id, org_id, patient_id, service_id, professional_id,
         starts_at, minutes, status, stage, reason, notes, created_at)
       select $1 || '-' || p.number || '-' || n, $1, p.id, $1, $1,
         $2::bigint + 86400000::bigint * (40 + n * 2 + p.number), 30, 'booked', null, '', '',
         $2::bigint
       from clinic_patient p, generate_series(1, 35) n where p.org_id = $1`,
      [org, now],
    );
    await page.route("**/_serverFn/**", async (route) => {
      const asked = `${decodeURIComponent(route.request().url())} ${route.request().postData() ?? ""}`;
      const one = rules.find(({ text }) => asked.includes(text));
      if (!one) return route.continue();
      one.met += 1;
      await one.act(route);
    });
  });
  after(async () => {
    drop();
    await page?.unrouteAll({ behavior: "ignoreErrors" });
    await browser?.close();
  });

  for (const [name, table, looks] of LISTS) {
    const search = () => tab().getByPlaceholder(looks);
    const rows = () => tab().locator(`[data-ui="${table}"] tbody tr`);
    const body = () => tab().locator(`[data-ui="${table}"] tbody`);
    const inert = () => body().evaluate((one) => one.inert);
    const choose = async () => {
      await rows().filter({ hasText: "Elsa" }).first().click();
      await button("Abrir", bar()).waitFor();
    };
    /** Only the ones of somebody, and of what is asked now. */
    const only = (who) =>
      until(
        async () =>
          (await rows().count()) > 0 &&
          (await rows().filter({ hasText: who }).count()) === (await rows().count()) &&
          !(await inert()),
        `only ${who}`,
      );
    const all = async () => {
      drop();
      await search().fill("");
      await until(
        async () => (await rows().filter({ hasText: "Elsa" }).count()) > 0 && !(await inert()),
        "all of them",
      );
    };

    test(`${name}: when it cannot be read, nothing is chosen, nor after it is read again`, async () => {
      await section(name);
      await all();
      await choose();
      fail("marta");
      await search().fill("marta");
      // At once, and not when it fails.
      await nobody("asked");
      await tab().locator('[data-ui="not-read"]').waitFor();
      await nobody("failed");
      assert.equal(await bar().isVisible(), false);
      assert.equal(await rows().count(), 0);
      await shot(`${table}-failed`);
      drop();
      await button("Reintentar").click();
      await only("Marta");
      await nobody("read again");
      await search().fill("");
      await until(async () => (await rows().filter({ hasText: "Elsa" }).count()) > 0, "all");
      await nobody("all again");
    });

    test(`${name}: while it comes, the rows of before do nothing`, async () => {
      await all();
      await choose();
      const late = hold("marta");
      await search().fill("marta");
      await nobody("waiting");
      await until(() => late.ready, "asked for");
      assert.equal(await inert(), true);
      const box = await rows().filter({ hasText: "Elsa" }).first().boundingBox();
      await page.mouse.click(box.x + 40, box.y + box.height / 2);
      await page.mouse.dblclick(box.x + 40, box.y + box.height / 2);
      await nobody("pointed at");
      await shot(`${table}-waiting`);
      late.free();
      await only("Marta");
      await nobody("come");
      assert.ok(await rows().first().isVisible(), "still in the list");
    });

    test(`${name}: an answer that comes late brings nothing back`, async () => {
      await all();
      await choose();
      const late = hold("elsa");
      await search().fill("elsa");
      await until(() => late.ready, "asked for");
      await search().fill("marta");
      // While the new one still waits to be asked.
      late.free();
      for (let at = 0; at < 12; at += 1) {
        await nobody("late");
        const wrong = await body().evaluateAll((all) =>
          all.some((one) => !one.inert && one.textContent.includes("Elsa")),
        );
        assert.equal(wrong, false, "rows of before, as if they were of now");
        await page.waitForTimeout(40);
      }
      await only("Marta");
      // There and back: it has to be chosen again.
      await all();
      await choose();
      await search().fill("marta");
      await search().fill("");
      await nobody("there and back");
    });

    test(`${name}: reading the same again keeps the one that is there`, async () => {
      await all();
      await choose();
      const again = rule(org, (route) => route.continue());
      await page.getByRole("button", { name: "Actualizar" }).first().click();
      await until(() => again.met > 0, "read again");
      await page.waitForTimeout(500);
      await button("Abrir", bar()).waitFor();
      assert.equal(await tab().locator('tr[aria-selected="true"]').count(), 1);
      // And if that fails, it is of something nobody knows any more.
      drop();
      fail(org);
      await page.getByRole("button", { name: "Actualizar" }).first().click();
      await tab().locator('[data-ui="not-read"]').waitFor();
      await nobody("failed again");
      drop();
      await button("Reintentar").click();
      await rows().first().waitFor();
      await nobody("recovered");
    });

    // The persons are always in the same order.
    if (table === "clinic-persons") continue;
    test(`${name}: another order is another list`, async () => {
      await all();
      await choose();
      await tab().locator(`[data-ui="${table}"] thead button`).first().click();
      await nobody("order");
      await until(async () => !(await inert()), "the other order");
      await nobody("ordered");
    });
  }

  test("Citas: another page or filter lets go too, and a page that fails has a way back", async () => {
    await section("Citas");
    const rows = () => tab().locator('[data-ui="clinic-appointments"] tbody tr');
    const first = () => rows().first().getAttribute("data-row");
    await tab().getByPlaceholder("Buscar paciente").fill("");
    await until(async () => (await rows().count()) === 50, "a page");
    const had = await first();
    await rows().first().click();
    await button("Abrir", bar()).waitFor();
    await button("Siguiente").click();
    await nobody("page");
    await until(async () => (await first()) !== had && (await rows().count()) === 20, "page 2");
    await nobody("page 2");
    fail(org);
    await button("Anterior").click();
    await tab().locator('[data-ui="not-read"]').waitFor();
    drop();
    await button("Reintentar").click();
    await until(async () => (await rows().count()) === 50, "page 1");
    await nobody("page 1");
    await rows().first().click();
    await button("Abrir", bar()).waitFor();
    await tab().getByRole("combobox", { name: "Fecha", exact: true }).selectOption("today");
    await nobody("filter");
    await tab().getByText("Ninguna cita coincide con la búsqueda.").waitFor();
    await button("Limpiar filtros").click();
    await until(async () => (await rows().count()) === 50, "all of them");
    await nobody("no filter");
  });

  test("no screen threw an error", () => assert.deepEqual(errors, []));
});
