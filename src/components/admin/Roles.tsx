import { Plus } from "lucide-react";
import { useState } from "react";
import { t } from "@/app/i18n";
import type { InTab } from "@/components/clinic/ClinicScreen";
import { DataTable } from "@/components/modules/DataTable";
import { ROW, TextInput } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { Bar, ListPage } from "@/components/modules/ListPage";
import { Part } from "@/components/modules/parts";
import { useSending } from "@/components/modules/sending";
import { useUnsaved } from "@/components/modules/tabs";
import { BAR, PRIMARY } from "@/components/modules/text";
import type { Column } from "@/components/modules/use-columns";
import { Sure } from "@/components/ui/Sure";
import { givable, MODULES, roleKeys, type Role } from "@/domain/permissions";
import { roleEnd, roleList, roleSave } from "@/server/accounts.functions";
import { NoRows, Tag, useDoing, useRead, Wrong } from "./parts";
import { Modules } from "./role-parts";
import { roleAbout, roleName } from "./role-text";

type Shown = Role & { people: string[]; mine: boolean };
const fixed = ({ id, mine }: Shown) => id === "director" || mine;

const COLUMNS: Column<Shown>[] = [
  {
    id: "name",
    name: "Rol",
    cell: (one) => (
      <span className="block max-w-80 min-w-48 whitespace-normal">
        {roleName(one)}
        {one.about ? (
          <span className="block text-xs font-normal text-muted">{roleAbout(one)}</span>
        ) : null}
      </span>
    ),
  },
  { id: "modules", name: "Módulos", cell: (one) => <Modules keys={one.keys} /> },
  { id: "people", name: "Personas", cell: (one) => String(one.people.length) },
  {
    id: "state",
    name: "Origen",
    cell: (one) => (
      <Tag>
        {one.made ? t("Creado aquí") : one.changed ? t("Modificado") : t("Viene con el sistema")}
      </Tag>
    ),
  },
];

/** What each role may do in a centre, said by its direction; and others that it makes. */
export function Roles({ orgId, seen, onChanged, onTell }: InTab) {
  const { said, error, again } = useRead(() => roleList({ data: { orgId } }), seen);
  const doing = useDoing(async () => {
    await again();
    onChanged();
  });
  const [picked, setPicked] = useState("");
  const [open, setOpen] = useState<{ role?: Shown; from?: Shown } | null>(null);
  const [ending, setEnding] = useState<Shown | null>(null);
  const one = said?.roles.find(({ id }) => id === picked);
  const back = () => setOpen(null);
  return (
    <>
      {open ? (
        <RoleForm
          orgId={orgId}
          {...open}
          off={said?.off ?? []}
          onBack={back}
          onSaved={(id) => {
            back();
            setPicked(id);
            onChanged();
          }}
          onTell={onTell}
        />
      ) : null}
      <div className={open ? "hidden" : "h-full"}>
        <ListPage
          tools={
            <>
              <p className="min-w-52 flex-1 text-sm text-muted">
                {t("Qué puede hacer cada rol en este centro. Una persona puede tener varios.")}
              </p>
              <button type="button" onClick={() => setOpen({})} className={PRIMARY}>
                <Plus className="size-4" aria-hidden="true" />
                {t("Nuevo rol")}
              </button>
            </>
          }
          bar={
            <>
              <Wrong>{doing.error || error}</Wrong>
              <Bar chosen={one && roleName(one)}>
                {one ? (
                  <>
                    <button type="button" onClick={() => setOpen({ role: one })} className={BAR}>
                      {fixed(one) ? t("Ver") : t("Editar")}
                    </button>
                    {one.id === "director" ? null : (
                      <button type="button" onClick={() => setOpen({ from: one })} className={BAR}>
                        {t("Copiar")}
                      </button>
                    )}
                    {!fixed(one) && (one.made ? !one.people.length : one.changed) ? (
                      <button type="button" onClick={() => setEnding(one)} className={BAR}>
                        {one.made ? t("Borrar") : t("Restablecer")}
                      </button>
                    ) : null}
                  </>
                ) : null}
              </Bar>
            </>
          }
        >
          {said ? (
            <DataTable
              name="roles"
              label={t("Roles")}
              columns={COLUMNS}
              rows={said.roles}
              keyOf={({ id }) => id}
              chosen={picked}
              onChoose={setPicked}
              onOpen={(role) => {
                setPicked(role.id);
                setOpen({ role });
              }}
            />
          ) : (
            <NoRows>{error ? "" : t("Cargando…")}</NoRows>
          )}
        </ListPage>
      </div>
      {ending ? (
        <Sure
          title={
            ending.made
              ? t("¿Borrar el rol {0}?", { 0: ending.name })
              : t("¿Restablecer el rol {0}?", { 0: roleName(ending) })
          }
          text={
            ending.made
              ? t("Nadie lo tiene. No se puede recuperar.")
              : t("Vuelve a tener las funciones con que vino, también para quienes lo tienen.")
          }
          action={ending.made ? t("Borrar") : t("Restablecer")}
          onClose={() => setEnding(null)}
          onYes={async () => {
            const { id } = ending;
            setEnding(null);
            await doing.run(() => roleEnd({ data: { orgId, id } }));
          }}
        />
      ) : null}
    </>
  );
}

/** One role, by modules. `from`: a new one that begins with what another does. */
function RoleForm({
  orgId,
  role,
  from,
  off,
  onBack,
  onSaved,
  onTell,
}: {
  orgId: string;
  role?: Shown;
  from?: Shown;
  off: readonly string[];
  onBack: () => void;
  onSaved: (id: string) => void;
  onTell: (change: { dirty: boolean }) => void;
}) {
  const [name, setName] = useState(role?.name ?? "");
  const [about, setAbout] = useState(role?.about ?? "");
  const [had] = useState<readonly string[]>(() => role?.keys ?? from?.keys ?? []);
  const [keys, setKeys] = useState(had);
  const [tried, setTried] = useState(false);
  const { busy, error, setError, send } = useSending();
  const named = !role || role.made;
  const closed = role ? fixed(role) : false;
  const sorted = (all: readonly string[]) => [...roleKeys(all)].sort().join();
  const dirty =
    !closed &&
    (sorted(keys) !== sorted(had) ||
      (named && (name !== (role?.name ?? "") || about !== (role?.about ?? ""))));
  useUnsaved(dirty, onTell);
  /** Those that need it, among the ones that are on. */
  const asking = (key: string) =>
    MODULES.flatMap(({ abilities }) => abilities).filter(
      (one) => keys.includes(one.key) && one.needs?.some((need) => need === key),
    );
  const none = roleKeys(keys).length < 2;
  const why = !role
    ? ""
    : role.id === "director"
      ? t("Este rol es igual en todos los centros y no se cambia.")
      : role.mine
        ? t("Tienes este rol: solo lo puede cambiar otra persona de Dirección.")
        : role.people.length
          ? t("Lo tienen: {0}. El cambio vale en cuanto guardes.", {
              0: role.people.join(", "),
            })
          : "";
  return (
    <FormPage
      name="role-form"
      title={role ? roleName(role) : t("Nuevo rol")}
      about={
        role && !role.made
          ? roleAbout(role)
          : from
            ? t("Empieza con las funciones de {0}.", { 0: roleName(from) })
            : undefined
      }
      dirty={dirty}
      onBack={onBack}
      error={error || (tried && none ? t("Elige al menos una función.") : "")}
      foot={
        closed ? undefined : (
          <button type="submit" disabled={busy || (role && !dirty)} className={PRIMARY}>
            {t("Guardar")}
          </button>
        )
      }
      onSubmit={(event) => {
        setTried(true);
        if (closed || none || (named && !name.trim())) return;
        void send(event, async () => {
          const saved = await roleSave({
            data: {
              orgId,
              id: role?.id,
              version: role?.version ?? 0,
              name: named ? name : "",
              about: named ? about : "",
              // The server is asked only for what may be given.
              keys: roleKeys(keys).filter(givable) as never,
            },
          });
          if (saved.ok) onSaved(saved.id);
          return saved;
        });
      }}
    >
      {why ? <p className="text-sm text-muted">{why}</p> : null}
      {named ? (
        <Part title={t("Datos del rol")}>
          <div className={ROW}>
            <TextInput
              label={t("Nombre del rol")}
              required
              most={60}
              value={name}
              onChange={(text) => {
                setName(text);
                setError("");
              }}
              error={tried && !name.trim() ? t("Escribe el nombre del rol.") : ""}
            />
            <TextInput
              label={t("Para qué es")}
              most={200}
              value={about}
              onChange={setAbout}
              hint={t("Se ve al dar el rol a una persona.")}
            />
          </div>
        </Part>
      ) : null}
      <div className="grid items-start gap-4 @3xl:grid-cols-2">
        {MODULES.map(({ id, name: module, abilities }) =>
          // Who works here is only said by the direction: it is not among what may be given.
          abilities.every(({ key }) => !givable(key)) && role?.id !== "director" ? null : (
            <Part key={id} title={t(module)}>
              <ul className="space-y-1">
                {abilities.map(({ key, name: ability, about: what, part }) => {
                  const needed = asking(key);
                  const on = keys.includes(key);
                  return (
                    <li key={key}>
                      <label className="flex min-h-11 items-start gap-3 py-1.5 text-sm">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={on}
                          disabled={closed || (on && needed.length > 0)}
                          onChange={() => {
                            setError("");
                            setKeys(
                              on ? keys.filter((one) => one !== key) : roleKeys([...keys, key]),
                            );
                          }}
                        />
                        <span className="min-w-0">
                          {t(ability)}
                          <span className="block text-xs text-muted">{t(what)}</span>
                          {!closed && on && needed.length ? (
                            <span className="block text-xs text-muted">
                              {t("Lo necesita: {0}.", {
                                0: needed.map((one) => t(one.name)).join(", "),
                              })}
                            </span>
                          ) : null}
                          {part && off.includes(part) ? (
                            <span className="block text-xs text-muted">
                              {t("Esta parte está desactivada en la instalación.")}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </Part>
          ),
        )}
      </div>
    </FormPage>
  );
}
