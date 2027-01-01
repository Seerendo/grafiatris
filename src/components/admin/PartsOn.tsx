import { t } from "@/app/i18n";
import type { InTab } from "@/components/clinic/ClinicScreen";
import { LIST } from "@/components/modules/text";
import { Switch } from "@/components/ui/Switch";
import { partList, partSet } from "@/server/accounts.functions";
import { useDoing, useRead, Wrong } from "./parts";

const NAMES: Record<string, string> = {
  admission: "Admisión",
  appointments: "Citas",
  nursing: "Enfermería",
  care: "Atención médica",
  emergency: "Emergencia",
  exchange: "Otros sistemas",
};

/** Which parts are on, for every centre. */
export function PartsOn({ seen }: InTab) {
  const { said, error, again } = useRead(() => partList({ data: {} }), seen);
  const doing = useDoing(again);
  return (
    <div className="flex h-full flex-col">
      <Wrong>{doing.error || error}</Wrong>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <ul data-ui="parts" aria-label={t("Partes")} className={LIST}>
          {Object.entries(NAMES).map(([id, name]) => (
            <li key={id} className="flex min-h-14 items-center gap-4 px-4 py-2 text-sm">
              <span className="flex-1 font-medium">{t(name)}</span>
              <Switch
                ariaLabel={t(name)}
                checked={said?.parts.find((one) => one.id === id)?.enabled ?? false}
                disabled={!said || doing.busy}
                onChange={(enabled) => void doing.run(() => partSet({ data: { id, enabled } }))}
              />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
