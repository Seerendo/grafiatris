import type { Form002Source } from "@/domain/clinic-form-002";
import type { ClinicContext } from "./door";
import { readForm } from "./form";

export async function readForm002(
  context: ClinicContext,
  id: string,
): Promise<{ source: Form002Source }> {
  const { source, read } = await readForm(context, id, "visit");
  return { source: { ...source, nursing: read.nursing } };
}
