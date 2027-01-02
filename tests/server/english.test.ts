import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { translate } from "../../src/domain/i18n.ts";
import { MODULES, ROLES } from "../../src/domain/permissions.ts";

/** What is the same in both languages, or is a name. */
const SAME = new Set([
  "Total",
  "Color",
  "No",
  "Hospital",
  "Rectal",
  "General",
  "Roles",
  "{0} min",
  "{0} h",
  "{0} h {1} min",
  "Glasgow",
]);

test("everything the interface says is there in English", () => {
  const missing = new Set<string>();
  for (const file of globSync("src/**/*.{ts,tsx}")) {
    if (/i18n/.test(file)) continue;
    const text = readFileSync(file, "utf8");
    for (const [, said] of text.matchAll(
      /(?:\bt|AccountError|ClinicError)\(\s*"((?:[^"\\]|\\.)*)"/g,
    ))
      if (!SAME.has(said!) && translate("en", said!) === said) missing.add(said!);
  }
  for (const { name, about } of [
    ...MODULES,
    ...MODULES.flatMap(({ abilities }) => abilities),
    ...Object.values(ROLES),
  ].map((one) => ({ about: "", ...one })))
    for (const said of [name, about]) if (said && translate("en", said) === said) missing.add(said);
  assert.deepEqual([...missing], []);
});
