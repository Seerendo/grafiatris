/**
 * Duplicados, Conexiones y Recibidos in the browser: two records joined by two people, and another
 * system that is let in, sends a record, and is read by a physician. Nobody here is a real person.
 *
 * Against the test stack of docker-compose.test.yml: node --test tests/e2e/clinic-exchange.e2e.mjs
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { base, card, launch, member, partsOn, query, signIn } from "./harness.mjs";

const PHONE = { width: 375, height: 740 };
const DESK = { width: 1280, height: 860 };

describe("other systems", { timeout: 300_000 }, () => {
  const org = `e2eex-${Date.now().toString(36)}`;
  const errors = [];
  const paper = card(`EX1${org}`);
  let browser;
  let root;
  let ada;
  let pia;
  let dora;
  const tab = (page) => page.locator('[data-ui="module-tab"]:visible');
  const button = (page, name) => tab(page).getByRole("button", { name, exact: true });
  const section = async (page, name) => {
    const menu = page.getByRole("button", { name: "Menú", exact: true });
    if (page.viewportSize().width < 500) await menu.click();
    await page
      .locator('[data-ui="clinic-tree"]')
      .getByRole("button", { name, exact: true })
      .click();
  };
  const shot = async (page, name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/otros-${name}.png` });
  };
  const onPhone = async (page, name) => {
    await page.setViewportSize(PHONE);
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      "wider than the phone",
    );
    await shot(page, `${name}-375`);
    await page.setViewportSize(DESK);
  };
  const enter = async (name, role) => {
    const { page } = await signIn(browser, await member(name, org, [role]));
    page.on("pageerror", (error) => errors.push(error.message));
    return page;
  };
  const register = async (given, family, number, born, alike) => {
    await section(ada, "Pacientes");
    await button(ada, "Nuevo paciente").first().click();
    const form = ada.locator('[data-ui="clinic-patient-form"]:visible');
    await form.getByLabel("Nombres").fill(given);
    await form.getByLabel("Primer apellido").fill(family);
    await form.getByLabel("Número").fill(number);
    await form.getByRole("tab", { name: "Datos de nacimiento" }).click();
    await form.getByLabel("Fecha de nacimiento").fill(born);
    await form.getByRole("button", { name: "Guardar", exact: true }).click();
    if (alike) await form.getByRole("button", { name: "Es otra persona: registrar" }).click();
    await ada.locator('[data-ui="clinic-patient"]:visible').waitFor();
  };

  before(async () => {
    await partsOn("admission", "appointments", "nursing", "care", "exchange");
    browser = await launch();
    await query("insert into app_org (id, name) values ($1, $1)", [org]);
    root = await enter("root", "director");
    ada = await enter("ada", "registration");
    pia = await enter("pia", "privacy");
    dora = await enter("dora", "medicine");
  });
  after(async () => {
    await browser?.close();
  });

  test("two that look alike are joined by two people", async () => {
    await register("Elsa", "Repetida", paper, "05/03/1990");
    await register("Elza", "Repetida", card(`EX2${org}`), "05/03/1990", true);
    await section(ada, "Duplicados");
    await button(ada, "Buscar duplicados").click();
    const row = tab(ada).locator('[data-ui="clinic-duplicates"] tbody tr');
    await row.first().waitFor();
    assert.equal(await row.count(), 1);
    await shot(ada, "found");
    await row.first().dblclick();
    await button(ada, "Proponer unirlas").waitFor();
    await shot(ada, "pair");
    await onPhone(ada, "pair");
    await button(ada, "Proponer unirlas").click();
    await tab(ada).getByText("No hay pacientes que parezcan la misma persona.").waitFor();

    await section(pia, "Duplicados");
    await tab(pia).locator('[data-ui="clinic-duplicates"] tbody tr').first().dblclick();
    await button(pia, "Unir las historias").click();
    await tab(pia).getByText("No hay historias por aprobar.").waitFor();
    await section(ada, "Pacientes");
    await tab(ada).getByPlaceholder("Buscar paciente").fill("Elza Repetida");
    await tab(ada).getByText("Elsa Repetida").first().waitFor();
  });

  test("another system is let in, and what it sends is given to its patient", async () => {
    await section(root, "Conexiones");
    await tab(root).getByText("Ningún otro sistema puede entrar.").waitFor();
    await button(root, "Nueva conexión").click();
    await button(root, "Crear la clave").click();
    await tab(root).getByText("Elige al menos uno.").waitFor();
    await tab(root).getByLabel("Nombre del sistema").fill("Hospital Inventado");
    await tab(root).getByLabel("Pedir la historia de un paciente").check();
    await tab(root).getByLabel("Enviar historias").check();
    await shot(root, "new");
    await onPhone(root, "new");
    await button(root, "Crear la clave").click();
    const key = await tab(root).getByLabel("Clave de la conexión").inputValue();
    await shot(root, "key");
    await button(root, "Ya la guardé").click();
    const send = (body) =>
      fetch(`${base}/api/fhir/Bundle`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/fhir+json" },
        body: JSON.stringify(body),
      });
    const file = {
      resourceType: "Bundle",
      type: "collection",
      timestamp: "2026-05-06T10:00:00Z",
      entry: [
        {
          fullUrl: "urn:uuid:p",
          resource: {
            resourceType: "Patient",
            identifier: [
              { system: "https://hl7ecuador.org/fhir/ig/core/sid/cedula", value: paper },
            ],
            name: [{ given: ["Elsa"], family: "Repetida" }],
            birthDate: "1990-03-05",
          },
        },
        {
          resource: {
            resourceType: "AllergyIntolerance",
            patient: { reference: "urn:uuid:p" },
            criticality: "high",
            code: { text: "Penicilina inventada" },
            reaction: [{ manifestation: [{ text: "Ronchas" }] }],
          },
        },
        {
          resource: {
            resourceType: "Condition",
            subject: { reference: "urn:uuid:p" },
            verificationStatus: { coding: [{ code: "refuted" }] },
            code: { text: "Asma inventada" },
            onsetDateTime: "2019-04",
          },
        },
        { resource: { resourceType: "Device", patient: { reference: "urn:uuid:p" } } },
      ],
    };
    assert.equal((await send(file)).status, 401);
    await pia.setViewportSize(PHONE);
    await section(pia, "Conexiones");
    await tab(pia).locator('[data-ui="clinic-connections"] tbody tr').first().click();
    await shot(pia, "connections-375");
    await button(pia, "Aprobar").click();
    await tab(pia).getByText("Abierta").first().waitFor();
    await pia.setViewportSize(DESK);
    assert.equal((await send(file)).status, 201);

    await section(ada, "Recibidos");
    await tab(ada).locator('[data-ui="clinic-received"] tbody tr').first().dblclick();
    await button(ada, "Es este paciente").waitFor();
    await shot(ada, "received");
    await onPhone(ada, "received");
    await button(ada, "Es este paciente").click();
    await tab(ada).getByText("No hay nada por revisar.").waitFor();

    const found = await fetch(`${base}/api/fhir/Patient/_search`, {
      method: "POST",
      headers: { authorization: `Bearer ${key}` },
      body: new URLSearchParams({
        identifier: `https://hl7ecuador.org/fhir/ig/core/sid/cedula|${paper}`,
        birthdate: "1990-03-05",
      }),
    });
    assert.equal((await found.json()).total, 1);
  });

  test("a physician reads it apart, and brings another file", async () => {
    await section(dora, "Atención médica");
    await button(dora, "Atender sin cita").first().click();
    await tab(dora).getByPlaceholder("Buscar paciente").fill("Elsa Repetida");
    await tab(dora).locator('[data-ui="clinic-finder"] button').first().click();
    await shot(dora, "why");
    await button(dora, "Ver la historia").click();
    // While attending it is only read.
    await tab(dora).getByRole("tab", { name: "Atenciones anteriores" }).click();
    await tab(dora).locator('[data-ui="clinic-foreign"]').waitFor();
    assert.equal(await button(dora, "Añadir un archivo").count(), 0);
    await shot(dora, "care");
    await query(
      `insert into clinic_service (id, org_id, name, code, created_at)
       values ($1, $1, 'Servicio inventado', 'INV', $2)`,
      [org, Date.now()],
    );
    await query(
      `insert into clinic_catalog (kind, id, org_id, name, code, created_at)
       values ('professional', $1, $1, 'Nadie Inventado', 'NAD', $2)`,
      [org, Date.now()],
    );
    await query(
      `insert into clinic_appointment (id, org_id, patient_id, service_id, professional_id,
         starts_at, minutes, status, stage, reason, notes, created_at)
       select $1, $1, id, $1, $1, $2::bigint, 30, 'arrived', 'ready', '', '', $2::bigint
       from clinic_patient where org_id = $1 and joined_to is null`,
      [org, Date.now()],
    );
    await dora.reload();
    await section(dora, "Atención médica");
    await tab(dora).locator('[data-ui="clinic-care-waiting"] tbody tr').first().click();
    await button(dora, "Historia clínica").click();
    const one = tab(dora).locator('[data-ui="clinic-foreign"]');
    await one.getByRole("button", { name: "Leer" }).click();
    await one.getByText("Penicilina inventada").waitFor();
    await one.getByText("Descartado").waitFor();
    await one.getByText(/Device \(1\)/).waitFor();
    await one.scrollIntoViewIfNeeded();
    await shot(dora, "foreign");
    await onPhone(dora, "foreign");
    await button(dora, "Añadir un archivo").click();
    const add = tab(dora).locator('[data-ui="clinic-foreign-add"]');
    await add.getByLabel("De dónde viene").fill("Clínica Inventada");
    await add.locator('input[type="file"]').setInputFiles({
      name: "otra.json",
      mimeType: "application/json",
      buffer: Buffer.from(
        JSON.stringify({
          resourceType: "Bundle",
          entry: [
            {
              resource: {
                resourceType: "Patient",
                name: [{ given: ["Otra"], family: "Distinta" }],
                birthDate: "1950-01-01",
              },
            },
          ],
        }),
      ),
    });
    await add.getByRole("button", { name: "Añadir a su historia" }).click();
    await dora.getByText(/¿Seguro que es Elsa/).waitFor();
    await shot(dora, "doubt");
    await dora.getByRole("button", { name: "Sí, es la misma persona" }).click();
    await one.nth(1).waitFor();
  });

  test("nothing broke on the way", () => assert.deepEqual(errors, []));
});
