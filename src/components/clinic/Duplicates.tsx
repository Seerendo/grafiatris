import { Search } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { t } from "@/app/i18n";
import { useCan } from "@/app/permissions";
import { NoRows, useDoing, useRead, Wrong } from "@/components/admin/parts";
import { DataTable } from "@/components/modules/DataTable";
import { FormPage } from "@/components/modules/FormPage";
import { Bar, ListPage } from "@/components/modules/ListPage";
import { Part } from "@/components/modules/parts";
import { BAR, moment, PLAIN, PRIMARY } from "@/components/modules/text";
import type { Column } from "@/components/modules/use-columns";
import { Select } from "@/components/ui/Select";
import { SEX_NAMES } from "@/domain/clinic";
import { WHYS, type Pair, type PairSide, type PairStatus } from "@/domain/pairs";
import { PERMISSION } from "@/domain/permissions";
import {
  pairAsk,
  pairDiffer,
  pairJoin,
  pairList,
  pairPart,
  pairsFind,
} from "@/server/clinic-pairs.functions";
import { Alike } from "./Alike";
import type { InTab } from "./ClinicScreen";
import { CHECK } from "./PatientFields";
import { ageText, dayOf, nameOf, numberText, shortPaper } from "./text";

type View = "found" | PairStatus;
const VIEWS: Record<View, string> = {
  found: "Parecidas",
  asked: "Por aprobar",
  joined: "Unidas",
  different: "Son distintas",
  parted: "Separadas",
};
const NONE: Record<View, string> = {
  found: "No hay pacientes que parezcan la misma persona.",
  asked: "No hay historias por aprobar.",
  joined: "Todavía no se ha unido ninguna historia.",
  different: "Todavía no se ha dicho de nadie.",
  parted: "No se ha separado ninguna historia.",
};
const keyOf = ({ id, keep, join }: Pair) => id ?? `${keep.patient.id} ${join.patient.id}`;
const sideOf = ({ patient }: PairSide) => `${nameOf(patient)} · ${numberText(patient)}`;
const COLUMNS: Column<Pair>[] = [
  { id: "keep", name: "Una", cell: (one) => sideOf(one.keep), long: true },
  { id: "join", name: "Otra", cell: (one) => sideOf(one.join), long: true },
  {
    id: "whys",
    name: "En qué se parecen",
    cell: (one) => one.whys.map((why) => t(WHYS[why])).join(" · "),
    long: true,
  },
];
const DECIDED: Column<Pair>[] = [
  ...COLUMNS,
  { id: "actor", name: "Quién lo dijo", cell: (one) => one.actor, long: true },
  { id: "at", name: "Fecha y hora", cell: (one) => moment(one.at) },
  { id: "reviewer", name: "Revisado por", cell: (one) => one.reviewer, long: true },
];

/** Patients that may be there twice. It only joins them once two people said so. */
export function Duplicates(tab: InTab) {
  const registers = useCan(PERMISSION.clinicRegister);
  const [view, setView] = useState<View>(registers ? "found" : "asked");
  const choose = (
    <Select
      label={t("Ver")}
      value={view}
      onChange={(next) => setView(next as View)}
      className="min-w-40 text-sm @max-3xl:flex-1"
    >
      {(Object.keys(VIEWS) as View[]).map((one) => (
        <option key={one} value={one}>
          {t(VIEWS[one])}
        </option>
      ))}
    </Select>
  );
  return view === "found" ? (
    <Found {...tab} choose={choose} />
  ) : (
    <Decided key={view} {...tab} view={view} choose={choose} />
  );
}

/** Looked for when somebody asks: everybody of the institution is compared. */
function Found({ choose, ...tab }: InTab & { choose: ReactNode }) {
  const [pairs, setPairs] = useState<Pair[] | null>(null);
  const doing = useDoing(async () => {});
  const look = async () => {
    const answer = await doing.run(() => pairsFind({ data: { orgId: tab.orgId } }));
    if (answer) setPairs(answer.pairs);
  };
  return (
    <Pairs
      {...tab}
      pairs={pairs}
      error={doing.error}
      empty={
        doing.busy
          ? t("Buscando…")
          : pairs
            ? t(NONE.found)
            : t("Compara a todos los pacientes y muestra los que podrían ser la misma persona.")
      }
      onDone={(key) => setPairs((now) => now && now.filter((one) => keyOf(one) !== key))}
      tools={
        <>
          {choose}
          <button
            type="button"
            disabled={doing.busy}
            onClick={() => void look()}
            className={PRIMARY}
          >
            <Search className="size-4" aria-hidden="true" />
            {t("Buscar duplicados")}
          </button>
        </>
      }
    />
  );
}
function Decided({ choose, view, ...tab }: InTab & { choose: ReactNode; view: PairStatus }) {
  const { said, error } = useRead(
    () => pairList({ data: { orgId: tab.orgId, status: view } }),
    tab.seen,
  );
  return (
    <Pairs
      {...tab}
      pairs={said?.pairs ?? null}
      error={error}
      empty={said ? t(NONE[view]) : error ? "" : t("Cargando…")}
      tools={choose}
    />
  );
}

function Pairs({
  orgId,
  onChanged,
  onOpen,
  pairs,
  error,
  empty,
  tools,
  onDone,
}: InTab & {
  pairs: Pair[] | null;
  error: string;
  empty: string;
  tools: ReactNode;
  onDone?: (key: string) => void;
}) {
  const [picked, setPicked] = useState("");
  const [open, setOpen] = useState(false);
  const one = pairs?.find((pair) => keyOf(pair) === picked);
  // What was decided goes to another list.
  useEffect(() => {
    if (open && !one) setOpen(false);
  }, [open, one]);
  return (
    <>
      {open && one ? (
        <OnePair
          key={picked}
          orgId={orgId}
          pair={one}
          onBack={() => setOpen(false)}
          onOpen={onOpen}
          onDone={() => {
            setOpen(false);
            setPicked("");
            onDone?.(picked);
            onChanged();
          }}
        />
      ) : null}
      <div className={open && one ? "hidden" : "h-full"}>
        <ListPage
          tools={tools}
          bar={
            <>
              <Wrong>{error}</Wrong>
              <Bar chosen={one && nameOf(one.keep.patient)} onOpen={() => setOpen(true)} />
            </>
          }
        >
          {pairs?.length ? (
            <DataTable
              name="clinic-duplicates"
              label={t("Duplicados")}
              columns={pairs[0]!.id ? DECIDED : COLUMNS}
              rows={pairs}
              keyOf={keyOf}
              chosen={picked}
              onChoose={setPicked}
              onOpen={(pair) => {
                setPicked(keyOf(pair));
                setOpen(true);
              }}
            />
          ) : (
            <NoRows>{empty}</NoRows>
          )}
        </ListPage>
      </div>
    </>
  );
}

const ROWS: [string, (side: PairSide) => string][] = [
  ["N.º historia", ({ patient }) => String(patient.number ?? "")],
  ["Nombre", ({ patient }) => nameOf(patient)],
  [
    "Nacimiento",
    ({ patient }) => (patient.born ? `${dayOf(patient.born)} · ${ageText(patient)}` : ""),
  ],
  ["Sexo", ({ patient }) => t(SEX_NAMES[patient.sex])],
  ["Documentos", ({ patient }) => patient.documents.map(shortPaper).join(" · ")],
  ["Teléfono", ({ patient }) => patient.phone],
  ["Dirección", ({ patient }) => patient.address],
  ["Registro", ({ patient }) => moment(patient.createdAt)],
  ["Atenciones", ({ attentions }) => String(attentions)],
  ["Citas", ({ appointments }) => String(appointments)],
];

function OnePair({
  orgId,
  pair,
  onBack,
  onOpen,
  onDone,
}: {
  orgId: string;
  pair: Pair;
  onBack: () => void;
  onOpen: (place: string) => void;
  onDone: () => void;
}) {
  const registers = useCan(PERMISSION.clinicRegister);
  const supervises = useCan(PERMISSION.clinicSupervise);
  const [stays, setStays] = useState(pair.keep.patient.id);
  const doing = useDoing(async () => {});
  const sides = [pair.keep, pair.join];
  const undecided = pair.status === null || pair.status === "different" || pair.status === "parted";
  const chooses = undecided && registers;
  const act = async (run: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    if (await doing.run(run)) onDone();
  };
  const two = {
    orgId,
    keepId: stays,
    joinId: sides.find(({ patient }) => patient.id !== stays)!.patient.id,
  };
  const differ =
    pair.status === null || pair.status === "asked" ? (
      <button
        type="button"
        disabled={doing.busy}
        onClick={() => void act(() => pairDiffer({ data: two }))}
        className={PLAIN}
      >
        {t("Son dos personas")}
      </button>
    ) : null;
  return (
    <FormPage
      name="clinic-pair"
      title={t("¿Son la misma persona?")}
      about={pair.status ? t(VIEWS[pair.status]) : undefined}
      onBack={onBack}
      error={doing.error && t(doing.error)}
      foot={
        pair.status === "joined" ? (
          supervises ? (
            <button
              type="button"
              disabled={doing.busy}
              onClick={() => void act(() => pairPart({ data: { orgId, id: pair.id! } }))}
              className={PRIMARY}
            >
              {t("Separar las historias")}
            </button>
          ) : undefined
        ) : pair.status === "asked" && supervises && !pair.mine ? (
          <>
            {differ}
            <button
              type="button"
              disabled={doing.busy}
              onClick={() => void act(() => pairJoin({ data: { orgId, id: pair.id! } }))}
              className={PRIMARY}
            >
              {t("Unir las historias")}
            </button>
          </>
        ) : chooses ? (
          <>
            {differ}
            <button
              type="button"
              disabled={doing.busy}
              onClick={() => void act(() => pairAsk({ data: two }))}
              className={PRIMARY}
            >
              {t("Proponer unirlas")}
            </button>
          </>
        ) : differ ? (
          differ
        ) : undefined
      }
    >
      <Part title={t("Por qué se parecen")}>
        <Alike whys={pair.whys} differences={pair.differences} />
      </Part>
      <div className="grid gap-4 @3xl:grid-cols-2">
        {sides.map((side, at) => (
          <Part
            key={side.patient.id}
            title={
              chooses
                ? t(at ? "Otra historia" : "Una historia")
                : t(at ? "La que se cierra" : "La que se queda")
            }
          >
            {chooses ? (
              <label className={CHECK}>
                <input
                  type="radio"
                  name="stays"
                  checked={stays === side.patient.id}
                  onChange={() => setStays(side.patient.id)}
                />
                {t("Se queda esta")}
              </label>
            ) : null}
            <dl className="space-y-2 text-sm">
              {ROWS.map(([name, cell]) => {
                const other = cell(sides[1 - at]!);
                const mine = cell(side);
                return (
                  <div key={name} className="grid grid-cols-[8rem_1fr] gap-2">
                    <dt className="text-muted">{t(name)}</dt>
                    <dd
                      className={`[overflow-wrap:anywhere] ${mine && mine === other ? "font-medium" : ""}`}
                    >
                      {mine || "—"}
                    </dd>
                  </div>
                );
              })}
            </dl>
            <button type="button" onClick={() => onOpen(side.patient.id)} className={BAR}>
              {t("Ver ficha")}
            </button>
          </Part>
        ))}
      </div>
      <Part title={t("Qué pasa al unirlas")}>
        <p className="text-sm">
          {t(
            "Las citas, atenciones y antecedentes pasan a la historia que se queda. La otra se cierra sin borrarse, y quien busque su número o su documento llega a la que se queda. Los datos personales no se mezclan: lo que falte se completa a mano.",
          )}
        </p>
        <p className="text-sm text-muted">
          {pair.status === "asked" && pair.mine
            ? t("Lo propusiste tú: lo aprueba otra persona, de Protección de datos.")
            : t("Lo aprueba Protección de datos, que también puede separarlas después.")}
        </p>
        {pair.actor ? (
          <p className="text-sm text-muted">
            {t("Lo dijo {0} el {1}.", { 0: pair.actor, 1: moment(pair.at) })}
          </p>
        ) : null}
      </Part>
    </FormPage>
  );
}
