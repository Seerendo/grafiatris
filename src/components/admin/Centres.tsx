import { Plus } from "lucide-react";
import { useState } from "react";
import { t } from "@/app/i18n";
import type { InTab } from "@/components/clinic/ClinicScreen";
import { NoMatch } from "@/components/clinic/parts";
import { DataTable } from "@/components/modules/DataTable";
import { ROW, TextInput } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { Bar, ListPage } from "@/components/modules/ListPage";
import { Part } from "@/components/modules/parts";
import { Pick } from "@/components/modules/Pick";
import { useSending, type Answer } from "@/components/modules/sending";
import { useUnsaved } from "@/components/modules/tabs";
import { BAR, PRIMARY } from "@/components/modules/text";
import type { Column } from "@/components/modules/use-columns";
import { SearchField } from "@/components/ui/SearchField";
import { foldText } from "@/domain/search-text";
import {
  accountList,
  centreCodes,
  centreCreate,
  centreDirector,
  centreList,
} from "@/server/accounts.functions";
import { NoRows, Tag, useRead, Wrong } from "./parts";

type Centre = {
  id: string;
  name: string;
  parent: string | null;
  directors: string;
  directed: boolean;
} & Codes;
type Codes = { healthCode: string; taxId: string };

/** The centres of the installation, and who directs each one. What is in them is of that one. */
export function Centres({ seen, onChanged, onTell }: InTab) {
  const { said, error } = useRead(() => centreList({ data: {} }), seen);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("");
  const [open, setOpen] = useState<"new" | "director" | "codes" | null>(null);
  const wanted = foldText(query.trim());
  const shown = said?.centres.filter((one) => foldText(one.name).includes(wanted));
  const one = shown?.find(({ id }) => id === picked);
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
          title={t("Identificadores del centro")}
          action={t("Guardar")}
          had={one}
          make={({ healthCode, taxId }) =>
            centreCodes({ data: { orgId: one.id, healthCode, taxId } })
          }
          onBack={back}
          onMade={done}
          onTell={onTell}
        />
      ) : open === "director" && one ? (
        <Director centre={one} seen={seen} onBack={back} onSaved={done} onTell={onTell} />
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
              <Wrong>{error}</Wrong>
              <Bar chosen={one?.name}>
                {one && !one.directed ? (
                  <button type="button" onClick={() => setOpen("director")} className={BAR}>
                    {t("Dar la dirección")}
                  </button>
                ) : null}
                {one ? (
                  <button type="button" onClick={() => setOpen("codes")} className={BAR}>
                    {t("Identificadores")}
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
                setOpen(centre.directed ? "codes" : "director");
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
        </div>
      </Part>
    </FormPage>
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
