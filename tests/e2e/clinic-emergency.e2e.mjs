/**
 * Emergencia in the browser: somebody nobody knows comes, a nurse says how urgent they are, they
 * are named, a physician sees them and they leave; and the same on a phone. Nobody here is real.
 *
 * Against the test stack: node --test tests/e2e/clinic-emergency.e2e.mjs
 */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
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
    await nora.getByRole("dialog").getByRole("button", { name: "Nuevo paciente" }).click();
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

  test("form 008 is written in the attention, and printed", async () => {
    const pane = (name) => tab(dora).getByRole("tab", { name }).click();
    await rows(dora).count();
    await tab(dora).locator('[data-ui="clinic-emergency-left"] tbody tr').first().dblclick();
    await tab(dora).getByText("Sin terminar").click();
    const care = tab(dora).locator('[data-ui="clinic-care"]');
    await care.waitFor();
    await pick(dora, "Condición de llegada", "Inestable");
    await pick(dora, "Causa", "Trauma");
    await pane("Accidente o violencia");
    await care.getByLabel("Accidente de tránsito").check();
    await care.getByLabel("Picadura").check();
    await care.getByLabel("Lugar del evento").fill("Una vía inventada");
    await care.getByLabel("Fecha del evento").fill("31/02/2026");
    await care.getByLabel("Aliento sugestivo de alcohol").check();
    await shot(dora, "event");
    // A day that is not one stops it, and takes to where it is.
    await pane("Evolución");
    await button(dora, "Finalizar atención").click();
    await care.getByText("Escribe la fecha como día/mes/año.").waitFor();
    await care.getByLabel("Fecha del evento").fill("02/01/2026");
    await pane("Antecedentes");
    await pick(dora, "¿Tiene alergias?", "No tiene alergias conocidas");
    await pane("Trauma y lesiones");
    await care.getByLabel("Descripción").fill("Examen inventado");
    for (const [kind, area] of [
      ["Fractura cerrada", "Antebrazo izquierdo"],
      ["Hematoma", "Antebrazo izquierdo"],
      ["Herida cortante", "Cabeza"],
    ]) {
      await button(dora, "Añadir lesión").click();
      const line = care.locator("section", { has: dora.getByLabel("Tipo de lesión") }).last();
      for (const [label, name] of [
        ["Tipo de lesión", kind],
        ["Parte del cuerpo", area],
      ]) {
        const field = line.getByRole("combobox", { name: label });
        await field.click();
        await field.fill(name);
        await dora.locator('[data-ui="pick"]').getByRole("option", { name }).first().waitFor();
        await dora.keyboard.press("Enter");
      }
    }
    await care.locator('[data-ui="clinic-body"]').getByText("4,11").waitFor();
    await care.locator('[data-ui="clinic-body"]').scrollIntoViewIfNeeded();
    await shot(dora, "injuries");
    await pane("Embarazo y parto");
    await pick(dora, "Embarazo o parto", "Sí");
    await care.getByLabel("Semanas de gestación").fill("20");
    await care.getByLabel("Dilatación (cm)").fill("12");
    await care.getByText("Entre 0 y 10.").waitFor();
    await care.getByLabel("Dilatación (cm)").fill("2");
    await pick(dora, "Movimiento fetal", "Sí");
    await shot(dora, "pregnancy");
    await pane("Pedidos");
    await button(dora, "Pedir un examen").click();
    await pick(dora, "Examen común", "Tomografía");
    assert.equal(
      await care.getByRole("textbox", { name: "Examen", exact: false }).first().inputValue(),
      "Tomografía",
    );
    await pane("Diagnóstico");
    const code = care.getByRole("combobox").first();
    await code.fill("A00");
    await shot(dora, "diagnosis");
    await dora.locator('[data-ui="pick"]').getByRole("option").first().click();
    await button(dora, "Finalizar atención").click();
    await until(
      async () =>
        (
          await query(
            "select 1 from clinic_care where org_id = $1 and emergency_id is not null and status = 'done'",
            [org],
          )
        ).length === 1,
      "the attention",
    );
    // From the page of the emergency, as it was left.
    await dora.evaluate(() => {
      window.printed = [];
      new MutationObserver((changes) => {
        for (const { addedNodes } of changes)
          for (const one of addedNodes)
            if (one instanceof HTMLIFrameElement)
              one.addEventListener("load", () => {
                window.printed.push(one.contentDocument?.body.innerText ?? "");
                one.contentWindow.print = () => {};
              });
      }).observe(document.body, { childList: true });
    });
    await tab(dora)
      .locator("section", { hasText: "Atención médica" })
      .getByRole("listitem")
      .first()
      .getByRole("button")
      .click();
    await button(dora, "Imprimir formulario 008").click();
    await until(
      async () =>
        ((await dora.evaluate(() => window.printed.at(-1))) ?? "").includes("EMERGENCIA (2)"),
      "form",
    );
    await tab(dora)
      .getByText(/El formulario salió sin: .*el Unicódigo del centro.*el seguro principal/)
      .waitFor();
    const paper = await dora.evaluate(() => window.printed.at(-1));
    for (const text of ["Una vía inventada", "Examen inventado", "No es parte del formulario"])
      assert.ok(paper.includes(text), text);
    if (process.env.E2E_SHOTS)
      await writeFile(
        `${process.env.E2E_SHOTS}/form-008.html`,
        await dora.evaluate(() => document.querySelector('[data-ui="print-frame"]').srcdoc),
      );
    await dora.setViewportSize({ width: 375, height: 812 });
    for (const name of ["Accidente o violencia", "Trauma y lesiones", "Embarazo y parto"]) {
      await pane(name);
      await shot(dora, `phone-${name.slice(0, 6)}`);
      const body = tab(dora).locator("[data-form-body]:visible").first();
      assert.ok(await body.evaluate((box) => box.scrollWidth <= box.clientWidth), name);
    }
    await dora.setViewportSize({ width: 1536, height: 816 });
  });

  test("whoever directs the centre sets the times", async () => {
    await section(nora, "Ajustes de emergencia");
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

  test("with the list of the MSP the condition gives the level, and the area is said", async () => {
    await button(nora, "Usar la lista del MSP").click();
    await tab(nora).getByText("61 condiciones").waitFor();
    await tab(nora).getByText("61 condiciones").scrollIntoViewIfNeeded();
    await shot(nora, "conditions");
    await section(nora, "Emergencia");
    await button(nora, "Registrar llegada").first().click();
    await tab(nora).getByLabel("Motivo").fill("Ronchas inventadas");
    await button(nora, "Registrar llegada").click();
    await rows(nora).first().click();
    await bar(nora, "Triaje");
    const form = tab(nora).locator('[data-ui="clinic-triage"]');
    await pick(nora, "Vía aérea", "Libre");
    await pick(nora, "Respiración", "Sin dificultad");
    await pick(nora, "Circulación", "Sin compromiso");
    await pick(nora, "Condición", "Urticaria");
    assert.ok(await form.getByRole("radio", { name: /Amarillo/ }).isChecked());
    await pick(nora, "Área a la que va", "Primer contacto");
    await form.getByLabel("Frecuencia cardíaca").fill("80");
    await shot(nora, "condition");
    // Another level than that of the condition has to be explained.
    await form.getByRole("radio", { name: /Naranja/ }).check();
    await button(nora, "Guardar triaje").click();
    await form.getByText("Este dato es obligatorio.").waitFor();
    await form.getByRole("radio", { name: /Amarillo/ }).check();
    await button(nora, "Guardar triaje").click();
    await rows(nora).getByText("Primer contacto").waitFor();
    await rows(nora).first().dblclick();
    await tab(nora).getByText("Urticaria").waitFor();
    await pick(nora, "Dónde está", "Observación");
    await tab(nora).getByText("Cambió de área").waitFor();
  });

  test("the waiting room sees numbers and no names, without signing in", async () => {
    await section(nora, "Ajustes de emergencia");
    await button(nora, "Abrir la pantalla").click();
    const address = await tab(nora).getByLabel("Dirección de la pantalla").inputValue();
    await shot(nora, "screen-key");
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const screen = await context.newPage();
    screen.on("pageerror", (error) => errors.push(error.message));
    const { pathname, hash } = new URL(address);
    await screen.goto(new URL(pathname + hash, nora.url()).href);
    await screen.getByText("Primero se atiende a quien está más grave").waitFor();
    const said = await screen.locator('[data-ui="waiting-room"]').innerText();
    assert.match(said, /Esperan atención\s+2/);
    assert.ok(!/Elsa|Ronchas|Chaqueta/.test(said));
    if (process.env.E2E_SHOTS)
      await screen.screenshot({ path: `${process.env.E2E_SHOTS}/emergencia-room.png` });
    await screen.setViewportSize({ width: 375, height: 812 });
    assert.ok(
      await screen.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    );
    await button(nora, "Cerrar la pantalla").click();
    await button(nora, "Abrir la pantalla").waitFor();
    await screen.reload();
    await screen.getByText("Esta pantalla no está abierta").waitFor();
    await context.close();
  });

  test("somebody else looks at the triages again, and the times are counted", async () => {
    // What is counted is apart from what is done with patients.
    const branch = (name) =>
      dora
        .locator('[data-ui="clinic-tree"] > ul > li')
        .filter({ has: dora.getByRole("button", { name, exact: true }) });
    await branch("Estadísticas")
      .getByRole("button", { name: "Calidad de emergencia", exact: true })
      .waitFor();
    await branch("Salud").getByRole("button", { name: "Emergencia", exact: true }).waitFor();
    await section(dora, "Calidad de emergencia");
    await tab(dora).locator('[data-ui="clinic-emergency-waits"]').waitFor();
    await shot(dora, "quality");
    await button(dora, "Revisar el siguiente (3)").click();
    await tab(dora).locator('[data-ui="clinic-triage-review"]').waitFor();
    await shot(dora, "review");
    assert.ok(!/Elsa|nora/.test(await tab(dora).innerText()));
    await pick(dora, "Qué nivel le darías", "Rojo");
    await button(dora, "Guardar revisión").click();
    await tab(dora).getByText("Escribe qué encontraste.").waitFor();
    await tab(dora).getByLabel("Qué encontraste").fill("Algo inventado");
    await button(dora, "Guardar revisión").click();
    await until(
      async () => (await query("select 1 from clinic_triage_review")).length >= 1,
      "the review",
    );
    await dora.setViewportSize({ width: 375, height: 812 });
    await shot(dora, "phone-review");
    await button(dora, "Volver").click();
    await button(dora, "Revisar el siguiente (2)").waitFor();
    await shot(dora, "phone-quality");
    const body = tab(dora).locator("[data-form-body]:visible").first();
    assert.ok(await body.evaluate((box) => box.scrollWidth <= box.clientWidth));
    await dora.setViewportSize({ width: 1536, height: 816 });
  });

  test("on a phone nothing is out of sight", async () => {
    await section(nora, "Ajustes de emergencia");
    await nora.setViewportSize({ width: 375, height: 812 });
    await shot(nora, "phone-settings");
    const settings = tab(nora).locator("[data-form-body]:visible").first();
    assert.ok(await settings.evaluate((box) => box.scrollWidth <= box.clientWidth));
    await nora.setViewportSize({ width: 1536, height: 816 });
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
