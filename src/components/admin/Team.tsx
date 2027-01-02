import { Building2, UserPlus } from "lucide-react";
import { useState } from "react";
import { t } from "@/app/i18n";
import { useMe } from "@/app/me";
import { refreshScreen } from "@/app/screen";
import type { InTab } from "@/components/clinic/ClinicScreen";
import { NoMatch } from "@/components/clinic/parts";
import { ZONE } from "@/components/clinic/use-catalog";
import { DataTable } from "@/components/modules/DataTable";
import { DayInput, INPUT, Labeled, TextInput } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { Bar, ListPage } from "@/components/modules/ListPage";
import { Part } from "@/components/modules/parts";
import { useSending } from "@/components/modules/sending";
import { useUnsaved } from "@/components/modules/tabs";
import { BAR, moment, PLAIN, PRIMARY } from "@/components/modules/text";
import type { Column } from "@/components/modules/use-columns";
import { SearchField } from "@/components/ui/SearchField";
import { momentIn, partsIn } from "@/domain/clinic-agenda";
import type { Role } from "@/domain/permissions";
import { foldText } from "@/domain/search-text";
import { centreBranch, staffFind, staffList, staffRoles } from "@/server/accounts.functions";
import { NewCentre } from "./Centres";
import { GiveDirection, WhyNoPatients } from "./Handover";
import { NoRows, Tag, useDoing, useRead, Wrong } from "./parts";
import { Abilities, Modules } from "./role-parts";
import { roleAbout, roleName } from "./role-text";

type Known = { id: string; name: string; login: string };
type Member = Known & {
  active: boolean;
  held: boolean;
  roles: string[];
  /** Until when they have some of them, and when they stopped having others. */
  ends: Record<string, number>;
  ended: Record<string, number>;
};
const columnsOf = (roles: readonly Role[]): Column<Member>[] => [
  { id: "name", name: "Nombre", cell: (one) => one.name, long: true },
  { id: "login", name: "Usuario", cell: (one) => one.login },
  {
    id: "roles",
    name: "Roles",
    cell: (one) =>
      roles
        .filter(({ id }) => one.roles.includes(id) || one.ended[id])
        .map((role) => {
          const { [role.id]: ends } = one.ends;
          const { [role.id]: ended } = one.ended;
          if (ended) return t("{0} (terminó: {1})", { 0: roleName(role), 1: moment(ended) });
          return ends
            ? t("{0} (hasta {1})", { 0: roleName(role), 1: moment(ends) })
            : roleName(role);
        })
        .join(", "),
    long: true,
  },
  {
    id: "state",
    name: "Estado",
    cell: (one) => (
      <span className="flex gap-2">
        <Tag bad={!one.active}>{one.active ? t("Activa") : t("Desactivada")}</Tag>
        {one.held ? <Tag bad>{t("Espera confirmación")}</Tag> : null}
      </span>
    ),
  },
];

/** Who works in a centre and as what, said by its direction. */
export function Team({ orgId, centres, seen, onChanged, onTell }: InTab) {
  const me = useMe()?.id;
  const { said, error, again } = useRead(() => staffList({ data: { orgId } }), seen);
  const doing = useDoing(async () => {
    await again();
    onChanged();
  });
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("");
  const [open, setOpen] = useState<"new" | "branch" | "give" | Member | null>(null);
  const wanted = foldText(query.trim());
  const shown = said?.staff.filter((one) => foldText(`${one.name} ${one.login}`).includes(wanted));
  const one = shown?.find(({ id }) => id === picked);
  // Out of what is shown it is let go: it does not come back alone.
  if (shown && picked && !one) setPicked("");
  const back = () => setOpen(null);
  return (
    <>
      {open === "branch" ? (
        <NewCentre
          title={t("Abrir otro centro con los mismos pacientes")}
          about={centres.find(({ id }) => id === orgId)?.name}
          action={t("Abrir centro")}
          make={(data) => centreBranch({ data: { orgId, ...data } })}
          onBack={back}
          onMade={() => {
            back();
            // Whoever opens it directs it: it is one more to choose.
            refreshScreen();
          }}
          onTell={onTell}
        />
      ) : open === "give" ? (
        <GiveDirection
          orgId={orgId}
          centre={centres.find(({ id }) => id === orgId)?.name ?? ""}
          team={said?.staff.filter((each) => each.active && each.id !== me) ?? []}
          onBack={back}
          onTell={onTell}
        />
      ) : open ? (
        <MemberRoles
          orgId={orgId}
          member={open === "new" ? undefined : open}
          staff={said?.staff ?? []}
          all={said?.roles ?? []}
          onBack={back}
          onSaved={() => {
            back();
            onChanged();
          }}
          onTell={onTell}
        />
      ) : null}
      <div className={open ? "hidden" : "h-full"}>
        <ListPage
          tools={
            <>
              <SearchField
                value={query}
                onChange={setQuery}
                placeholder={t("Buscar en el equipo")}
                className="h-11 min-w-52 flex-1"
              />
              <button type="button" onClick={() => setOpen("branch")} className={PLAIN}>
                <Building2 className="size-4" aria-hidden="true" />
                {t("Abrir otro centro")}
              </button>
              <button type="button" onClick={() => setOpen("new")} className={PRIMARY}>
                <UserPlus className="size-4" aria-hidden="true" />
                {t("Agregar al equipo")}
              </button>
            </>
          }
          bar={
            <>
              <Wrong>{doing.error || error}</Wrong>
              <Bar chosen={one && `${one.name} (${one.login})`}>
                {/* Nobody gives roles to themselves. */}
                {one && one.id !== me ? (
                  <>
                    {one.held ? (
                      <button
                        type="button"
                        disabled={doing.busy}
                        onClick={() =>
                          void doing.run(() =>
                            staffRoles({
                              data: {
                                orgId,
                                userId: one.id,
                                roles: one.roles,
                                ends: one.ends,
                                zone: ZONE,
                              },
                            }),
                          )
                        }
                        className={BAR}
                      >
                        {t("Confirmar")}
                      </button>
                    ) : null}
                    <button type="button" onClick={() => setOpen(one)} className={BAR}>
                      {t("Cambiar roles")}
                    </button>
                  </>
                ) : one ? (
                  <>
                    <button type="button" onClick={() => setOpen("give")} className={BAR}>
                      {t("Pasar la dirección")}
                    </button>
                    <WhyNoPatients className={BAR} />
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
              name="staff"
              label={t("Equipo")}
              columns={columnsOf(said?.roles ?? [])}
              rows={shown}
              keyOf={({ id }) => id}
              chosen={picked}
              onChoose={setPicked}
              onOpen={(member) => {
                setPicked(member.id);
                if (member.id !== me) setOpen(member);
              }}
              closed={({ id }) => id === me}
            />
          ) : (
            <NoMatch text={t("Nadie coincide con la búsqueda.")} onClear={() => setQuery("")} />
          )}
        </ListPage>
      </div>
    </>
  );
}

/** Until when, as it is written: no day is until it is taken away. */
type End = { day: string | null; time: string };
const LAST = "23:59";
const endOf = (at: number): End => {
  const { day, minute } = partsIn(at, ZONE);
  const two = (one: number) => String(one).padStart(2, "0");
  return { day, time: `${two(Math.floor(minute / 60))}:${two(minute % 60)}` };
};
const endsOf = (member?: Member) =>
  Object.fromEntries(Object.entries(member?.ends ?? {}).map(([id, at]) => [id, endOf(at)]));
function atOf({ day, time }: End): number | null {
  if (!day) return null;
  const [hour, minute] = (time || LAST).split(":").map(Number);
  return momentIn(day, hour! * 60 + minute!, ZONE);
}
const wrongEnd = (end?: End) => {
  if (!end || end.day === "") return "";
  const at = atOf(end);
  if (at === null) return t("Escribe una fecha válida.");
  return at <= Date.now() ? t("La fecha de fin ya pasó.") : "";
};

/** What somebody does in the centre; one who is not in it yet is found first, by their login. */
function MemberRoles({
  orgId,
  member,
  staff,
  all,
  onBack,
  onSaved,
  onTell,
}: {
  orgId: string;
  member?: Member;
  staff: readonly Member[];
  /** Those of the centre. */
  all: readonly Role[];
  onBack: () => void;
  onSaved: () => void;
  onTell: (change: { dirty: boolean }) => void;
}) {
  const [login, setLogin] = useState("");
  const [found, setFound] = useState<Known | null>(member ?? null);
  const [had, setHad] = useState<readonly string[]>(member?.roles ?? []);
  const [roles, setRoles] = useState<readonly string[]>(had);
  const [hadEnds, setHadEnds] = useState<Record<string, End>>(() => endsOf(member));
  const [ends, setEnds] = useState(hadEnds);
  const [ended, setEnded] = useState<Record<string, number>>(member?.ended ?? {});
  const [tried, setTried] = useState(false);
  const { busy, error, setError, send } = useSending();
  const written = (ids: readonly string[], until: Record<string, End>) =>
    [...ids]
      .sort()
      .map((id) => {
        const end = until[id];
        return !end || end.day === "" ? id : `${id} ${end.day} ${end.time || LAST}`;
      })
      .join();
  const dirty = found ? written(roles, ends) !== written(had, hadEnds) : Boolean(login);
  // What ended is cleared by saving, with nothing else to change.
  const same = !dirty && !Object.keys(ended).length;
  useUnsaved(dirty, onTell);
  return (
    <FormPage
      name="staff-form"
      title={found ? found.name : t("Agregar al equipo")}
      about={found?.login}
      dirty={dirty}
      onBack={onBack}
      error={error}
      foot={
        <button type="submit" disabled={busy || Boolean(found && same)} className={PRIMARY}>
          {found ? t("Guardar") : t("Buscar")}
        </button>
      }
      onSubmit={(event) => {
        setTried(true);
        if (found) {
          if (roles.some((id) => wrongEnd(ends[id]))) return;
          return void send(event, async () => {
            const until = roles.flatMap((id) => {
              const at = ends[id] ? atOf(ends[id]) : null;
              return at === null ? [] : [[id, at] as const];
            });
            const saved = await staffRoles({
              data: {
                orgId,
                userId: found.id,
                roles: [...roles],
                ends: Object.fromEntries(until),
                zone: ZONE,
              },
            });
            if (saved.ok) onSaved();
            return saved;
          });
        }
        if (!login.trim()) return;
        void send(event, async () => {
          const answer = await staffFind({ data: { orgId, login } });
          if (!answer.ok) return answer;
          // Whoever is in it already is shown with what they have.
          const known = staff.find(({ id }) => id === answer.account.id);
          const now = known?.roles ?? [];
          setFound(answer.account);
          setHad(now);
          setRoles(now);
          setHadEnds(endsOf(known));
          setEnds(endsOf(known));
          setEnded(known?.ended ?? {});
          return answer;
        });
      }}
    >
      {found ? (
        <>
          <Part title={t("Roles")}>
            <p className="text-sm text-muted">
              {t(
                "Puedes dar varios: se suman. Con fecha de fin, el rol se quita solo. Qué hace cada uno se cambia en Roles.",
              )}
            </p>
            <div className="grid gap-2 @3xl:grid-cols-2">
              {all.map((role) => (
                <div
                  key={role.id}
                  className="rounded-md border border-line text-sm has-[[type=checkbox]:checked]:border-accent has-[[type=checkbox]:checked]:bg-accent/10"
                >
                  <label className="flex min-h-11 cursor-pointer items-start gap-3 p-3">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      aria-label={roleName(role)}
                      checked={roles.includes(role.id)}
                      onChange={(event) =>
                        setRoles(
                          event.target.checked
                            ? [...roles, role.id]
                            : roles.filter((one) => one !== role.id),
                        )
                      }
                    />
                    <span className="min-w-0 space-y-1">
                      <span className="block font-medium">{roleName(role)}</span>
                      {role.about ? (
                        <span className="block text-xs text-muted">{roleAbout(role)}</span>
                      ) : null}
                      {ended[role.id] && !roles.includes(role.id) ? (
                        <span className="block text-xs text-danger">
                          {t("Terminó: {0}", { 0: moment(ended[role.id]!) })}
                        </span>
                      ) : null}
                      <Modules keys={role.keys} />
                    </span>
                  </label>
                  {roles.includes(role.id) && role.id !== "director" ? (
                    <Until
                      role={roleName(role)}
                      end={ends[role.id] ?? { day: "", time: "" }}
                      tried={tried}
                      onChange={(end) => setEnds({ ...ends, [role.id]: end })}
                    />
                  ) : null}
                </div>
              ))}
            </div>
          </Part>
          <Part title={t("Qué podrá hacer")}>
            {roles.length ? (
              <Abilities
                keys={all.filter(({ id }) => roles.includes(id)).flatMap(({ keys }) => keys)}
              />
            ) : (
              <p className="text-sm text-muted">
                {t("Sin roles no está en el equipo del centro.")}
              </p>
            )}
          </Part>
        </>
      ) : (
        <Part title={t("Cuenta")}>
          <TextInput
            label={t("Usuario")}
            required
            autoFocus
            most={40}
            value={login}
            onChange={(text) => {
              setLogin(text);
              setError("");
            }}
            hint={t("Tal como entra. La cuenta la crea quien administra la instalación.")}
            error={tried && !login.trim() ? t("Escribe el usuario.") : ""}
          />
        </Part>
      )}
    </FormPage>
  );
}

/** Until when they have a role: a day, and the hour if it is not all of it. */
function Until({
  role,
  end,
  tried,
  onChange,
}: {
  role: string;
  end: End;
  tried: boolean;
  onChange: (end: End) => void;
}) {
  return (
    <fieldset className="grid grid-cols-[minmax(0,1fr)_8rem] items-start gap-3 px-3 pb-3">
      <legend className="sr-only">{t("Fecha de fin de {0}", { 0: role })}</legend>
      <DayInput
        label={t("Fecha de fin")}
        value={end.day}
        onChange={(day) => onChange({ ...end, day })}
        hint={t("Vacía: hasta que se lo quites.")}
        error={tried ? wrongEnd(end) : ""}
      />
      <Labeled label={t("Hora de fin")}>
        {(names) => (
          <input
            {...names}
            type="time"
            value={end.time || (end.day ? LAST : "")}
            disabled={!end.day}
            onChange={(event) => onChange({ ...end, time: event.target.value })}
            className={INPUT}
          />
        )}
      </Labeled>
    </fieldset>
  );
}
