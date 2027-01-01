import { form008, type Form008, type Form008Source } from "@/domain/clinic-form-008";
import { Sheets } from "./Form008";
import { timeOf } from "./nursing-draft";
import { printForm } from "./print-form";
import { dayAt } from "./when";

/** Printed, and what it went without. */
export function printForm008(
  source: Form008Source,
): (Form008["gaps"] | Form008["missing"])[number][] {
  const filled = form008(source, { day: dayAt, time: timeOf });
  printForm("008", filled, <Sheets of={filled} />);
  return [...filled.gaps, ...filled.missing];
}
