/**
 * Estudios in the browser: whoever investigates sees no patient, asks for data, somebody else
 * approves it on a phone, and it is taken. Nobody here is a real person.
 *
 * Against the test stack of docker-compose.test.yml, whose key it reads to leave a file ready:
 * node --test tests/e2e/clinic-studies.e2e.mjs
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createCipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { after, before, describe, test } from "node:test";
import { launch, member, partsOn, query, signIn } from "./harness.mjs";

const FILE = "\uFEFFedad,sexo\r\n18-64,Mujer\r\n";
/** As server/crypto.ts seals it. */
function sealed(text) {
  const secret = execFileSync(
    "docker",
    ["compose", "-f", "docker-compose.test.yml", "exec", "-T", "app"].concat([
      "node",
      "-p",
      "require('fs').readFileSync('.data/secrets/GRAFIATRIS_ENCRYPTION_KEY','utf8').trim()",
    ]),
    { encoding: "utf8" },
  ).trim();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(secret).digest(), iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return ["v1", ...[iv, cipher.getAuthTag(), data].map((one) => one.toString("base64url"))].join(
    ":",
  );
}

describe("studies", { timeout: 200_000 }, () => {
  // What is in the log cannot be deleted, and neither can its centre: it stays.
  const org = `e2est-${Date.now().toString(36)}`;
  const errors = [];
  let browser;
  let ines;
  let who;
  const tab = (page) => page.locator('[data-ui="module-tab"]:visible');
  const button = (page, name) => tab(page).getByRole("button", { name, exact: true });
  const shot = async (page, name) => {
    if (process.env.E2E_SHOTS)
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/estudios-${name}.png` });
  };
  /** Nothing goes out of the side of the phone. */
  const fits = async (page) =>
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      "wider than the phone",
    );

  before(async () => {
    await partsOn("admission", "appointments", "nursing", "care");
    browser = await launch();
    await query("insert into app_org (id, name) values ($1, $1)", [org]);
    who = await member("ines", org, ["research"]);
    ines = (await signIn(browser, who)).page;
    ines.on("pageerror", (error) => errors.push(error.message));
  });
  after(async () => {
    await browser?.close();
  });

  test("whoever investigates has only that, and is told what is missing", async () => {
    const tree = ines.locator('[data-ui="clinic-tree"]');
    await tree.getByRole("button", { name: "Estudios", exact: true }).waitFor();
    for (const name of ["Pacientes", "Personas", "Atención médica", "Motivos de acceso"])
      assert.equal(await tree.getByRole("button", { name, exact: true }).count(), 0, name);
    await tab(ines).getByText("Todavía no hay estudios.").waitFor();
    await button(ines, "Nuevo estudio").click();
    await button(ines, "Pedir los datos").click();
    await tab(ines).getByText("Elige el primer mes.").waitFor();
    await tab(ines).getByLabel("Nombre del estudio").fill("Estudio inventado");
    await tab(ines).getByLabel("Para qué se usarán los datos").fill("Contar lo inventado");
    for (const name of ["Desde", "Hasta"]) {
      await tab(ines).getByRole("combobox", { name }).click();
      await ines.locator('[data-ui="pick"]').getByRole("option").first().click();
    }
    await shot(ines, "form");
    await ines.setViewportSize({ width: 375, height: 740 });
    await fits(ines);
    await shot(ines, "form-375");
    await ines.setViewportSize({ width: 1280, height: 860 });
    await button(ines, "Pedir los datos").click();
    await tab(ines)
      .getByText(/Hay muy pocos pacientes/)
      .waitFor();
  });

  test("somebody else approves it on a phone, and it is taken", async () => {
    const now = Date.now();
    const report = {
      patients: 240,
      rows: 310,
      leftPatients: 7,
      leftRows: 9,
      smallest: 12,
      groups: 14,
      detail: { age: "ten", sex: "shown", period: "none" },
      facts: ["diagnosis", "turn"],
      blurred: 21,
    };
    await query(
      `insert into clinic_study (id, org_id, title, purpose, from_month, to_month, report, file,
         digest, actor_id, actor_name, at, until)
       values ($1, $2, 'Estudio inventado', 'Contar lo inventado', '2026-01', '2026-06', $3, $4,
         $5, $6, $7, $8, $9)`,
      [
        randomUUID(),
        org,
        JSON.stringify(report),
        sealed(FILE),
        createHash("sha256").update(FILE).digest("hex"),
        who.userId,
        who.login,
        now,
        now + 86_400_000,
      ],
    );
    const pia = (await signIn(browser, await member("pia", org, ["privacy"]))).page;
    pia.on("pageerror", (error) => errors.push(error.message));
    await pia.setViewportSize({ width: 375, height: 740 });
    await pia.getByRole("button", { name: "Menú", exact: true }).click();
    await pia
      .locator('[data-ui="clinic-tree"]')
      .getByRole("button", { name: "Estudios", exact: true })
      .click();
    await tab(pia).locator('[data-ui="clinic-studies"] tbody tr').first().click();
    await shot(pia, "list-375");
    await button(pia, "Ver estudio").click();
    await tab(pia).getByText("8,3").waitFor();
    await fits(pia);
    await shot(pia, "review-375");
    assert.equal(await button(pia, "Descargar archivo").count(), 0);
    await button(pia, "Rechazar").click();
    await tab(pia).getByText("Escribe por qué lo rechazas.").waitFor();
    await button(pia, "Aprobar").click();
    await tab(pia).getByText("Aprobado").first().waitFor();
    assert.equal(await button(pia, "Aprobar").count(), 0);

    await ines.reload();
    await tab(ines).locator('[data-ui="clinic-studies"] tbody tr').first().dblclick();
    await button(ines, "Descargar archivo").waitFor();
    await shot(ines, "approved");
    const [taken] = await Promise.all([
      ines.waitForEvent("download"),
      button(ines, "Descargar archivo").click(),
    ]);
    assert.equal(taken.suggestedFilename(), "estudio-2026-01-2026-06.csv");
    assert.equal(await readFile(await taken.path(), "utf8"), FILE);
  });

  test("nothing broke on the way", () => assert.deepEqual(errors, []));
});
