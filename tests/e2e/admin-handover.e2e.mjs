/**
 * To change who directs a centre: whoever directs it hands it over, and whoever runs the
 * installation asks for it and somebody of the centre answers. Nobody here is a real person.
 *
 * Against the test stack: node --test tests/e2e/admin-handover.e2e.mjs
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { card, launch, member, partsOn, query, signIn, until } from "./harness.mjs";

describe("another direction", { timeout: 240_000 }, () => {
  const org = `e2erelevo-${Date.now().toString(36)}`;
  const name = `Centro ${org}`;
  const errors = [];
  let browser;
  let boss;
  let rosa;
  let pia;
  const who = {};
  const tab = (page) => page.locator('[data-ui="module-tab"]:visible');
  const button = (page, name, box = tab(page)) => box.getByRole("button", { name, exact: true });
  const tree = (page) => page.locator('[data-ui="clinic-tree"]');
  const section = (page, name) => tree(page).getByRole("button", { name, exact: true }).click();
  const row = (page, text) => tab(page).locator("tbody tr").filter({ hasText: text });
  const bar = (page) => tab(page).locator('[data-ui="module-bar"]');
  const waits = (page) => page.locator('[data-ui="handover-waits"]');
  const again = (page) => page.getByRole("button", { name: "Actualizar" }).first().click();
  const shot = async (page, name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/relevo-${name}.png` });
  };
  const open = async (one) => {
    const { page } = await signIn(browser, one);
    page.setDefaultTimeout(12_000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1536, height: 729 });
    return page;
  };
  const pick = async (page, label, login) => {
    await tab(page).getByRole("combobox", { name: label }).click();
    await page.locator('[data-ui="pick"]').getByRole("option", { name: login }).first().click();
  };
  const directs = async () =>
    (
      await query(
        `select p.login from app_org_member m join app_person p on p.user_id = m.user_id
         where m.org_id = $1 and m.role_id = 'director' order by 1`,
        [org],
      )
    ).map(({ login }) => login);

  before(async () => {
    await partsOn("admission", "appointments", "nursing", "care");
    browser = await launch();
    await query("insert into app_org (id, name) values ($1, $2)", [org, name]);
    who.boss = await member("jeferelevo");
    await query("insert into app_admin (user_id) values ($1)", [who.boss.userId]);
    who.rosa = await member("rosarelevo", org, ["director"]);
    who.nora = await member("norarelevo", org, ["nursing"]);
    who.pia = await member("piarelevo", org, ["privacy"]);
    who.otra = await member("otrarelevo");
    // With a patient, it is no longer given from outside.
    const ada = await open(await member("adarelevo", org, ["registration"]));
    await section(ada, "Pacientes");
    await button(ada, "Nuevo paciente").first().click();
    const box = ada.locator('[data-ui="clinic-patient-form"]:visible');
    await box.getByLabel("Nombres").fill("Elsa");
    await box.getByLabel("Primer apellido").fill("Ficticia");
    await box.getByLabel("Número").fill(card("RELEVO"));
    await button(ada, "Guardar", box).click();
    await ada.locator('[data-ui="clinic-patient"]:visible').waitFor();
    boss = await open(who.boss);
    rosa = await open(who.rosa);
    pia = await open(who.pia);
  });
  after(() => browser?.close());

  test("whoever directs is told why they see no patients, and how to attend too", async () => {
    await button(
      rosa,
      "¿Por qué no veo pacientes?",
      rosa.locator('[data-ui="clinic-menu"]'),
    ).click();
    const why = rosa.getByRole("dialog", { name: "Dirigir no abre historias" });
    await why.getByText("nadie se da a sí mismo").waitFor();
    await why.getByText("Si solo diriges tú").waitFor();
    await shot(rosa, "why");
    await rosa.keyboard.press("Escape");
    await why.waitFor({ state: "detached" });
    // Only for them.
    assert.equal(await pia.getByText("¿Por qué no veo pacientes?").count(), 0);
  });

  test("from outside it is only asked for", async () => {
    await section(boss, "Centros");
    await tab(boss).getByPlaceholder("Buscar centros").fill(org);
    await row(boss, name).click();
    assert.equal(await button(boss, "Dar la dirección", bar(boss)).count(), 0);
    await button(boss, "Pedir el relevo", bar(boss)).click();
    await tab(boss).locator('[data-ui="handover-about"]').waitFor();
    await button(boss, "Pedir el relevo").click();
    await tab(boss).getByText("Elige a una persona.").waitFor();
    await tab(boss).getByText("Escribe el motivo.").waitFor();
    // The only one who has it is there already.
    const leaves = tab(boss).getByRole("combobox", { name: "Quién la deja" });
    assert.match(
      (await leaves.inputValue().catch(() => "")) || (await leaves.innerText()),
      /rosarelevo/,
    );
    await pick(boss, "Quién la recibe", who.otra.login);
    await tab(boss).getByLabel("Motivo").fill("Motivo inventado");
    await shot(boss, "ask");
    await button(boss, "Pedir el relevo").click();
    await row(boss, name).getByText("Relevo por aprobar").waitFor();
    await row(boss, name).click();
    await button(boss, "Retirar el relevo", bar(boss)).waitFor();
    await shot(boss, "asked");
    assert.deepEqual(await directs(), [who.rosa.login]);
  });

  test("whoever leaves sees it, and whoever takes care of the data answers", async () => {
    await again(rosa);
    await waits(rosa).getByText("Lo decide otra persona del centro").waitFor();
    await button(rosa, "Ver", waits(rosa)).click();
    await rosa.locator('[data-ui="handover-review"]').getByText("Motivo inventado").waitFor();
    assert.equal(await rosa.getByRole("button", { name: "Aprobar el relevo" }).count(), 0);
    await rosa.keyboard.press("Escape");

    await again(pia);
    await waits(pia).getByText("espera tu respuesta").waitFor();
    await button(pia, "Revisar", waits(pia)).click();
    const box = pia.getByRole("dialog", { name: "Relevo de la dirección" });
    await box.getByText(who.otra.login).waitFor();
    await button(pia, "No aprobar", box).click();
    await box.getByText("Escribe por qué no se aprueba.").waitFor();
    for (const [width, height] of [
      [375, 740],
      [768, 365],
      [1536, 729],
    ]) {
      await pia.setViewportSize({ width, height });
      const at = await button(pia, "Aprobar el relevo", box).boundingBox();
      assert.ok(at.y >= 0 && at.y + at.height <= height && at.x + at.width <= width, `${width}`);
      assert.ok(await pia.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await shot(pia, `review-${width}`);
    }
    await box.getByLabel("Nota").fill("Nadie le conoce");
    await button(pia, "No aprobar", box).click();
    await waits(pia).waitFor({ state: "detached" });
    assert.deepEqual(await directs(), [who.rosa.login]);
  });

  test("what is withdrawn is not answered, and what is approved is done at once", async () => {
    const ask = async (login) => {
      await again(boss);
      await row(boss, name).getByText("Relevo por aprobar").waitFor({ state: "detached" });
      await row(boss, name).click();
      await button(boss, "Pedir el relevo", bar(boss)).click();
      await pick(boss, "Quién la recibe", login);
      await tab(boss).getByLabel("Motivo").fill("Otra vez");
      await button(boss, "Pedir el relevo").click();
      await row(boss, name).getByText("Relevo por aprobar").waitFor();
      await row(boss, name).click();
    };
    await ask(who.otra.login);
    await button(boss, "Retirar el relevo", bar(boss)).click();
    await button(boss, "Retirar el relevo", boss.getByRole("dialog")).click();
    await ask(who.nora.login);
    await again(pia);
    await button(pia, "Revisar", waits(pia)).click();
    const box = pia.getByRole("dialog", { name: "Relevo de la dirección" });
    await box.getByText("Enfermería").waitFor();
    await button(pia, "Aprobar el relevo", box).click();
    await waits(pia).waitFor({ state: "detached" });
    assert.deepEqual(await directs(), [who.nora.login]);
    // Rosa has nothing there any more.
    await again(rosa);
    await until(async () => (await tree(rosa).count()) === 0, "out of it", 5_000);
  });

  test("whoever directs it hands it over, and keeps the rest", async () => {
    const nora = await open(who.nora);
    await section(nora, "Equipo");
    await row(nora, who.nora.login).click();
    await button(nora, "Pasar la dirección", bar(nora)).click();
    await button(nora, "Pasar la dirección").click();
    await tab(nora).getByText("Elige a una persona.").waitFor();
    await pick(nora, "Quién la recibe", who.pia.login);
    await tab(nora).getByLabel("Motivo").fill("Vuelve a enfermería");
    await shot(nora, "give");
    await button(nora, "Pasar la dirección").click();
    const sure = nora.getByRole("dialog");
    await sure.getByText(`Dejarás de dirigir ${name}`).waitFor();
    // Enter, without looking, changes nothing.
    await nora.keyboard.press("Enter");
    await sure.waitFor({ state: "detached" });
    assert.deepEqual(await directs(), [who.nora.login]);
    await button(nora, "Pasar la dirección").click();
    await button(nora, "Pasar la dirección", sure).click();
    await until(async () => (await directs())[0] === who.pia.login, "handed over");
    await until(
      async () => (await tree(nora).getByRole("button", { name: "Equipo" }).count()) === 0,
      "no longer theirs",
    );
    await tree(nora).getByRole("button", { name: "Enfermería", exact: true }).waitFor();
    await shot(nora, "given");
    await again(pia);
    await section(pia, "Equipo");
    await section(pia, "Actividad");
    await row(pia, "Motivo: Vuelve a enfermería").waitFor();
    await row(pia, "Rechazó el relevo").waitFor();
    await shot(pia, "activity");
  });

  test("no screen threw an error", () => assert.deepEqual(errors, []));
});
