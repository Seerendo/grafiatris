/**
 * Panel general in the browser: the direction sees how its centre goes, by period, and nothing of
 * anybody; on a phone it is as wide as the screen. Nobody here is a real person.
 *
 * Against the test stack: node --test tests/e2e/clinic-overview.e2e.mjs
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { launch, member, partsOn, query, signIn } from "./harness.mjs";

describe("clinic overview", { timeout: 300_000 }, () => {
  const org = `e2epanel-${Date.now().toString(36)}`;
  const errors = [];
  let browser;
  let page;
  const panel = () => page.locator('[data-ui="clinic-overview"]:visible');
  const figure = (name) => panel().locator(`[data-figure="${name}"]`).innerText();
  const shot = async (name, fullPage = false) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/panel-${name}.png`, fullPage });
  };
  const choose = async (name, id) => {
    await panel().getByRole("combobox", { name: "Periodo" }).selectOption(name);
    await panel().locator(`[data-period="${id}"][aria-busy="false"]`).waitFor();
  };

  before(async () => {
    await partsOn("admission", "appointments", "nursing", "care", "emergency");
    browser = await launch();
    await query("insert into app_org (id, name) values ($1, $1)", [org]);
    await query("insert into clinic_institution (org_id) values ($1)", [org]);
    const now = Date.now();
    const patient = randomUUID();
    await query(
      `insert into clinic_patient (id, org_id, number, key, data, created_at, updated_at)
       values ($1, $2, 1, '', '', $3::bigint, $3::bigint)`,
      [patient, org, now],
    );
    await query(
      `insert into clinic_access (org_id, patient_id, action, actor_id, actor_name, at)
       values ($1, $2, 'create', 'x', 'x', $3::bigint)`,
      [org, patient, now],
    );
    await query(
      `insert into clinic_catalog (org_id, id, kind, code, name, created_at)
       values ($1, 'who', 'professional', 'P1', 'Nadie Inventado', 1)`,
      [org],
    );
    for (const [code, name] of [
      ["S1", "Medicina general"],
      ["S2", "Nutrición y dietética de personas adultas"],
    ])
      await query(
        `insert into clinic_service (id, org_id, name, created_at, code)
         values ($1, $2, $3, 1, $4)`,
        [`${org}-${code}`, org, name, code],
      );
    // So many each day, a little before this moment: 30 days, and as many before.
    await query(
      `insert into clinic_appointment (id, org_id, patient_id, service_id, professional_id,
         starts_at, minutes, status, created_at)
       select gen_random_uuid()::text, $1, $2, $1 || case when n % 3 = 0 then '-S2' else '-S1' end,
         'who', $3::bigint - d * 86400000::bigint - 1000, 30,
         case n % 5 when 0 then 'noshow' when 1 then 'cancelled' else 'fulfilled' end, 1
       from generate_series(0, 59) d, generate_series(1, 2 + d * 7 % 11) n`,
      [org, patient, now],
    );
    await query(
      `insert into clinic_care (id, org_id, patient_id, status, started_at, ended_at, data,
         actor_id, actor_name, created_at)
       select gen_random_uuid()::text, $1, $2, 'done', $3::bigint - d * 86400000::bigint - 1000,
         $3::bigint, '', 'x', 'x', 1
       from generate_series(0, 59) d, generate_series(1, d * 5 % 7) n`,
      [org, patient, now],
    );
    page = (await signIn(browser, await member("dire", org, ["director"]))).page;
    page.setDefaultTimeout(12_000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1280, height: 860 });
  });
  after(async () => {
    await partsOn("admission", "appointments", "nursing", "care");
    await browser?.close();
  });

  test("the direction begins with how its centre goes", async () => {
    await panel().locator('[data-period="days"][aria-busy="false"]').waitFor();
    assert.equal(await figure("Pacientes nuevos"), "1");
    const group = panel().getByRole("group", { name: "Citas", exact: true });
    const columns = group.locator("[data-column]");
    assert.equal(await columns.count(), 30);
    const sum = (await columns.evaluateAll((all) => all.map((one) => +one.dataset.column))).reduce(
      (total, one) => total + one,
      0,
    );
    assert.equal(Number(await figure("Citas")), sum);
    await shot("days");
    const last = await columns.last().getAttribute("data-column");
    await columns.last().hover();
    const status = panel().getByRole("region", { name: "Citas", exact: true }).getByRole("status");
    assert.ok((await status.innerText()).startsWith(`${last} `));
    await group.focus();
    await page.keyboard.press("ArrowLeft");
    assert.equal((await status.innerText()).startsWith(`${last} `), false);
    await panel().locator('[data-ui="clinic-overview-services"]').getByText("Nutrición").waitFor();
    await panel().getByText("No vinieron").waitFor();
    await shot("all", true);
    await panel().getByText("Ver los números en una tabla").click();
    assert.equal(await panel().locator("tbody tr").count(), 30);
  });

  test("another period, and its quality of emergency", async () => {
    await choose("Hoy", "today");
    assert.equal(await panel().locator("[data-column]").count(), 0);
    await choose("Últimos 12 meses", "year");
    await shot("year");
    await choose("Últimos 7 días", "week");
    await shot("week");
    await panel().getByRole("button", { name: "Ver calidad de emergencia" }).click();
    await page.locator('[data-ui="clinic-emergency-quality"]:visible').waitFor();
    await page.getByRole("tab", { name: "Panel general" }).click();
  });

  test("on a phone nothing is wider than the screen", async () => {
    await page.setViewportSize({ width: 390, height: 844 });
    await choose("Últimos 30 días", "days");
    await shot("phone");
    const body = panel().locator("[data-form-body]");
    assert.ok(await body.evaluate((box) => box.scrollWidth <= box.clientWidth));
    await panel().locator('[data-ui="clinic-overview-services"]').scrollIntoViewIfNeeded();
    await shot("phone-services");
  });

  test("whoever registers does not have it", async () => {
    const { page: ada } = await signIn(browser, await member("ada", org, ["registration"]));
    const tree = ada.locator('[data-ui="clinic-tree"]');
    await tree.getByRole("button", { name: "Pacientes", exact: true }).waitFor();
    assert.equal(await tree.getByRole("button", { name: "Panel general" }).count(), 0);
  });

  test("no screen threw an error", () => assert.deepEqual(errors, []));
});
