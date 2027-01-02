import { useState } from "react";
import { t } from "@/app/i18n";
import type { InTab } from "@/components/clinic/ClinicScreen";
import { LIST } from "@/components/modules/text";
import { Sure } from "@/components/ui/Sure";
import { Switch } from "@/components/ui/Switch";
import { partList, partSet } from "@/server/accounts.functions";
import { NoRows, useDoing, useRead, Wrong } from "./parts";

const NAMES: Record<string, string> = {
  admission: "Admisión",
  appointments: "Citas",
  nursing: "Enfermería",
  care: "Atención médica",
  emergency: "Emergencia",
  exchange: "Otros sistemas",
};

/** Which parts are on, for every centre: each change is kept at once, and turning one off asks first. */
export function PartsOn({ seen }: InTab) {
  const { said, error, again } = useRead(() => partList({ data: {} }), seen);
  const doing = useDoing(again);
  const [ending, setEnding] = useState("");
  /** The last one that was kept. */
  const [kept, setKept] = useState("");
  const turn = async (id: string, enabled: boolean) => {
    setKept("");
    if (await doing.run(() => partSet({ data: { id, enabled } }))) setKept(id);
  };
  const isOn = (id: string) => said?.parts.find((one) => one.id === id)?.enabled;
  const name = t(NAMES[ending] ?? "");
  return (
    <div className="flex h-full flex-col">
      <Wrong>{doing.error || error}</Wrong>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div data-ui="parts-about" className="space-y-1 text-sm">
          <p className="font-medium">
            {t("Estos módulos se activan o desactivan para todos los centros de la instalación.")}
          </p>
          <p className="text-muted">
            {t(
              "Cada cambio se guarda al momento, sin un botón de guardar. Desactivar un módulo no borra sus datos: vuelven a verse al activarlo.",
            )}
          </p>
        </div>
        {/* Until it is known how they are, none is said to be off. */}
        {said ? (
          <ul data-ui="parts" aria-label={t("Partes")} aria-busy={doing.busy} className={LIST}>
            {Object.entries(NAMES).flatMap(([id, name]) => {
              const on = isOn(id);
              if (on === undefined) return [];
              return [
                <li key={id} className="flex min-h-14 items-center gap-4 px-4 py-2 text-sm">
                  <span className="min-w-0 flex-1 font-medium">{t(name)}</span>
                  <span aria-hidden="true" className="text-xs text-muted">
                    {on ? t("Activado") : t("Desactivado")}
                  </span>
                  <Switch
                    ariaLabel={t(name)}
                    checked={on}
                    disabled={doing.busy}
                    onChange={(enabled) => (enabled ? void turn(id, true) : setEnding(id))}
                  />
                </li>,
              ];
            })}
          </ul>
        ) : (
          <NoRows>{error ? "" : t("Cargando…")}</NoRows>
        )}
        <p role="status" data-ui="parts-kept" className="min-h-5 text-sm text-muted">
          {doing.busy
            ? t("Guardando…")
            : kept && isOn(kept) !== undefined
              ? t(
                  isOn(kept)
                    ? "Guardado: {0} está activado en todos los centros."
                    : "Guardado: {0} está desactivado en todos los centros.",
                  { 0: t(NAMES[kept]!) },
                )
              : ""}
        </p>
      </div>
      {ending ? (
        <Sure
          title={t("¿Desactivar {0} en todos los centros?", { 0: name })}
          text={t(
            "{0} dejará de estar disponible al momento en todos los centros de la instalación, también para quien lo esté usando. Sus datos se conservan y puedes volver a activarlo.",
            { 0: name },
          )}
          action={t("Desactivar")}
          onClose={() => setEnding("")}
          onYes={async () => {
            await turn(ending, false);
            setEnding("");
          }}
        />
      ) : null}
    </div>
  );
}
