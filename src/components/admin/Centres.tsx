import { Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { t } from "@/app/i18n";
import type { InTab } from "@/components/clinic/ClinicScreen";
import { NoMatch } from "@/components/clinic/parts";
import { DataTable } from "@/components/modules/DataTable";
import { ROW, TextInput } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { Bar, ListPage } from "@/components/modules/ListPage";
import { Part } from "@/components/modules/parts";
import { Pick, type Choice } from "@/components/modules/Pick";
import { useSending, type Answer } from "@/components/modules/sending";
import { useUnsaved } from "@/components/modules/tabs";
import { BAR, PRIMARY } from "@/components/modules/text";
import type { Column } from "@/components/modules/use-columns";
import { SearchField } from "@/components/ui/SearchField";
import { Sure } from "@/components/ui/Sure";
import { ENTITIES, TYPES, type CentreDetails } from "@/domain/centres";
import { foldText } from "@/domain/search-text";
import {
  accountList,
  centreCodes,
  centreCreate,
  centreDirector,
  centreList,
  centrePlaces,
  handoverWithdraw,
} from "@/server/accounts.functions";
import { AskHandover } from "./Handover";
import { NoRows, Tag, useDoing, useRead, Wrong } from "./parts";

type Centre = {
  id: string;
  name: string;
  parent: string | null;
  directors: string;
  directed: boolean;
  /** Whether it has any, and not who nor how many. */
  patients: boolean;
  leads: { id: string; name: string; login: string; active: boolean; held: boolean }[];
  /** Another direction that was asked for, and waits for somebody of the centre. */
  handover: { id: string; to: string } | null;
} & Codes;
/** Given from outside: only to one that nobody directs, and that has no patients yet. */
const fresh = (one: Centre) => !one.directed && !one.patients;
type Codes = { healthCode: string; taxId: string } & CentreDetails;

/** The centres of the installation, and who directs each one. What is in them is of that one. */
export function Centres({ seen, onChanged, onTell }: InTab) {
  const { said, error, again } = useRead(() => centreList({ data: {} }), seen);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("");
  const [open, setOpen] = useState<"new" | "director" | "handover" | "codes" | null>(null);
  const [withdrawing, setWithdrawing] = useState(false);
  const doing = useDoing(again);
  const wanted = foldText(query.trim());
  const shown = said?.centres.filter((one) => foldText(one.name).includes(wanted));
  const one = shown?.find(({ id }) => id === picked);
  // Out of what is shown it is let go, and what was open of it: it does not come back alone.
  if (shown && picked && !one) {
    setPicked("");
    if (open !== "new") setOpen(null);
  }
  const columns: Column<Centre>[] = [
    { id: "name", name: "Nombre", cell: (centre) => centre.name, long: true },
    {
      id: "parent",
      name: "Pertenece a",
      cell: (centre) => said?.centres.find(({ id }) => id === centre.parent)?.name ?? "",
      long: true,
    },
    { id: "healthCode", name: "Unicódigo", cell: (centre) => centre.healthCode },
    { id: "taxId", name: "RUC", cell: (centre) => centre.taxId },
    {
      id: "directors",
      name: "Dirección",
      cell: (centre) => (
        <span className="flex items-center gap-2">
          {centre.directors}
          {centre.directed ? null : <Tag bad>{t("Sin dirección")}</Tag>}
          {centre.handover ? <Tag>{t("Relevo por aprobar")}</Tag> : null}
        </span>
      ),
    },
  ];
  const back = () => setOpen(null);
  const done = () => {
    back();
    onChanged();
  };
  return (
    <>
      {open === "new" ? (
        <NewCentre
          title={t("Nuevo centro")}
          action={t("Crear centro")}
          make={(data) => centreCreate({ data })}
          onBack={back}
          onMade={done}
          onTell={onTell}
        />
      ) : open === "codes" && one ? (
        <NewCentre
          title={t("Datos del centro")}
          action={t("Guardar")}
          had={one}
          make={({ name: _, ...data }) => centreCodes({ data: { orgId: one.id, ...data } })}
          onBack={back}
          onMade={done}
          onTell={onTell}
        />
      ) : open === "director" && one ? (
        <Director centre={one} seen={seen} onBack={back} onSaved={done} onTell={onTell} />
      ) : open === "handover" && one ? (
        <AskHandover centre={one} seen={seen} onBack={back} onSaved={done} onTell={onTell} />
      ) : null}
      {withdrawing && one?.handover ? (
        <Sure
          title={t("¿Retirar el relevo de {0}?", { 0: one.name })}
          text={t("{0} no recibirá la dirección. Se puede volver a pedir.", {
            0: one.handover.to,
          })}
          action={t("Retirar el relevo")}
          onClose={() => setWithdrawing(false)}
          onYes={async () => {
            const { id } = one.handover!;
            await doing.run(() => handoverWithdraw({ data: { id } }));
            setWithdrawing(false);
          }}
        />
      ) : null}
      <div className={open ? "hidden" : "h-full"}>
        <ListPage
          tools={
            <>
              <SearchField
                value={query}
                onChange={setQuery}
                placeholder={t("Buscar centros")}
                className="h-11 min-w-52 flex-1"
              />
              <button type="button" onClick={() => setOpen("new")} className={PRIMARY}>
                <Plus className="size-4" aria-hidden="true" />
                {t("Nuevo centro")}
              </button>
            </>
          }
          bar={
            <>
              <Wrong>{doing.error || error}</Wrong>
              <Bar chosen={one?.name}>
                {!one ? null : one.handover ? (
                  <button type="button" onClick={() => setWithdrawing(true)} className={BAR}>
                    {t("Retirar el relevo")}
                  </button>
                ) : fresh(one) ? (
                  <button type="button" onClick={() => setOpen("director")} className={BAR}>
                    {t("Dar la dirección")}
                  </button>
                ) : (
                  <button type="button" onClick={() => setOpen("handover")} className={BAR}>
                    {t("Pedir el relevo")}
                  </button>
                )}
                {one ? (
                  <button type="button" onClick={() => setOpen("codes")} className={BAR}>
                    {t("Datos del centro")}
                  </button>
                ) : null}
              </Bar>
            </>
          }
        >
          {!shown ? (
            <NoRows>{error ? "" : t("Cargando…")}</NoRows>
          ) : shown.length ? (
            <DataTable
              name="centres"
              label={t("Centros")}
              columns={columns}
              rows={shown}
              keyOf={({ id }) => id}
              chosen={picked}
              onChoose={setPicked}
              onOpen={(centre) => {
                setPicked(centre.id);
                setOpen(fresh(centre) && !centre.handover ? "director" : "codes");
              }}
            />
          ) : wanted ? (
            <NoMatch
              text={t("Ningún centro coincide con la búsqueda.")}
              onClear={() => setQuery("")}
            />
          ) : (
            <NoRows>{t("Todavía no hay centros.")}</NoRows>
          )}
        </ListPage>
      </div>
    </>
  );
}

/**
 * A centre: an institution, or one under the centre of whoever directs it. Of one that is there,
 * only what other systems know it by.
 */
export function NewCentre({
  title,
  about,
  action,
  had,
  make,
  onBack,
  onMade,
  onTell,
}: {
  title: string;
  about?: string;
  action: string;
  had?: Codes & { name: string };
  make: (data: Codes & { name: string }) => Promise<Answer>;
  onBack: () => void;
  onMade: () => void;
  onTell: (change: { dirty: boolean }) => void;
}) {
  const [first] = useState({
    name: had?.name ?? "",
    healthCode: had?.healthCode ?? "",
    taxId: had?.taxId ?? "",
    entity: had?.entity ?? "",
    type: had?.type ?? "",
    phone: had?.phone ?? "",
    street: had?.street ?? "",
    place: had?.place ?? "",
  });
  const [data, setData] = useState(first);
  const set = (change: Partial<typeof first>) => setData((now) => ({ ...now, ...change }));
  const dirty = JSON.stringify(data) !== JSON.stringify(first);
  const [tried, setTried] = useState(false);
  const { busy, error, send } = useSending(onMade);
  useUnsaved(dirty, onTell);
  return (
    <FormPage
      name="centre-form"
      title={title}
      about={about ?? had?.name}
      dirty={dirty}
      onBack={onBack}
      error={error}
      foot={
        <button type="submit" disabled={busy} className={PRIMARY}>
          {action}
        </button>
      }
      onSubmit={(event) => {
        setTried(true);
        if (data.name.trim()) void send(event, () => make(data));
      }}
    >
      <Part title={t("Datos")}>
        {had ? null : (
          <TextInput
            label={t("Nombre del centro")}
            required
            autoFocus
            most={120}
            value={data.name}
            onChange={(name) => set({ name })}
            error={tried && !data.name.trim() ? t("Escribe el nombre.") : ""}
          />
        )}
        <div className={ROW}>
          <TextInput
            label={t("Unicódigo")}
            most={20}
            autoFocus={Boolean(had)}
            value={data.healthCode}
            onChange={(healthCode) => set({ healthCode })}
            hint={t("El que le dio la autoridad de salud.")}
          />
          <TextInput
            label={t("RUC")}
            most={20}
            inputMode="numeric"
            value={data.taxId}
            onChange={(taxId) => set({ taxId })}
          />
          <Pick
            label={t("Red de salud")}
            choices={ENTITIES.map(([id, name]) => ({ id, name: t(name) }))}
            value={data.entity}
            onChange={(entity) => set({ entity })}
            none={t("Sin indicar")}
          />
          <Pick
            label={t("Tipología")}
            choices={TYPES.map(([id, name]) => ({ id, name: t(name) }))}
            value={data.type}
            onChange={(type) => set({ type })}
            none={t("Sin indicar")}
          />
          <TextInput
            label={t("Teléfono")}
            most={60}
            inputMode="tel"
            value={data.phone}
            onChange={(phone) => set({ phone })}
          />
        </div>
      </Part>
      <Part title={t("Dirección del centro")}>
        <div className={ROW}>
          {(["Provincia", "Cantón", "Parroquia"] as const).map((label, at) => (
            <Place
              key={label}
              label={t(label)}
              digits={2 * at}
              value={data.place}
              onChange={(place) => set({ place })}
            />
          ))}
          <TextInput
            label={t("Calle y número")}
            most={300}
            value={data.street}
            onChange={(street) => set({ street })}
          />
        </div>
      </Part>
    </FormPage>
  );
}

/** One of the places of INEC, inside of what is chosen over it. */
function Place({
  label,
  digits,
  value,
  onChange,
}: {
  label: string;
  /** How many its code has before its own. */
  digits: number;
  value: string;
  onChange: (code: string) => void;
}) {
  const within = value.slice(0, digits);
  const ready = within.length === digits;
  const [found, setFound] = useState<{ within: string; places: Choice[] } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!ready) return;
    let on = true;
    void centrePlaces({ data: { within } })
      .catch(() => null)
      .then((answer) => {
        if (!on) return;
        setError(answer?.ok ? "" : t(answer?.error ?? "No se pudo completar."));
        if (answer?.ok)
          setFound({ within, places: answer.places.map(({ code, name }) => ({ id: code, name })) });
      });
    return () => {
      on = false;
    };
  }, [within, ready]);
  return (
    <Pick
      label={label}
      choices={!ready ? [] : found?.within === within ? found.places : null}
      value={value.length > digits ? value.slice(0, digits + 2) : ""}
      // What was chosen inside of another is not inside of this one.
      onChange={(code) => onChange(code || within)}
      none={t("Sin indicar")}
      disabled={!ready}
      error={error}
    />
  );
}

function Director({
  centre,
  seen,
  onBack,
  onSaved,
  onTell,
}: {
  centre: Centre;
  seen: number;
  onBack: () => void;
  onSaved: () => void;
  onTell: (change: { dirty: boolean }) => void;
}) {
  const { said, error: unread } = useRead(() => accountList({ data: {} }), seen);
  const [userId, setUserId] = useState("");
  const { busy, error, send } = useSending(onSaved);
  useUnsaved(Boolean(userId), onTell);
  // Whoever runs the installation has no role in a centre.
  const able = said?.accounts.filter((one) => one.active && !one.admin) ?? [];
  return (
    <FormPage
      name="director-form"
      title={t("Dar la dirección")}
      about={centre.name}
      dirty={Boolean(userId)}
      onBack={onBack}
      error={error || (unread && t(unread))}
      foot={
        <button type="submit" disabled={busy || !userId} className={PRIMARY}>
          {t("Dar la dirección")}
        </button>
      }
      onSubmit={(event) => {
        if (userId) void send(event, () => centreDirector({ data: { orgId: centre.id, userId } }));
      }}
    >
      <Part title={t("Dirección")}>
        <Pick
          label={t("Cuenta")}
          required
          choices={able.map(({ id, name, login }) => ({ id, name: `${name} (${login})` }))}
          value={userId}
          onChange={setUserId}
        />
      </Part>
    </FormPage>
  );
}
