import { UserPlus, UserX } from "lucide-react";
import { useRef, useState } from "react";
import { t } from "@/app/i18n";
import { useMe } from "@/app/me";
import type { InTab } from "@/components/clinic/ClinicScreen";
import { NoMatch } from "@/components/clinic/parts";
import { DataTable } from "@/components/modules/DataTable";
import { ROW, TextInput } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { Bar, ListPage } from "@/components/modules/ListPage";
import { Part } from "@/components/modules/parts";
import { useSending } from "@/components/modules/sending";
import { useUnsaved } from "@/components/modules/tabs";
import { BAR, PRIMARY } from "@/components/modules/text";
import type { Column } from "@/components/modules/use-columns";
import { SearchField } from "@/components/ui/SearchField";
import { Sure } from "@/components/ui/Sure";
import { foldText } from "@/domain/search-text";
import {
  accountActive,
  accountAdmin,
  accountCreate,
  accountList,
  accountReset,
} from "@/server/accounts.functions";
import { NoRows, Tag, useDoing, useRead, Wrong } from "./parts";

type Account = {
  id: string;
  name: string;
  login: string;
  active: boolean;
  admin: boolean;
  mustChange: boolean;
};
const COLUMNS: Column<Account>[] = [
  { id: "name", name: "Nombre", cell: (one) => one.name, long: true },
  { id: "login", name: "Usuario", cell: (one) => one.login },
  {
    id: "admin",
    name: "Administración",
    cell: (one) => (one.admin ? t("Administra la instalación") : ""),
  },
  {
    id: "state",
    name: "Estado",
    cell: (one) => (
      <span className="flex gap-2">
        <Tag bad={!one.active}>{one.active ? t("Activa") : t("Desactivada")}</Tag>
        {one.mustChange ? <Tag>{t("Sin contraseña propia")}</Tag> : null}
      </span>
    ),
  },
];

/** The accounts of the installation: who comes in, and nothing of what they see. */
export function Accounts({ seen, onChanged, onTell }: InTab) {
  const me = useMe()?.id;
  const { said, error, again } = useRead(() => accountList({ data: {} }), seen);
  const doing = useDoing(async () => {
    await again();
    onChanged();
  });
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("");
  const [making, setMaking] = useState(false);
  /** Shown once: it is not kept anywhere. */
  const [given, setGiven] = useState<{ login: string; password: string } | null>(null);
  const [asking, setAsking] = useState<"reset" | "admin" | "off" | null>(null);
  const wanted = foldText(query.trim());
  const shown = said?.accounts.filter((one) =>
    foldText(`${one.name} ${one.login}`).includes(wanted),
  );
  const one = shown?.find(({ id }) => id === picked);
  // Out of what is shown it is let go, with what was being asked of it: it does not come back alone.
  if (shown && picked && !one) {
    setPicked("");
    setAsking(null);
  }
  const help = useRef<HTMLParagraphElement>(null);
  return (
    <>
      {making ? (
        <NewAccount
          onTell={onTell}
          onBack={() => setMaking(false)}
          onMade={(made) => {
            setGiven(made);
            setMaking(false);
            onChanged();
          }}
        />
      ) : null}
      <div className={making ? "hidden" : "h-full"}>
        <ListPage
          tools={
            <>
              <SearchField
                value={query}
                onChange={setQuery}
                placeholder={t("Buscar cuentas")}
                className="h-11 min-w-52 flex-1"
              />
              <button type="button" onClick={() => setMaking(true)} className={PRIMARY}>
                <UserPlus className="size-4" aria-hidden="true" />
                {t("Nueva cuenta")}
              </button>
            </>
          }
          bar={
            <>
              {given ? (
                <p
                  role="status"
                  data-ui="given-password"
                  className="shrink-0 border-b border-line bg-accent/10 px-4 py-3 text-sm"
                >
                  {t("Contraseña de {0}, para entrar una vez:", { 0: given.login })}{" "}
                  <code className="font-mono text-base select-all">{given.password}</code>
                </p>
              ) : null}
              <Wrong>{doing.error || error}</Wrong>
              <p
                ref={help}
                tabIndex={-1}
                data-ui="accounts-help"
                className="flex min-h-11 shrink-0 flex-wrap items-center gap-x-1 border-b border-line px-3 text-xs text-muted outline-none @3xl:min-h-8"
              >
                {one ? (
                  <>
                    {t("Pulsa Escape en la fila o")}
                    <button
                      type="button"
                      data-menu-skip
                      onClick={() => {
                        // This button goes away, and the focus on a row would choose it again.
                        help.current?.focus({ preventScroll: true });
                        setPicked("");
                      }}
                      className="min-h-11 text-accent underline underline-offset-2 @3xl:min-h-8"
                    >
                      {t("quita la selección")}
                    </button>
                  </>
                ) : (
                  t("Selecciona una fila para ver qué puedes hacer con esa cuenta.")
                )}
              </p>
              <Bar chosen={one && `${one.name} (${one.login})`}>
                {one && one.id !== me ? (
                  <>
                    <button
                      type="button"
                      disabled={doing.busy}
                      onClick={() => setAsking("reset")}
                      className={BAR}
                    >
                      {t("Restablecer la contraseña")}
                    </button>
                    <button
                      type="button"
                      disabled={doing.busy}
                      onClick={() => setAsking("admin")}
                      className={BAR}
                    >
                      {one.admin ? t("Quitar la administración") : t("Dar la administración")}
                    </button>
                    <button
                      type="button"
                      disabled={doing.busy}
                      onClick={() =>
                        one.active
                          ? setAsking("off")
                          : void doing.run(() =>
                              accountActive({ data: { userId: one.id, active: true } }),
                            )
                      }
                      className={`${BAR} ${one.active ? "border-danger/50! text-danger @3xl:ml-4" : ""}`}
                    >
                      {one.active ? (
                        <>
                          <UserX className="size-4 shrink-0" aria-hidden="true" />
                          {t("Desactivar")}
                        </>
                      ) : (
                        t("Activar")
                      )}
                    </button>
                  </>
                ) : null}
              </Bar>
            </>
          }
        >
          {!shown ? (
            <NoRows>{error ? "" : t("Cargando…")}</NoRows>
          ) : shown.length ? (
            <DataTable
              name="accounts"
              label={t("Cuentas")}
              columns={COLUMNS}
              rows={shown}
              keyOf={({ id }) => id}
              chosen={picked}
              onChoose={setPicked}
              // All that is said of an account is in its row.
              onOpen={({ id }) => setPicked(id)}
              closed={() => true}
            />
          ) : (
            <NoMatch
              text={t("Ninguna cuenta coincide con la búsqueda.")}
              onClear={() => setQuery("")}
            />
          )}
        </ListPage>
      </div>
      {asking === "reset" && one ? (
        <Sure
          title={t("¿Restablecer la contraseña de {0}?", { 0: one.login })}
          text={t("Sus roles esperan hasta que la dirección de cada centro los confirme.")}
          action={t("Restablecer")}
          onClose={() => setAsking(null)}
          onYes={async () => {
            const made = await doing.run(() => accountReset({ data: { userId: one.id } }));
            if (made) setGiven({ login: one.login, password: made.password });
            setAsking(null);
          }}
        />
      ) : null}
      {asking === "off" && one ? (
        <Sure
          title={t("¿Desactivar la cuenta de {0}?", { 0: one.login })}
          text={t(
            "{0} (usuario {1}) no podrá entrar y se cerrarán sus sesiones abiertas. Después puedes volver a activar la cuenta.",
            { 0: one.name, 1: one.login },
          )}
          action={t("Desactivar")}
          onClose={() => setAsking(null)}
          onYes={async () => {
            await doing.run(() => accountActive({ data: { userId: one.id, active: false } }));
            setAsking(null);
          }}
        />
      ) : null}
      {asking === "admin" && one ? (
        <Sure
          title={
            one.admin
              ? t("¿Quitar la administración a {0}?", { 0: one.login })
              : t("¿Dar la administración a {0}?", { 0: one.login })
          }
          text={t("Quien administra la instalación no puede tener un rol en un centro.")}
          action={one.admin ? t("Quitar") : t("Dar")}
          onClose={() => setAsking(null)}
          onYes={async () => {
            await doing.run(() => accountAdmin({ data: { userId: one.id, admin: !one.admin } }));
            setAsking(null);
          }}
        />
      ) : null}
    </>
  );
}

function NewAccount({
  onBack,
  onMade,
  onTell,
}: {
  onBack: () => void;
  onMade: (given: { login: string; password: string }) => void;
  onTell: (change: { dirty: boolean }) => void;
}) {
  const [name, setName] = useState("");
  const [login, setLogin] = useState("");
  const [tried, setTried] = useState(false);
  const { busy, error, send } = useSending();
  const dirty = Boolean(name || login);
  useUnsaved(dirty, onTell);
  return (
    <FormPage
      name="account-form"
      title={t("Nueva cuenta")}
      dirty={dirty}
      onBack={onBack}
      error={error}
      foot={
        <button type="submit" disabled={busy} className={PRIMARY}>
          {t("Crear cuenta")}
        </button>
      }
      onSubmit={(event) => {
        setTried(true);
        if (!name.trim() || !login.trim()) return;
        void send(event, async () => {
          const made = await accountCreate({ data: { name, login } });
          if (made.ok) onMade({ login: login.trim().toLowerCase(), password: made.password });
          return made;
        });
      }}
    >
      <Part title={t("Datos")}>
        <div className={ROW}>
          <TextInput
            label={t("Nombre y apellido")}
            required
            autoFocus
            most={120}
            value={name}
            onChange={setName}
            error={tried && !name.trim() ? t("Escribe el nombre.") : ""}
          />
          <TextInput
            label={t("Usuario")}
            required
            most={40}
            value={login}
            onChange={setLogin}
            error={tried && !login.trim() ? t("Escribe el usuario.") : ""}
          />
        </div>
      </Part>
    </FormPage>
  );
}
