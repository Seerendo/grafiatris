import { Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "@/app/i18n";
import { useCan } from "@/app/permissions";
import { ColumnsButton, DataTable } from "@/components/modules/DataTable";
import { FormPage } from "@/components/modules/FormPage";
import { Bar, ListPage, Said } from "@/components/modules/ListPage";
import { Part, Problem } from "@/components/modules/parts";
import { Pick } from "@/components/modules/Pick";
import { BAR, LIST, moment, PLAIN, PRIMARY } from "@/components/modules/text";
import { useColumns, type Column } from "@/components/modules/use-columns";
import { NotRead } from "@/components/ui/NotRead";
import { Pager } from "@/components/ui/Pager";
import { Select } from "@/components/ui/Select";
import {
  ARRIVAL_LATE_MS,
  ARRIVAL_NAMES,
  EVENTS,
  LEAVING_NAMES,
  STATE_NAMES,
  UNSEEN,
  type Scale,
} from "@/domain/clinic-emergency";
import { PERMISSION } from "@/domain/permissions";
import {
  clinicEmergencies,
  clinicEmergency,
  moveClinicEmergency,
  placeClinicEmergency,
  reopenClinicEmergency,
} from "@/server/clinic-emergency.functions";
import type { Emergency as One, May, readEmergency } from "@/server/clinic/emergency";
import { Attention } from "./Care";
import type { InTab } from "./ClinicScreen";
import { ArrivalForm, ArriveForm, IdentifyForm, LeaveForm, TriageForm } from "./EmergencyForms";
import { calledOf, clockOf, lasting, stayText, ticketOf, useNow } from "./emergency-text";
import { LevelTag, TriageFacts } from "./EmergencyParts";
import { Chosen } from "./Finder";
import { Empty, Facts, History } from "./parts";
import { carePlace, emergencyPlace } from "./sections";
import { VitalsTable } from "./Vitals";
import { hourOf } from "./when";
import { Why, type Asked } from "./Why";

const EVERY_MS = 30_000;
const FAILED = "No se pudo completar.";
type Row = One & { now: number; late: boolean; again: boolean; over: string };

/** Where they are in all of it. */
const stageOf = ({ status, level, careName, observedAt }: One): string =>
  status === "left"
    ? t("Egresó")
    : status === "care" && observedAt !== null
      ? t("En observación desde las {0}", { 0: hourOf(observedAt) })
      : status === "care"
        ? t("Lo atiende {0}", { 0: careName })
        : level
          ? t("Espera atención")
          : t("Espera triaje");

const PATIENT: Column<Row> = { id: "patient", name: "Paciente", cell: calledOf, long: true };
const REASON: Column<Row> = {
  id: "reason",
  name: "Motivo",
  cell: (one) =>
    one.closed ? <span className="text-faint">{t("Reservado")}</span> : one.arrival.reason,
  long: true,
};
const THERE: Column<Row>[] = [
  { id: "level", name: "Nivel", cell: (one) => <LevelTag level={one.level} /> },
  PATIENT,
  {
    id: "waits",
    name: "Tiempo",
    cell: (one) => (
      <span className={one.late ? "font-medium text-danger" : ""}>
        {lasting(one.now - one.arrivedAt)}
        {one.again
          ? ` · ${t("Repetir triaje")}`
          : one.late
            ? ` · ${one.level === 1 ? t("Atender ya") : t("Fuera de tiempo")}`
            : ""}
      </span>
    ),
  },
  {
    id: "stage",
    name: "Estado",
    cell: (one) => (
      <>
        {stageOf(one)}
        {one.over ? <span className="block font-medium text-danger">{one.over}</span> : null}
      </>
    ),
    long: true,
  },
  { id: "area", name: "Área", cell: (one) => one.area },
  REASON,
  { id: "number", name: "Turno", cell: (one) => String(one.number) },
  { id: "arrived", name: "Llegada", cell: (one) => hourOf(one.arrivedAt) },
  {
    id: "way",
    name: "Cómo llegó",
    cell: (one) => t(ARRIVAL_NAMES[one.arrival.way]),
    extra: true,
  },
];
const LEFT: Column<Row>[] = [
  { id: "left", name: "Egreso", cell: (one) => (one.leftAt ? moment(one.leftAt) : "") },
  PATIENT,
  { id: "level", name: "Nivel", cell: (one) => <LevelTag level={one.level} /> },
  {
    id: "to",
    name: "Destino",
    cell: (one) => (one.leaving ? t(LEAVING_NAMES[one.leaving.to]) : ""),
  },
  REASON,
  { id: "number", name: "Turno", cell: (one) => String(one.number) },
  { id: "arrived", name: "Llegada", cell: (one) => moment(one.arrivedAt) },
];

type Board = { left: boolean; emergencies: One[]; scale: Scale; may: May; more: boolean };
/** Who is in the emergency service, the most urgent first, and who has left it. */
export function Emergency(tab: InTab) {
  const { orgId, active, seen, onOpen, onChanged } = tab;
  const [left, setLeft] = useState(false);
  const [page, setPage] = useState(0);
  const [picked, setPicked] = useState("");
  /** Who was just written down: chosen as soon as they are in the list. */
  const [arrived, setArrived] = useState("");
  const [doing, setDoing] = useState<"arrive" | One | null>(null);
  const [read, setRead] = useState<Board | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const thereColumns = useColumns("clinic-emergency", THERE);
  const leftColumns = useColumns("clinic-emergency-left", LEFT);
  const now = useNow(active, read);
  const asking = JSON.stringify([orgId, left, page]);
  /** What the rows in sight were asked for with. */
  const [readOf, setReadOf] = useState("");
  const late = readOf !== asking;
  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    const answer = await clinicEmergencies({ data: { orgId, left, page } }).catch(() => null);
    if (mine !== turn.current) return;
    setFailed(!answer?.ok);
    if (answer?.ok) {
      setRead({ ...answer, left });
      setReadOf(asking);
    }
  }, [orgId, left, page, asking]);
  useEffect(() => {
    // What is on its way is of what was asked before.
    turn.current += 1;
    const wait = setTimeout(() => void load(), 0);
    return () => clearTimeout(wait);
  }, [load, seen]);
  const watched = active && !doing && !left;
  useEffect(() => {
    if (!watched) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, EVERY_MS);
    return () => window.clearInterval(timer);
  }, [watched, load]);

  const shown = read?.left === left ? read : null;
  const rows = shown?.emergencies.map((one): Row => ({
    ...one,
    now,
    ...clockOf(one, shown.scale, now),
    over: stayText(one, shown.scale, now),
  }));
  const there = !late && !failed;
  const one = there ? rows?.find(({ id }) => id === picked) : undefined;
  // Of other rows, or of some that could not be read: it is chosen again, and does not come back.
  if (picked && !one) setPicked("");
  if (arrived && !there) setArrived("");
  else if (arrived && rows?.some(({ id }) => id === arrived)) {
    setPicked(arrived);
    setArrived("");
  }
  const open = ({ id }: { id: string }) => onOpen(emergencyPlace(id));
  const back = () => setDoing(null);
  const saved = () => {
    back();
    onChanged();
  };
  const attend = async ({ id, version }: One) => {
    setBusy(true);
    const answer = await moveClinicEmergency({ data: { id, version, to: "care" } }).catch(
      () => null,
    );
    setError(answer?.ok ? "" : t(answer?.error ?? FAILED));
    setBusy(false);
    onChanged();
    if (answer?.ok) open({ id });
  };
  const arrive = (look: string) => (
    <button type="button" onClick={() => setDoing("arrive")} className={look}>
      <Plus className="size-4" aria-hidden="true" />
      {t("Registrar llegada")}
    </button>
  );
  const count = (is: (row: Row) => boolean) => rows?.filter(is).length ?? 0;
  const columns = left ? leftColumns : thereColumns;
  return (
    <>
      {doing === "arrive" ? (
        <ArriveForm
          {...tab}
          onBack={back}
          onSaved={(id) => {
            setArrived(id);
            saved();
          }}
        />
      ) : doing && shown ? (
        <TriageForm
          emergency={doing}
          scale={shown.scale}
          onTell={tab.onTell}
          onBack={back}
          onSaved={saved}
        />
      ) : null}
      <div className={doing ? "hidden" : "h-full"}>
        <ListPage
          tools={
            <>
              <Select
                label={t("Ver")}
                value={left ? "left" : "there"}
                onChange={(next) => {
                  setLeft(next === "left");
                  setPicked("");
                  setPage(0);
                  setError("");
                }}
                className="min-w-40 @max-3xl:min-w-32 @max-3xl:flex-1 text-sm"
              >
                <option value="there">{t("En emergencia")}</option>
                <option value="left">{t("Egresos")}</option>
              </Select>
              <p
                data-ui="clinic-emergency-count"
                className="min-w-52 flex-1 text-sm text-muted @max-3xl:order-last @max-3xl:basis-full"
              >
                {left || !rows || !there
                  ? ""
                  : t("Esperan triaje: {0} · Esperan atención: {1} · Fuera de tiempo: {2}", {
                      0: count(({ status, level }) => status === "waiting" && !level),
                      1: count(({ status, level }) => status === "waiting" && level !== null),
                      2: count(({ late, over }) => late || over !== ""),
                    })}
              </p>
              <ColumnsButton columns={left ? LEFT : THERE} chosen={columns} />
              {arrive(PRIMARY)}
            </>
          }
          bar={
            <Bar
              chosen={one && `${ticketOf(one)} · ${calledOf(one)}`}
              onOpen={() => one && open(one)}
            >
              {one && shown && one.status !== "left" ? (
                <>
                  {shown.may.triage ? (
                    <button type="button" onClick={() => setDoing(one)} className={BAR}>
                      {one.level ? t("Nuevo triaje") : t("Triaje")}
                    </button>
                  ) : null}
                  {shown.may.care && one.status === "waiting" ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void attend(one)}
                      className={BAR}
                    >
                      {t("Atender")}
                    </button>
                  ) : null}
                </>
              ) : null}
            </Bar>
          }
          foot={
            left && shown && (page > 0 || shown.more) ? (
              <div className="shrink-0 border-t border-line px-3 py-1">
                <Pager
                  page={page}
                  more={shown.more}
                  onPage={(next) => {
                    // Another one only from one that is there, or that could not be read.
                    if (!late || failed) setPage(next);
                  }}
                />
              </div>
            ) : null
          }
        >
          {error ? (
            <div className="px-3 py-2">
              <Problem>{error}</Problem>
            </div>
          ) : null}
          {failed ? (
            <NotRead onRetry={() => void load()} />
          ) : !rows || (late && !rows.length) ? (
            <Said>
              <p className="text-sm text-muted">{t("Cargando…")}</p>
            </Said>
          ) : rows.length ? (
            <DataTable
              name={left ? "clinic-emergency-left" : "clinic-emergency"}
              label={left ? t("Egresos") : t("En emergencia")}
              columns={columns.shown}
              rows={rows}
              late={late}
              keyOf={({ id }) => id}
              chosen={picked}
              onChoose={setPicked}
              onOpen={open}
            />
          ) : left ? (
            <Empty text={t("Todavía no hay egresos.")} />
          ) : (
            <Empty text={t("No hay nadie en emergencia.")}>{arrive(PLAIN)}</Empty>
          )}
        </ListPage>
      </div>
    </>
  );
}

type Read = Awaited<ReturnType<typeof readEmergency>>;
type Doing = "triage" | "arrival" | "identify" | "leave" | { care: string | null };
/** One time somebody came, in a tab of its own: all that was done, and what is done next. */
export function EmergencyPage({ id, ...tab }: InTab & { id: string }) {
  const { orgId, active, seen, asked, onOpen, onTell, onChanged } = tab;
  const practises = useCan(PERMISSION.clinicPractise);
  const [read, setRead] = useState<Read | null>(null);
  const [error, setError] = useState("");
  const [asks, setAsks] = useState<Asked>();
  const [doing, setDoing] = useState<Doing | null>(null);
  const [busy, setBusy] = useState(false);
  const now = useNow(active, read);
  const load = useCallback(async () => {
    const answer = await clinicEmergency({ data: { id } }).catch(() => null);
    setAsks(answer?.ok ? undefined : answer?.asks);
    setError(answer?.ok ? "" : t(answer?.error ?? FAILED));
    if (!answer?.ok) return;
    setRead(answer);
    onTell({ title: t("Emergencia: {0}", { 0: calledOf(answer.emergency) }) });
  }, [id, onTell]);
  // What is being written is not taken away.
  const idle = doing === null;
  useEffect(() => {
    if (!idle) return;
    const wait = setTimeout(() => void load(), 0);
    return () => clearTimeout(wait);
  }, [load, idle, seen, asked]);
  if (!read && asks) return <Why orgId={orgId} of={asks} onDone={() => void load()} />;
  if (!read)
    return (
      <div className="p-4 text-sm text-muted">
        {error ? <Problem>{error}</Problem> : t("Cargando…")}
      </div>
    );
  const { emergency, triages, events, cares, scale, may } = read;
  const { patient, arrival, leaving, status, version, level } = emergency;
  const back = () => setDoing(null);
  const saved = () => {
    back();
    onChanged();
  };
  const of = { emergency, onBack: back, onSaved: saved };
  if (doing === "triage") return <TriageForm {...of} scale={scale} onTell={onTell} />;
  if (doing === "arrival") return <ArrivalForm {...of} onTell={onTell} />;
  if (doing === "identify") return <IdentifyForm {...of} {...tab} />;
  if (doing === "leave") return <LeaveForm {...of} may={may} onTell={onTell} />;
  if (doing && patient)
    return (
      <Attention
        tab={tab}
        of={{
          patient,
          emergency: { id, reason: triages[0]?.data.reason ?? arrival.reason ?? "" },
          ...(doing.care ? { id: doing.care } : {}),
        }}
        onBack={back}
        onSaved={saved}
      />
    );

  const change = async (run: () => Promise<{ ok: boolean; error?: string }>) => {
    setBusy(true);
    const answer = await run().catch(() => null);
    setBusy(false);
    if (!answer?.ok) return setError(t(answer?.error ?? FAILED));
    setError("");
    onChanged();
    await load();
  };
  const move = (to: "care" | "waiting" | "observed" | "unobserved") =>
    void change(() => moveClinicEmergency({ data: { id, version, to } }));
  const there = status !== "left";
  const { late, again } = clockOf(emergency, scale, now);
  const over = stayText(emergency, scale, now);
  const returns =
    leaving &&
    now < emergency.leftAt! + ARRIVAL_LATE_MS &&
    (may.care || UNSEEN.includes(leaving.to));
  const action = (name: string, run: () => void, look = PLAIN) => (
    <button type="button" disabled={busy} onClick={run} className={look}>
      {name}
    </button>
  );
  const main = status === "waiting" && level ? PRIMARY : PLAIN;
  return (
    <FormPage
      name="clinic-emergency-page"
      over={ticketOf(emergency)}
      title={calledOf(emergency)}
      about={[
        t("Llegó: {0}", { 0: moment(emergency.arrivedAt) }),
        stageOf(emergency),
        ...(there ? [lasting(now - emergency.arrivedAt)] : []),
      ].join(" · ")}
      error={error}
      aside={
        <>
          <LevelTag level={level} />
          {there && may.triage
            ? action(
                level ? t("Nuevo triaje") : t("Triaje"),
                () => setDoing("triage"),
                level ? PLAIN : PRIMARY,
              )
            : null}
          {may.care && status === "waiting" ? action(t("Atender"), () => move("care"), main) : null}
          {may.care && status === "care" && !cares.length
            ? action(t("Volver a la espera"), () => move("waiting"))
            : null}
          {may.care && status === "care"
            ? emergency.observedAt === null
              ? action(t("Pasar a observación"), () => move("observed"))
              : action(t("Quitar de observación"), () => move("unobserved"))
            : null}
          {there ? action(t("Egreso"), () => setDoing("leave")) : null}
          {returns
            ? action(
                t("Anular egreso"),
                () => void change(() => reopenClinicEmergency({ data: { id, version } })),
              )
            : null}
        </>
      }
    >
      {late ? (
        <p
          role="status"
          data-ui="clinic-emergency-late"
          className="text-sm font-medium text-danger"
        >
          {again
            ? t("Espera más de lo previsto para su nivel: repite el triaje.")
            : level
              ? t("Ya pasó el tiempo previsto para atenderle.")
              : t("Ya pasó el tiempo previsto para el triaje.")}
        </p>
      ) : null}
      {over ? (
        <p
          role="status"
          data-ui="clinic-emergency-over"
          className="text-sm font-medium text-danger"
        >
          {t("{0}: decide su egreso o dónde sigue.", { 0: over })}
        </p>
      ) : null}
      <Part title={t("Paciente")}>
        {patient ? (
          <Chosen
            patient={patient}
            onOpen={() => onOpen(patient.id)}
            {...(there && !cares.length ? { onChange: () => setDoing("identify") } : {})}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-48 flex-1 text-sm text-muted">{t("No se sabe quién es.")}</p>
            {there ? action(t("Decir quién es"), () => setDoing("identify")) : null}
          </div>
        )}
      </Part>
      <Part title={t("Llegada")}>
        <Facts
          of={[
            [t("Cómo llegó"), t(ARRIVAL_NAMES[arrival.way])],
            [t("Cómo reconocerle"), arrival.label],
            [t("Quién le trae"), arrival.broughtBy],
            [t("Teléfono de quien le trae"), arrival.phone],
            [t("Fuente de información"), arrival.source ?? ""],
            [t("Referido de"), arrival.sentBy ?? ""],
            ...(arrival.reason === null ? [] : ([[t("Motivo"), arrival.reason]] as const)),
          ]}
        />
        {there ? action(t("Corregir la llegada"), () => setDoing("arrival")) : null}
      </Part>
      {(there && may.triage && scale.areas.length) || emergency.area ? (
        <Part title={t("Área")}>
          {there && may.triage ? (
            <Pick
              label={t("Dónde está")}
              none={t("Sin decir")}
              disabled={busy}
              // One that is no longer of the centre is still where they were said to be.
              choices={[...new Set([...scale.areas, emergency.area])]
                .filter(Boolean)
                .map((area) => ({ id: area, name: area }))}
              value={emergency.area}
              onChange={(area) => {
                if (area !== emergency.area)
                  void change(() => placeClinicEmergency({ data: { id, version, area } }));
              }}
            />
          ) : (
            <p className="text-sm">{emergency.area}</p>
          )}
        </Part>
      ) : null}
      {may.clinical ? (
        <Part title={t("Triaje")}>
          {triages.length ? (
            <ol className="space-y-4">
              {triages.map((one) => (
                <li key={one.id} className="border-b border-line pb-4 last:border-0 last:pb-0">
                  <TriageFacts of={one} />
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-muted">{t("Todavía no tiene triaje.")}</p>
          )}
        </Part>
      ) : null}
      {triages.length ? (
        <Part title={t("Signos vitales")}>
          <VitalsTable
            records={triages
              .filter(({ data }) => Object.keys(data.take.values).length)
              .map(({ actor, data }) => ({
                id: "",
                centre: emergency.centre,
                actor,
                data: { takes: [data.take] },
              }))}
            born={patient?.born ?? null}
            onOpen={() => {}}
          />
        </Part>
      ) : null}
      {may.care && practises ? (
        <Part title={t("Atención médica")}>
          {cares.length ? (
            <ul className={LIST}>
              {cares.map((one) => (
                <li key={one.id}>
                  <button
                    type="button"
                    onClick={() =>
                      one.status === "draft"
                        ? setDoing({ care: one.id })
                        : onOpen(carePlace(one.id))
                    }
                    className="w-full px-4 py-2.5 text-left text-sm hover:bg-elevated"
                  >
                    <span className="block font-medium">{moment(one.start)}</span>
                    <span className="text-xs text-muted">
                      {one.actor}
                      {one.status === "draft" ? ` · ${t("Sin terminar")}` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {status === "waiting" ? (
            <p className="text-sm text-muted">
              {t("Marca que lo atiendes para escribir la atención.")}
            </p>
          ) : !patient ? (
            <p className="text-sm text-muted">
              {t("Di primero quién es: si no se sabe, regístralo como paciente sin identificar.")}
            </p>
          ) : status === "care" || returns ? (
            action(
              cares.length ? t("Escribir otra atención") : t("Escribir la atención"),
              () => setDoing({ care: null }),
              cares.length ? PLAIN : PRIMARY,
            )
          ) : null}
        </Part>
      ) : null}
      {leaving ? (
        <Part title={t("Egreso")}>
          <Facts
            of={[
              [t("Destino"), t(LEAVING_NAMES[leaving.to])],
              [t("Fecha y hora"), moment(emergency.leftAt!)],
              ...(leaving.state
                ? ([[t("Condición al salir"), t(STATE_NAMES[leaving.state])]] as const)
                : []),
              ...(leaving.place
                ? ([[t("Establecimiento al que va"), leaving.place]] as const)
                : []),
              ...(leaving.service
                ? ([[t("Servicio que lo recibe"), leaving.service]] as const)
                : []),
              ...(leaving.days ? ([[t("Días de reposo"), String(leaving.days)]] as const) : []),
              ...(leaving.note
                ? ([[leaving.to === "died" ? t("Causa") : t("Notas"), leaving.note]] as const)
                : []),
            ]}
          />
        </Part>
      ) : null}
      <Part title={t("Historial")}>
        <History
          name="clinic-emergency-history"
          of={events.map((one) => ({ ...one, what: t(EVENTS[one.what] ?? one.what) }))}
        />
      </Part>
    </FormPage>
  );
}
