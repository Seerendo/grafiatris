import { documentCode, documentKey, type PatientData, type PatientDocument } from "./clinic.ts";
import { PATIENT_FIELDS } from "./clinic-fields.ts";
import { COUNTRIES } from "./clinic-standards.ts";

/** What a document has to be like, so another system knows the same person by it. */

/** The line of the catalogue that is the identity card of Ecuador. */
const CARD = "national";
/** That of whoever has nothing to show: a code made here, or the one they were given before. */
export const PROVISIONAL = "provisional";

/** Those of the provinces, and 30 for who was registered abroad. */
const PROVINCE = /^(0[1-9]|1\d|2[0-4]|30)/;
/** Ten digits, and the last one comes out of the others (modulo 10). */
export function validCard(number: string): boolean {
  if (!/^\d{10}$/.test(number) || !PROVINCE.test(number)) return false;
  const sum = [...number.slice(0, 9)].reduce((total, digit, at) => {
    const one = Number(digit) * (at % 2 ? 1 : 2);
    return total + (one > 9 ? one - 9 : one);
  }, 0);
  return (10 - (sum % 10)) % 10 === Number(number[9]);
}
/** Of who pays taxes. Its check digit changed with the years, so it is not looked at. */
export const validTaxId = (number: string): boolean =>
  /^\d{13}$/.test(number) && PROVINCE.test(number) && !number.endsWith("000");

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** One made by a program, or that of 17 letters and digits of the ministry. */
const validProvisional = (number: string): boolean =>
  UUID_V4.test(number) || /^[A-ZÑ0-9]{17}$/i.test(number);

export const isCard = (one: Pick<PatientDocument, "type" | "code">): boolean =>
  one.type === CARD && documentCode({ ...one, number: "" }) === "NI";
/** Two countries may give the same number, so a passport says whose it is. */
export const isPassport = (one: Pick<PatientDocument, "type" | "code">): boolean =>
  documentCode({ ...one, number: "" }) === "PPN";

/** As it is kept: without what only separates it. */
export function tidyPaper(one: PatientDocument): PatientDocument {
  const { country, ...rest } = one;
  if (isCard(one)) return { ...rest, number: documentKey(one.number) };
  if (isPassport(one))
    return {
      ...rest,
      number: documentKey(one.number).toUpperCase(),
      ...(country ? { country } : {}),
    };
  if (one.type === PROVISIONAL)
    return {
      ...rest,
      number: UUID_V4.test(one.number) ? one.number.toLowerCase() : one.number.toUpperCase(),
    };
  return rest;
}

export const samePaper = (one: PatientDocument, other: PatientDocument): boolean =>
  one.type === other.type &&
  documentKey(one.number) === documentKey(other.number) &&
  (one.country ?? "") === (other.country ?? "");

const BAD_CARD =
  "La cédula no es válida: revisa los 10 dígitos. Si es de otro país, elige otro tipo de documento.";
export type PaperFault = { field: "number" | "country"; said: string };
/** What is wrong with one, if anything. What was kept before this was asked is left as it is. */
export function paperFault(
  one: PatientDocument,
  had: readonly PatientDocument[] = [],
): PaperFault | undefined {
  if (!documentKey(one.number) || had.some((other) => samePaper(one, other))) return undefined;
  if (isCard(one) && !validCard(documentKey(one.number)))
    return { field: "number", said: BAD_CARD };
  if (one.type === PROVISIONAL && !validProvisional(one.number.trim()))
    return { field: "number", said: "El código provisional tiene 17 letras o números." };
  if (isPassport(one) && !COUNTRIES.includes(one.country ?? ""))
    return { field: "country", said: "Elige el país que lo emitió." };
  return undefined;
}

/** The cards of who answers for them and of who holds their insurance, by their field. */
export function cardFaults(data: PatientData, had?: PatientData): string[] {
  return ["repPaper", "holderPaper"].filter((key) => {
    const number = data.more[key];
    const field = PATIENT_FIELDS.find((one) => one.key === key);
    return (
      number &&
      (field?.when?.(data) ?? true) &&
      data.more[`${key}Type`] === CARD &&
      (had?.more[key] !== number || had.more[`${key}Type`] !== CARD) &&
      !validCard(documentKey(number))
    );
  });
}
export const CARD_FAULT = BAD_CARD;
