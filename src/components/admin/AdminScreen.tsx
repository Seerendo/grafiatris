import { KeyRound, Plus, ShieldCheck, ShieldOff, UserCheck, UserX } from "lucide-react";
import { useState, type FormEvent } from "react";
import { t } from "@/app/i18n";
import { INPUT } from "@/components/modules/fields";
import { Field } from "@/components/modules/parts";
import { BAR, PRIMARY } from "@/components/modules/text";
import { MenuButton } from "@/components/ui/MenuButton";
import { SearchField } from "@/components/ui/SearchField";
import { Select } from "@/components/ui/Select";
import { Sure } from "@/components/ui/Sure";
import { Switch } from "@/components/ui/Switch";
import { foldText } from "@/domain/search-text";
import {
  accountActive,
  accountAdmin,
  accountCreate,
  accountList,
  accountReset,
  activityList,
  centreCreate,
  centreDirector,
  centreList,
  partList,
  partSet,
} from "@/server/accounts.functions";
import { Activity, Block, Row, Rows, Screen, Tag, useDoing, useRead } from "./parts";

type Account = { id: string; name: string; login: string; active: boolean; admin: boolean };
const PART_NAMES: Record<string, string> = {
  admission: "Admisión",
  appointments: "Citas",
  nursing: "Enfermería",
  care: "Atención médica",
};

/** Accounts, centres and parts: what running an installation is, with no patient in it. */
export function AdminScreen({ me }: { me: string }) {
  const accounts = useRead(() => accountList({ data: {} }), "accounts");
  const centres = useRead(() => centreList({ data: {} }), "centres");
  const both = async () => {
    await Promise.all([accounts.again(), centres.again()]);
  };
  return (
    <Screen>
      <Accounts
        me={me}
        accounts={accounts.said?.accounts ?? []}
        error={accounts.error}
        again={both}
      />
      <Centres
        accounts={accounts.said?.accounts ?? []}
        centres={centres.said?.centres ?? []}
        error={centres.error}
        again={both}
      />
      <Parts />
      <Activity about="all" read={(before) => activityList({ data: { before } })} />
    </Screen>
  );
}

function Accounts({
  me,
  accounts,
  error,
  again,
}: {
  me: string;
  accounts: (Account & { mustChange: boolean })[];
  error: string;
  again: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [login, setLogin] = useState("");
  const [query, setQuery] = useState("");
  /** Shown once: it is not kept anywhere. */
  const [given, setGiven] = useState<{ login: string; password: string } | null>(null);
  const [asking, setAsking] = useState<{ account: Account; what: "reset" | "admin" } | null>(null);
  const doing = useDoing(again);
  const create = async (event: FormEvent) => {
    event.preventDefault();
    const made = await doing.run(() => accountCreate({ data: { name, login } }));
    if (!made) return;
    setGiven({ login: login.trim().toLowerCase(), password: made.password });
    setName("");
    setLogin("");
  };
  const wanted = foldText(query);
  return (
    <Block title={t("Cuentas")} error={doing.error || error}>
      <form onSubmit={(event) => void create(event)} className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <Field label={t("Nombre y apellido")}>
            <input
              required
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={INPUT}
            />
          </Field>
        </div>
        <div className="min-w-40 flex-1">
          <Field label={t("Usuario")}>
            <input
              required
              maxLength={40}
              autoCapitalize="none"
              spellCheck={false}
              value={login}
              onChange={(event) => setLogin(event.target.value)}
              className={INPUT}
            />
          </Field>
        </div>
        <button type="submit" disabled={doing.busy} className={PRIMARY}>
          <Plus className="size-4" aria-hidden="true" />
          {t("Crear cuenta")}
        </button>
      </form>
      {given ? (
        <p
          role="status"
          data-ui="given-password"
          className="rounded-md border border-accent/50 bg-surface p-3 text-sm"
        >
          {t("Contraseña de {0}, para entrar una vez:", { 0: given.login })}{" "}
          <code className="font-mono text-base select-all">{given.password}</code>
        </p>
      ) : null}
      {accounts.length > 8 ? (
        <SearchField value={query} onChange={setQuery} placeholder={t("Buscar cuentas")} />
      ) : null}
      <Rows name="accounts">
        {accounts
          .filter((one) => foldText(`${one.name} ${one.login}`).includes(wanted))
          .map((one) => (
            <Row key={one.id}>
              <span className="min-w-0 flex-1">
                <span className="font-medium">{one.name}</span>{" "}
                <span className="text-muted">{one.login}</span>
              </span>
              {one.admin ? <Tag>{t("Administra la instalación")}</Tag> : null}
              {one.mustChange ? <Tag>{t("Sin contraseña propia")}</Tag> : null}
              {one.active ? null : <Tag bad>{t("Desactivada")}</Tag>}
              {one.id === me ? null : (
                <MenuButton
                  label={t("Acciones de {0}", { 0: one.login })}
                  className={BAR}
                  items={() => [
                    {
                      label: t("Restablecer la contraseña"),
                      icon: KeyRound,
                      onClick: () => setAsking({ account: one, what: "reset" }),
                    },
                    {
                      label: one.admin ? t("Quitar la administración") : t("Dar la administración"),
                      icon: one.admin ? ShieldOff : ShieldCheck,
                      onClick: () => setAsking({ account: one, what: "admin" }),
                    },
                    {
                      label: one.active ? t("Desactivar") : t("Activar"),
                      icon: one.active ? UserX : UserCheck,
                      onClick: () =>
                        void doing.run(() =>
                          accountActive({ data: { userId: one.id, active: !one.active } }),
                        ),
                    },
                  ]}
                >
                  {t("Acciones")}
                </MenuButton>
              )}
            </Row>
          ))}
      </Rows>
      {asking?.what === "reset" ? (
        <Sure
          title={t("¿Restablecer la contraseña de {0}?", { 0: asking.account.login })}
          text={t("Sus roles esperan hasta que la dirección de cada centro los confirme.")}
          action={t("Restablecer")}
          onClose={() => setAsking(null)}
          onYes={async () => {
            const { id, login } = asking.account;
            const made = await doing.run(() => accountReset({ data: { userId: id } }));
            if (made) setGiven({ login, password: made.password });
            setAsking(null);
          }}
        />
      ) : null}
      {asking?.what === "admin" ? (
        <Sure
          title={
            asking.account.admin
              ? t("¿Quitar la administración a {0}?", { 0: asking.account.login })
              : t("¿Dar la administración a {0}?", { 0: asking.account.login })
          }
          text={t("Quien administra la instalación no puede tener un rol en un centro.")}
          action={asking.account.admin ? t("Quitar") : t("Dar")}
          onClose={() => setAsking(null)}
          onYes={async () => {
            const { id, admin } = asking.account;
            await doing.run(() => accountAdmin({ data: { userId: id, admin: !admin } }));
            setAsking(null);
          }}
        />
      ) : null}
    </Block>
  );
}

type Centre = {
  id: string;
  name: string;
  parent: string | null;
  directors: string;
  directed: boolean;
};
function Centres({
  accounts,
  centres,
  error,
  again,
}: {
  accounts: Account[];
  centres: Centre[];
  error: string;
  again: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const doing = useDoing(again);
  const nameOf = new Map(centres.map((one) => [one.id, one.name]));
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (await doing.run(() => centreCreate({ data: { name } }))) setName("");
  };
  return (
    <Block title={t("Centros")} error={doing.error || error}>
      <form onSubmit={(event) => void create(event)} className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 flex-1">
          <Field label={t("Nombre del centro")}>
            <input
              required
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={INPUT}
            />
          </Field>
        </div>
        <button type="submit" disabled={doing.busy} className={PRIMARY}>
          <Plus className="size-4" aria-hidden="true" />
          {t("Crear centro")}
        </button>
      </form>
      <Rows name="centres">
        {centres.map((one) => (
          <Row key={one.id}>
            <span className="min-w-0 flex-1">
              <span className="font-medium">{one.name}</span>
              {one.parent ? <span className="text-muted"> · {nameOf.get(one.parent)}</span> : null}
            </span>
            {one.directors ? (
              <span className="text-muted">
                {t("Dirección")}: {one.directors}
              </span>
            ) : null}
            {one.directed ? null : (
              <Select
                label={t("Dar la dirección de {0}", { 0: one.name })}
                value=""
                className="w-64 text-sm"
                onChange={(userId) => {
                  if (userId)
                    void doing.run(() => centreDirector({ data: { orgId: one.id, userId } }));
                }}
              >
                <option value="">{t("Dar la dirección a…")}</option>
                {accounts
                  .filter((account) => account.active && !account.admin)
                  .map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name} ({account.login})
                    </option>
                  ))}
              </Select>
            )}
          </Row>
        ))}
      </Rows>
    </Block>
  );
}

function Parts() {
  const { said, error, again } = useRead(() => partList({ data: {} }), "parts");
  const doing = useDoing(again);
  return (
    <Block title={t("Partes")} error={doing.error || error}>
      <Rows name="parts">
        {Object.entries(PART_NAMES).map(([id, name]) => (
          <Row key={id}>
            <span className="flex-1 font-medium">{t(name)}</span>
            <Switch
              ariaLabel={t(name)}
              checked={said?.parts.find((one) => one.id === id)?.enabled ?? false}
              disabled={!said || doing.busy}
              onChange={(enabled) => void doing.run(() => partSet({ data: { id, enabled } }))}
            />
          </Row>
        ))}
      </Rows>
    </Block>
  );
}
