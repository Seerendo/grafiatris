import { z } from "zod";
import {
  ALLERGENS,
  ALLERGY_ANSWERS,
  BACKGROUNDS,
  BLOODS,
  BOXES,
  PRIORITY_GROUPS,
  RISKS,
  SEVERITIES,
} from "@/domain/clinic-care";
import { AIRS, AWARENESS, POSITIONS, TEMPERATURE_WAYS, VITAL_IDS } from "@/domain/clinic-nursing";
import { storableText } from "@/domain/storable";

/** What the attentions are sent as. */
export const id = z.string().min(1).max(80);
export const moment = z.number().int().min(0).max(8_640_000_000_000);
export const text = (most: number) => z.string().trim().max(most).transform(storableText);
export const takeShape = z.object({
  id: z.uuid(),
  at: moment,
  values: z.partialRecord(z.enum(VITAL_IDS), z.number().min(0).max(1_000)),
  way: z.enum(TEMPERATURE_WAYS).optional(),
  position: z.enum(POSITIONS).optional(),
  awareness: z.enum(AWARENESS).optional(),
  air: z.enum(AIRS).optional(),
  missing: text(300).optional(),
  note: text(500).optional(),
});
export const whereShape = z.object({ outside: z.boolean(), placeId: id.optional() });
export const needed = (most: number) => text(most).pipe(z.string().min(1));
/** A list of them, each once. */
export const once = <T extends z.ZodRawShape>(
  shape: T,
  key: keyof z.infer<z.ZodObject<T>> & string,
) =>
  z
    .array(z.object(shape))
    .max(40)
    .refine(
      (list) =>
        new Set(list.map((one) => (one as Record<string, unknown>)[key])).size === list.length,
    );
/** Whether it is one is said in words to who writes it. */
export const since = z.string().trim().max(10);
export const atc = z.string().trim().toUpperCase().max(7);
export const backgroundShape = z.object({
  allergies: z.enum(ALLERGY_ANSWERS).optional(),
  blood: z.enum(BLOODS).optional(),
  add: once(
    {
      id: z.uuid(),
      kind: z.enum(BACKGROUNDS),
      text: needed(300),
      note: text(1_000),
      relativeId: id.optional(),
      allergen: z.enum(ALLERGENS).optional(),
      risk: z.enum(RISKS).optional(),
      reaction: text(300).optional(),
      severity: z.enum(SEVERITIES).optional(),
      code: z.string().max(12).optional(),
      since: since.optional(),
      atc: atc.optional(),
      group: z.enum(PRIORITY_GROUPS).optional(),
      box: z.enum(BOXES).optional(),
    },
    "id",
  ),
  end: once({ id: z.uuid(), why: needed(500) }, "id"),
});
