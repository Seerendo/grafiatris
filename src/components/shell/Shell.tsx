import { Building2, CircleUser, HeartPulse, RefreshCw, ServerCog } from "lucide-react";
import { useState } from "react";
import { getLocale, setLocale, t } from "@/app/i18n";
import { signOut } from "@/app/me";
import { leaveScreen, refreshScreen } from "@/app/screen";
import { chooseTone, readTone, type Tone } from "@/app/tone";
import { NewPassword } from "@/components/access/NewPassword";
import { AdminScreen } from "@/components/admin/AdminScreen";
import { TeamScreen } from "@/components/admin/TeamScreen";
import { Mark } from "@/components/brand/Mark";
import { ClinicScreen } from "@/components/clinic/ClinicScreen";
import { Empty } from "@/components/clinic/parts";
import { MenuButton } from "@/components/ui/MenuButton";
import { Modal } from "@/components/ui/Modal";
import type { Me } from "@/domain/accounts";
import { LOCALES } from "@/domain/i18n";

const PLACES = {
  care: { name: "Atención", icon: HeartPulse },
  team: { name: "Equipo", icon: Building2 },
  admin: { name: "Instalación", icon: ServerCog },
} as const;
type Place = keyof typeof PLACES;
const TONE_NAMES: Record<Tone, string> = {
  system: "El del equipo",
  light: "Claro",
  dark: "Oscuro",
};

/** What is around every screen: where to go, and who is in. */
export function Shell({ me }: { me: Me }) {
  const places: Place[] = [
    ...(me.works ? (["care"] as const) : []),
    ...(me.directs.length ? (["team"] as const) : []),
    ...(me.admin ? (["admin"] as const) : []),
  ];
  const [wanted, setWanted] = useState<Place>("care");
  const [changing, setChanging] = useState(false);
  const [stuck, setStuck] = useState(false);
  const place = places.includes(wanted) ? wanted : places[0];
  const button =
    "inline-flex h-11 shrink-0 items-center gap-2 rounded-md px-3 text-sm hover:bg-elevated";
  const account = () => {
    const tone = readTone();
    return [
      {
        label: t("Tema"),
        items: (Object.keys(TONE_NAMES) as Tone[]).map((one) => ({
          label: t(TONE_NAMES[one]),
          checked: one === tone,
          onClick: () => chooseTone(one),
        })),
      },
      {
        label: t("Idioma"),
        items: LOCALES.map(({ id, label }) => ({
          label,
          checked: id === getLocale(),
          onClick: () => leaveScreen(() => setLocale(id)),
        })),
      },
      { label: t("Cambiar la contraseña"), onClick: () => setChanging(true) },
      {
        label: t("Salir"),
        onClick: () => leaveScreen(() => void signOut().then((out) => setStuck(!out))),
      },
    ];
  };
  return (
    <div data-ui="shell" className="flex h-full flex-col bg-bg text-fg">
      <header className="flex shrink-0 items-center gap-1 border-b border-line bg-surface px-2 short:h-11">
        <span className="flex items-center gap-2 pr-2 font-semibold">
          <Mark />
          <span className="hidden sm:inline">Grafiatris</span>
        </span>
        <nav aria-label={t("Lugares")} className="flex min-w-0 flex-1 gap-1 overflow-x-auto py-1">
          {places.length > 1
            ? places.map((one) => {
                const { name, icon: Icon } = PLACES[one];
                return (
                  <button
                    key={one}
                    type="button"
                    aria-current={one === place ? "page" : undefined}
                    onClick={() => (one === place ? undefined : leaveScreen(() => setWanted(one)))}
                    className={`${button} ${one === place ? "bg-accent/15" : "text-muted"}`}
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    {t(name)}
                  </button>
                );
              })
            : null}
        </nav>
        <button
          type="button"
          aria-label={t("Actualizar")}
          title={t("Actualizar")}
          onClick={refreshScreen}
          className={button}
        >
          <RefreshCw className="size-4" aria-hidden="true" />
        </button>
        <MenuButton title={me.login} items={account} className={button}>
          <CircleUser className="size-4" aria-hidden="true" />
          <span className="max-w-40 truncate">{me.name}</span>
        </MenuButton>
      </header>
      {stuck ? (
        <p role="alert" className="border-b border-line px-4 py-2 text-sm text-danger">
          {t("No se pudo salir: el servidor no responde.")}
        </p>
      ) : null}
      <main className="min-h-0 flex-1">
        {place === "care" ? <ClinicScreen /> : null}
        {place === "team" ? <TeamScreen directs={me.directs} me={me.id} /> : null}
        {place === "admin" ? <AdminScreen me={me.id} /> : null}
        {place ? null : <Empty text={t("Todavía no tienes un rol en ningún centro.")} />}
      </main>
      {changing ? (
        <Modal title={t("Cambiar la contraseña")} onClose={() => setChanging(false)} closable>
          <NewPassword onDone={() => setChanging(false)} />
        </Modal>
      ) : null}
    </div>
  );
}
