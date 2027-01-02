/**
 * Atención médica in the browser: whoever came waits for it, a draft is left and taken up again,
 * what is missing is said where it is, a diagnosis is found in the list, and what ends is in the
 * clinical record, may be printed and is corrected by who did it. Nobody here is a real person.
 *
 * Against the test stack: node --test tests/e2e/clinic-care.e2e.mjs
 */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { after, before, describe, test } from "node:test";
import { findIn, card, launch, member, partsOn, query, signIn, until } from "./harness.mjs";

describe("clinic care", { timeout: 300_000 }, () => {
  const mark = Date.now().toString(36);
  // The accesses to a patient cannot be deleted, and neither can their organization: it stays.
  const org = `e2emed-${mark}`;
  const errors = [];
  let browser;
  let page;
  let listed;
  const tab = () => page.locator('[data-ui="module-tab"]:visible');
  const section = (name) =>
    page.locator('[data-ui="clinic-tree"]').getByRole("button", { name, exact: true }).click();
  const button = (name, box = tab()) => box.getByRole("button", { name, exact: true });
  const form = () => page.locator('[data-ui="clinic-care"]:visible');
  const pane = (name, box = form()) =>
    box.locator('[data-ui="panes"]:visible').getByRole("tab", { name, exact: true }).click();
  const waiting = () => tab().locator('[data-ui="clinic-care-waiting"] tbody tr');
  const rows = () => tab().locator('[data-ui="clinic-care-list"] tbody tr');
  const view = (value) =>
    tab().getByRole("combobox", { name: "Ver", exact: true }).selectOption(value);
  const shot = async (name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/medica-${name}.png` });
  };
  const pick = async (box, label, name, made = false, on = page) => {
    const field = box.getByRole("combobox", { name: label, exact: true });
    await field.click();
    await field.fill(name);
    await on
      .locator('[data-ui="pick"]')
      .getByRole("option", { name: made ? `Crear «${name}»` : name })
      .first()
      .click();
  };

  before(async () => {
    await partsOn("admission", "appointments", "nursing", "care");
    listed = (await query("select 1 from clinic_code where system = 'icd10' limit 1")).length > 0;
    browser = await launch();
    await query("insert into app_org (id, name) values ($1, $1)", [org]);
    page = (
      await signIn(browser, await member("dora", org, ["registration", "medicine", "director"]))
    ).page;
    page.setDefaultTimeout(12_000);
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1536, height: 816 });
    await tab().getByText("Todavía no hay pacientes.").waitFor();
  });
  after(async () => {
    await partsOn("admission", "appointments", "nursing", "care");
    await browser?.close();
  });

  test("whoever came and goes straight on waits here", async () => {
    await button("Nuevo paciente").first().click();
    const patient = page.locator('[data-ui="clinic-patient-form"]:visible');
    await patient.getByLabel("Nombres").fill("Elsa");
    await patient.getByLabel("Primer apellido").fill("Ficticia");
    await patient.getByLabel("Número").fill(card("AM1"));
    await pane("Datos de nacimiento", patient);
    await patient.getByLabel("Fecha de nacimiento").fill("05/03/1990");
    await button("Guardar", patient).click();
    const page1 = page.locator('[data-ui="clinic-patient"]:visible');
    await page1.waitFor();
    assert.equal(await page1.getByRole("tab", { name: "Historia clínica" }).count(), 0);
    await section("Atención médica");
    await tab().getByText("Nadie espera a que lo atiendan.").waitFor();
    await shot("empty");
    const now = Date.now();
    await section("Catálogos");
    for (const [kind, name] of [
      ["service", "Medicina"],
      ["professional", "Nadie Inventado"],
    ]) {
      await tab().locator(`[data-row="${kind}"]`).dblclick();
      await button("Nuevo").first().click();
      await tab().getByLabel("Nombre").fill(name);
      if (kind === "professional") {
        await pane("Datos personales", tab());
        await tab().getByLabel("Nombres").fill("Nadie");
        await button("Guardar").click();
        await tab().getByText("Escribe el primer apellido.").waitFor();
        await tab().getByLabel("Primer apellido").fill("Inventado");
        await shot("professional");
      }
      await button("Guardar").click();
      await tab().locator('[data-ui="clinic-catalog"] tbody tr').getByText(name).waitFor();
      await button("Volver").click();
    }
    await query(
      `insert into clinic_appointment (id, org_id, patient_id, service_id, professional_id,
         starts_at, minutes, status, stage, reason, notes, created_at)
       select $1, $1, p.id, s.id, w.id, $2::bigint, 30, 'arrived', 'ready',
         '', '', $2::bigint
       from clinic_patient p, clinic_service s, clinic_catalog w
       where p.org_id = $1 and s.org_id = $1 and w.org_id = $1 and w.kind = 'professional'
       limit 1`,
      [org, now],
    );
    // Read again, as if the time to look had come.
    await page.reload();
    await section("Atención médica");
    await until(async () => (await waiting().count()) === 1, "waiting");
    await waiting().first().click({ button: "right" });
    for (const name of ["Atender", "Ver ficha", "Historia clínica"])
      await page.getByRole("menu").getByRole("menuitem", { name, exact: true }).waitFor();
    await shot("waiting");
    await page.getByRole("menu").getByRole("menuitem", { name: "Atender", exact: true }).click();
    await form().getByRole("heading", { name: "Elsa Ficticia" }).waitFor();
  });

  test("a draft is left and taken up again", async () => {
    const text = () => form().getByLabel("Motivo de consulta").last();
    await text().fill("Tos inventada");
    await form().getByText("Alergias sin confirmar").waitFor();
    await form().getByLabel("Enfermedad o problema actual").fill("Desde hace tres días.");
    await shot("reason");
    await pane("Antecedentes");
    await button("Añadir alergia", form()).click();
    await button("Guardar borrador", form()).click();
    await form().getByText("Borrador guardado.").waitFor();
    // One that was added and never written is not one; one that is, is of the patient at once.
    await form()
      .getByRole("textbox", { name: /^Antecedente/ })
      .fill("Polen inventado");
    await pick(form(), "A qué es", "Ambiente");
    await form().getByLabel("Qué le produce").fill("Estornudos inventados");
    await form().getByLabel("Desde cuándo").fill("2020");
    await button("Guardar borrador", form()).click();
    await form().locator('[data-ui="clinic-allergies"]').getByText("Polen inventado").waitFor();
    await shot("background");
    // With a list, a health problem says its code, and is called as it says.
    if (listed) {
      const [one] = await query(
        "select code, name from clinic_code where system = 'icd10' and length(name) > 8 order by code limit 1",
      );
      await button("Añadir antecedente", form()).click();
      const added = form().getByRole("textbox", { name: /^Antecedente/ });
      await added.fill("Sin código");
      await button("Guardar borrador", form()).click();
      await form().getByText("Elige el código CIE-10 del problema de salud.").waitFor();
      await added.fill("");
      await pick(form(), /^Código CIE-10/, one.name);
      assert.equal(await added.inputValue(), one.name);
      // Its box of form 002 comes with the code.
      assert.notEqual(
        await form().getByRole("combobox", { name: "Casilla del formulario 002" }).inputValue(),
        "",
      );
      await pick(form(), "Gravedad", "Leve");
      await shot("problem");
      await page.setViewportSize({ width: 382, height: 850 });
      await form().getByRole("combobox", { name: "Gravedad" }).scrollIntoViewIfNeeded();
      await shot("problem-382");
      await page.setViewportSize({ width: 1536, height: 816 });
      await button("Guardar borrador", form()).click();
      await form().getByText("Borrador guardado.").waitFor();
    }
    await button("Volver", form()).click();
    await until(
      async () => (await waiting().first().innerText()).includes("dora-"),
      "who sees them",
    );
    await view("draft");
    await until(async () => (await rows().count()) === 1, "unfinished");
    await rows().first().dblclick();
    await form().getByLabel("Enfermedad o problema actual").waitFor();
    assert.equal(
      await form().getByLabel("Enfermedad o problema actual").inputValue(),
      "Desde hace tres días.",
    );
  });

  test("what is missing is said where it is, and it ends", async () => {
    await button("Finalizar atención", form()).click();
    await form().getByText("Registra al menos un diagnóstico principal.").waitFor();
    await shot("missing");
    if (listed) {
      const [one] = await query(
        "select code, name from clinic_code where system = 'icd10' and length(name) > 8 order by code limit 1",
      );
      await pick(form(), "Añadir un diagnóstico", one.name);
      await form().getByRole("region", { name: one.name }).waitFor();
    } else await pick(form(), "Añadir un diagnóstico", "Resfriado inventado", true);
    await shot("diagnosis");
    await pane("Examen físico");
    await pick(form(), "Añadir un sistema con molestias", "Respiratorio");
    await form()
      .getByRole("textbox", { name: /^Respiratorio/ })
      .fill("Tos");
    await pick(form(), "Añadir lo que se examinó", "Tórax");
    await shot("exam");
    await pane("Signos vitales");
    await button("Registrar signos vitales", form()).click();
    await pane("Resultados");
    await button("Añadir resultado", form()).click();
    await shot("results");
    await pane("Receta");
    await button("Añadir medicamento", form()).click();
    await form().getByLabel("Medicamento, concentración y forma").fill("Jarabe inventado");
    await button("Finalizar atención", form()).click();
    await form().getByText("Revisa lo que está marcado.").waitFor();
    await form().getByLabel("Dosis").fill("5");
    await form().getByLabel("Unidad").fill("ml");
    await pick(form(), "Frecuencia", "8");
    await form().getByLabel("Duración en días").fill("3");
    await form().getByLabel("Cantidad que se entrega").fill("1");
    await shot("prescription");
    await pane("Pedidos");
    await button("Pedir un examen", form()).click();
    await form()
      .getByRole("textbox", { name: /^Examen/ })
      .fill("Examen inventado");
    await button("Pedir una interconsulta o referencia", form()).click();
    await shot("orders");
    await pane("Indicaciones");
    await form().getByLabel("Indicaciones para el paciente").fill("Descansar.");
    await form().getByLabel("Próximo control en días").fill("7");
    await shot("plan");
    await button("Finalizar atención", form()).click();
    await form().waitFor({ state: "detached" });
    await view("waiting");
    await tab().getByText("Nadie espera a que lo atiendan.").waitFor();
    const [{ status }] = await query("select status from clinic_appointment where id = $1", [org]);
    assert.equal(status, "fulfilled");
  });

  test("it is in the record, it is printed, and who did it corrects it", async () => {
    await view("done");
    await until(async () => (await rows().count()) === 1, "done");
    await rows().first().click();
    await button("Historia clínica", tab().locator('[data-ui="module-bar"]:visible')).click();
    const record = page.locator('[data-ui="clinic-record"]:visible');
    await record.getByRole("heading", { name: "Elsa Ficticia" }).waitFor();
    await record.getByText("Polen inventado").first().waitFor();
    await shot("record");
    // It goes out as a file, and it stays written who took it.
    await button("Exportar", record).click();
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      button("Descargar archivo", record).click(),
    ]);
    assert.match(file.suggestedFilename(), /^historia-\d+\.fhir\.json$/);
    const bundle = JSON.parse(await readFile(await file.path(), "utf8"));
    assert.equal(bundle.resourceType, "Bundle");
    assert.ok(JSON.stringify(bundle).includes("Jarabe inventado"));
    await record.getByText("Archivo descargado.").waitFor();
    await record.getByText(`Centros sin Unicódigo ni RUC: ${org}.`).waitFor();
    const taken = await query(
      "select 1 from clinic_access where org_id = $1 and action = 'export'",
      [org],
    );
    assert.equal(taken.length, 1);
    await shot("export");
    await page.setViewportSize({ width: 382, height: 800 });
    await shot("export-382");
    await page.setViewportSize({ width: 1536, height: 816 });
    await button("Exportar", record).click();
    await record.locator('[data-ui="clinic-patient-care"] tbody tr').first().dblclick();
    await button("Imprimir pedidos", form()).waitFor();
    await page.evaluate(() => {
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
    await button("Imprimir receta", form()).click();
    await until(
      async () => (await page.evaluate(() => window.printed.join())).includes("Jarabe inventado"),
      "printed",
    );
    await button("Imprimir formulario 002", form()).click();
    await until(
      async () =>
        (await page.evaluate(() => window.printed.at(-1))).includes("K. DATOS DEL PROFESIONAL"),
      "form",
    );
    await form().getByText("El formulario salió sin: el Unicódigo del centro").waitFor();
    if (process.env.E2E_SHOTS)
      await writeFile(
        `${process.env.E2E_SHOTS}/form-002.html`,
        await page.evaluate(() => document.querySelector('[data-ui="print-frame"]').srcdoc),
      );
    await form().getByLabel("Enfermedad o problema actual").fill("Desde hace cuatro días.");
    await button("Guardar cambios", form()).click();
    await until(
      async () =>
        (
          await query(
            "select count(*)::int as many from clinic_care_version v join clinic_care c on c.id = v.care_id where c.org_id = $1",
            [org],
          )
        )[0].many >= 4,
      "corrected",
    );
    await shot("done");
  });

  test("without an appointment, and on narrow windows", async () => {
    await section("Atención médica");
    await button("Atender sin cita").first().click();
    await findIn(page, "Elsa");
    await form().getByText("Alergias: Polen inventado").waitFor();
    for (const [width, height] of [
      [360, 740],
      [768, 1024],
    ]) {
      await page.setViewportSize({ width, height });
      for (const name of ["Motivo de consulta", "Antecedentes", "Diagnóstico", "Receta"]) {
        await pane(name);
        await page.waitForTimeout(150);
        const extra = await form().evaluate((one) => one.scrollWidth - one.clientWidth);
        assert.ok(extra <= 1, `${name} ${width}: ${extra}`);
      }
      await shot(`form-${width}`);
    }
  });

  test("whoever is not found is registered in a tab, and attended", async () => {
    await page.setViewportSize({ width: 1536, height: 816 });
    // Only Medicina: neither the desk nor the direction.
    const only = (await signIn(browser, await member("mara", org, ["medicine"]))).page;
    only.setDefaultTimeout(12_000);
    only.on("pageerror", (error) => errors.push(error.message));
    await only.setViewportSize({ width: 1536, height: 816 });
    const seen = only.locator('[data-ui="module-tab"]:visible');
    const at = (name) => only.getByRole("tab", { name, exact: true });
    const finder = only.getByRole("dialog", { name: "Buscar paciente" });
    const begin = async (name) => {
      await seen.getByRole("button", { name: "Atender sin cita" }).first().click();
      await finder.getByPlaceholder("Buscar paciente").fill(name);
      await finder.getByText("Ningún paciente coincide con la búsqueda.").waitFor();
      await finder.getByRole("button", { name: "Nuevo paciente" }).click();
    };
    await only
      .locator('[data-ui="clinic-tree"]')
      .getByRole("button", { name: "Atención médica", exact: true })
      .click();
    await begin("Nadie Todavía");
    await at("Nuevo paciente").waitFor();
    const box = seen.locator('[data-ui="clinic-patient-form"]');
    // Going back leaves the search as it was.
    await box.getByRole("button", { name: "Volver" }).click();
    await seen.locator('[data-ui="clinic-find"]').click();
    assert.equal(await finder.getByPlaceholder("Buscar paciente").inputValue(), "Nadie Todavía");
    await only.keyboard.press("Escape");
    await finder.waitFor({ state: "detached" });
    assert.equal(await at("Nuevo paciente").count(), 0);
    await seen.getByRole("button", { name: "Nuevo paciente" }).click();
    await box.getByLabel("Nombres").fill("Nadie");
    await box.getByLabel("Primer apellido").fill("Todavía");
    await box.getByLabel("Número").fill(card("AM2"));
    if (process.env.E2E_SHOTS)
      await only.screenshot({ path: `${process.env.E2E_SHOTS}/medica-new-patient.png` });
    await box.getByRole("button", { name: "Guardar", exact: true }).click();
    const care = only.locator('[data-ui="clinic-care"]:visible');
    await care.getByRole("heading", { name: "Nadie Todavía" }).waitFor();
    assert.equal(await at("Nuevo paciente").count(), 0);
    if (process.env.E2E_SHOTS)
      await only.screenshot({ path: `${process.env.E2E_SHOTS}/medica-new-attended.png` });
    // With nobody waiting for them any more, what opens is their record.
    await care.getByRole("button", { name: "Volver" }).click();
    await begin("Alguien Distinto");
    await at("Atención médica").click();
    await seen.getByRole("button", { name: "Volver" }).click();
    await at("Nuevo paciente").click();
    await box.getByLabel("Nombres").fill("Alguien");
    await box.getByLabel("Primer apellido").fill("Distinto");
    await box.getByLabel("Número").fill(card("AM3"));
    await box.getByRole("button", { name: "Guardar", exact: true }).click();
    await only.locator('[data-ui="clinic-patient"]:visible').waitFor();
  });

  test("of somebody else's patient it asks why, and it is reviewed on a phone", async () => {
    await query("update clinic_appointment set starts_at = starts_at - 864000000 where id = $1", [
      org,
    ]);
    const leo = (await signIn(browser, await member("leo", org, ["medicine"]))).page;
    leo.on("pageerror", (error) => errors.push(error.message));
    const at = leo.locator('[data-ui="module-tab"]:visible');
    await leo
      .locator('[data-ui="clinic-tree"]')
      .getByRole("button", { name: "Atención médica", exact: true })
      .click();
    await at.getByRole("combobox", { name: "Ver", exact: true }).selectOption("done");
    const row = at.locator('[data-ui="clinic-care-list"] tbody tr').first();
    await row.getByText("Reservado").first().waitFor();
    await row.click();
    await button("Historia clínica", at.locator('[data-ui="module-bar"]')).click();
    const why = leo.locator('[data-ui="clinic-why"]:visible');
    await why.getByRole("heading", { name: "Elsa Ficticia" }).waitFor();
    await button("Ver la historia", why).click();
    await why.getByText("Elige un motivo.").waitFor();
    await pick(why, "Motivo", "Me pidieron una opinión", false, leo);
    await why.getByLabel("Explicación").fill("Nota inventada");
    if (process.env.E2E_SHOTS)
      await leo.screenshot({ path: `${process.env.E2E_SHOTS}/medica-why.png` });
    await button("Ver la historia", why).click();
    await leo
      .locator('[data-ui="clinic-record"]:visible')
      .getByText("Alergias: Polen inventado")
      .waitFor();

    const pia = (await signIn(browser, await member("pia", org, ["privacy"]))).page;
    pia.on("pageerror", (error) => errors.push(error.message));
    await pia.setViewportSize({ width: 375, height: 740 });
    await pia.getByRole("button", { name: "Menú", exact: true }).click();
    await pia
      .locator('[data-ui="clinic-tree"]')
      .getByRole("button", { name: "Motivos de acceso", exact: true })
      .click();
    const list = pia.locator('[data-ui="module-tab"]:visible');
    const reason = list.locator('[data-ui="clinic-reasons"] tbody tr').first();
    await reason.getByText("Nota inventada").waitFor();
    await reason.click();
    // A card with all of it in sight, and what is done with it under the list.
    const bar = list.locator('[data-ui="module-bar"]');
    const [card, foot] = [await reason.boundingBox(), await bar.boundingBox()];
    assert.ok(card.x >= 0 && card.x + card.width <= 375, "wider than the phone");
    assert.ok(foot.y >= card.y + card.height && foot.y + foot.height <= 741, "under the list");
    if (process.env.E2E_SHOTS)
      await pia.screenshot({ path: `${process.env.E2E_SHOTS}/medica-reasons.png` });
    await button("Justificado", bar).click();
    await list.getByText("No hay accesos por revisar.").waitFor();
    await list.getByRole("combobox", { name: "Ver" }).selectOption("reviewed");
    await list.getByText("Justificado", { exact: true }).waitFor();
  });

  test("no screen threw an error", () => assert.deepEqual(errors, []));
});
