import { form002, type Form002, type Form002Source } from "@/domain/clinic-form-002";
import { Sheets } from "./Form002";
import { timeOf } from "./nursing-draft";
import { printForm } from "./print-form";
import { dayAt } from "./when";

/** Printed, and what it went without. */
export function printForm002(source: Form002Source): Form002["gaps"] {
  const filled = form002(source, { day: dayAt, time: timeOf });
  printForm("002", filled, <Sheets of={filled} />);
  return filled.gaps;
}
