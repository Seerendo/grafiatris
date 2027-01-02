/**
 * What the browser tests share: people with a role in a centre, who come in through the login as
 * anybody does, and reads of the database. Each file makes its own people. Nobody here is real.
 */
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

export const base = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:18090").replace(/\/+$/, "");
export const playwright = await import(process.env.E2E_PLAYWRIGHT ?? "playwright");
export const engines = (process.env.E2E_BROWSERS ?? "chromium").split(",");
export const WAIT = Number(process.env.E2E_WAIT ?? 30_000);
export const PASSWORD = "Prueba-Local-2026";
const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://grafiatris:grafiatris@127.0.0.1:15433/grafiatris";

export async function query(text, values = []) {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return (await client.query(text, values)).rows;
  } finally {
    await client.end();
  }
}

export async function until(check, label, ms = WAIT) {
  const deadline = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`timed out: ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

export const launch = () =>
  playwright.chromium.launch({ ...(engines.includes("chrome") ? { channel: "chrome" } : {}) });

/** An account with a password of its own and, in a centre, its roles. */
export async function member(prefix, org, roles = []) {
  const login = `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const userId = randomUUID();
  await query(`insert into "user" (id, name, email, "emailVerified") values ($1, $2, $3, true)`, [
    userId,
    login,
    `${login}@grafiatris.invalid`,
  ]);
  await query(
    `insert into account (id, "accountId", "providerId", "userId", password, "updatedAt")
     values ($1, $2, 'credential', $2, $3, now())`,
    [randomUUID(), userId, await hashPassword(PASSWORD)],
  );
  await query("insert into app_person (user_id, login, must_change) values ($1, $2, false)", [
    userId,
    login,
  ]);
  for (const role of roles)
    await query("insert into app_org_member (org_id, user_id, role_id) values ($1, $2, $3)", [
      org,
      userId,
      role,
    ]);
  return { userId, login };
}

/** Until nothing slides: how long that takes is for the machine to say. */
export const still = (page) =>
  page.evaluate(async () => {
    const places = () =>
      [...document.querySelectorAll("*")]
        .filter((one) => one.scrollWidth > one.clientWidth)
        .map((one) => one.scrollLeft)
        .join();
    const frame = () => new Promise((next) => requestAnimationFrame(next));
    await new Promise((next) => setTimeout(next, 100));
    for (let last = "", same = 0, at = 0; same < 10 && at < 600; at += 1) {
      await frame();
      const now = places();
      same = now === last ? same + 1 : 0;
      last = now;
    }
  });

/** Somebody found in the window of a page that looks for them, and taken. */
export async function findIn(page, name) {
  const found = page.getByRole("dialog").locator('[data-ui="clinic-finder"] tbody tr');
  await found.filter({ hasText: name }).first().dblclick();
  await page.getByRole("dialog").waitFor({ state: "detached" });
}

/** The parts that are on, and no other. */
export const partsOn = (...parts) => query("update app_part set enabled = id = any($1)", [parts]);

export async function enter(page, login, password = PASSWORD) {
  await page.getByLabel("Usuario", { exact: true }).fill(login);
  await page.getByLabel("Contraseña", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

export async function signIn(browser, who) {
  // The day of the browser is the one the tests write, at any hour and wherever they run.
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
    timezoneId: "UTC",
    locale: "es",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT);
  await page.goto(`${base}/`);
  await enter(page, who.login);
  await page.locator('[data-ui="shell"]').waitFor();
  return { context, page };
}

/** An identity card that passes its check, and is nobody's: of the 30, the same for the same text. */
export const card = (text) => {
  let seed = 7;
  for (const letter of text) seed = (seed * 31 + letter.codePointAt(0)) % 1_000_000;
  const start = `300${String(seed).padStart(6, "0")}`;
  const sum = [...start].reduce((total, digit, at) => {
    const one = Number(digit) * (at % 2 ? 1 : 2);
    return total + (one > 9 ? one - 9 : one);
  }, 0);
  return `${start}${(10 - (sum % 10)) % 10}`;
};
