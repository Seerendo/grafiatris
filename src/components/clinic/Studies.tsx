import { Download, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { intl, t } from "@/app/i18n";
import { useCan } from "@/app/permissions";
import { NoRows, Tag, useDoing, useLog, Wrong } from "@/components/admin/parts";
import { DataTable } from "@/components/modules/DataTable";
import { download } from "@/components/modules/download";
import { ROW, TextArea, TextInput } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { Bar, ListPage, Nothing } from "@/components/modules/ListPage";
import { Part, Problem } from "@/components/modules/parts";
import { Pick } from "@/components/modules/Pick";
import { toFirstWrong, useSending } from "@/components/modules/sending";
import { useUnsaved } from "@/components/modules/tabs";
import { BAR, moment, PLAIN, PRIMARY } from "@/components/modules/text";
import type { Column } from "@/components/modules/use-columns";
import { PERMISSION } from "@/domain/permissions";
import {
  averageRisk,
  FACT_IDS,
  FACTS,
  FEWEST,
  highestRisk,
  MOST_MONTHS,
  STATE_NAMES,
  TRAIT_IDS,
  TRAITS,
  type Fact,
  type Study,
  type Trait,
} from "@/domain/studies";
import { uuid } from "@/lib/uuid";
import { studyAsk, studyList, studyReview, studyTake } from "@/server/clinic-studies.functions";
import type { InTab } from "./ClinicScreen";
import { CHECK } from "./PatientFields";
import { ZONE } from "./use-catalog";

const monthName = (month: string): string =>
  new Date(`${month}-15T12:00:00`).toLocaleDateString(intl(), { month: "long", year: "numeric" });
const spanOf = ({ from, to }: Pick<Study, "from" | "to">): string =>
  from === to ? monthName(from) : `${monthName(from)} – ${monthName(to)}`;
const percent = (part: number): string =>
  part.toLocaleString(intl(), { style: "percent", maximumFractionDigits: 1 });

/** The months that are over, the last one first. */
function monthsOver(): { id: string; name: string }[] {
  const now = new Date();
  return Array.from({ length: MOST_MONTHS * 2 }, (_, at) => {
    const first = new Date(now.getFullYear(), now.getMonth() - 1 - at, 1);
    const id = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, "0")}`;
    return { id, name: monthName(id) };
  });
}

const COLUMNS: Column<Study>[] = [
  { id: "title", name: "Estudio", cell: (one) => one.title, long: true },
  { id: "span", name: "Meses", cell: spanOf, long: true },
  { id: "patients", name: "Pacientes", cell: (one) => one.report.patients.toLocaleString(intl()) },
  {
    id: "state",
    name: "Estado",
    cell: (one) => (
      <Tag bad={one.state === "refused" || one.state === "over"}>{t(STATE_NAMES[one.state])}</Tag>
    ),
  },
  { id: "actor", name: "Quién lo pidió", cell: (one) => one.actor, long: true },
  { id: "at", name: "Fecha y hora", cell: (one) => moment(one.at) },
];

/** Data for studies, without identity: asked for by some, and reviewed by others. */
export function Studies({ orgId, seen, onChanged, onTell }: InTab) {
  const asks = useCan(PERMISSION.clinicStudy);
  const supervises = useCan(PERMISSION.clinicSupervise);
  const { said, rows, error, more } = useLog(
    (before) => studyList({ data: { orgId, before } }),
    (answer) => answer.studies,
    seen,
  );
  const [picked, setPicked] = useState("");
  const [open, setOpen] = useState<"new" | "one" | null>(null);
  const one = rows.find(({ id }) => id === picked);
  const back = () => setOpen(null);
  return (
    <>
      {open === "new" ? (
        <NewStudy
          orgId={orgId}
          onBack={back}
          onMade={(id) => {
            setPicked(id);
            setOpen("one");
            onChanged();
          }}
          onTell={onTell}
        />
      ) : open === "one" && one ? (
        <OneStudy key={one.id} study={one} onBack={back} onChanged={onChanged} onTell={onTell} />
      ) : null}
      <div className={open === "new" || (open && one) ? "hidden" : "h-full"}>
        <ListPage
          tools={
            asks ? (
              <button type="button" onClick={() => setOpen("new")} className={PRIMARY}>
                <Plus className="size-4" aria-hidden="true" />
                {t("Nuevo estudio")}
              </button>
            ) : null
          }
          bar={
            <>
              <Wrong>{error}</Wrong>
              <Bar chosen={one?.title}>
                {one ? (
                  <button type="button" onClick={() => setOpen("one")} className={BAR}>
                    {t("Ver estudio")}
                  </button>
                ) : null}
              </Bar>
            </>
          }
          foot={
            more ? (
              <div className="shrink-0 border-t border-line p-2">
                <button type="button" onClick={more} className={PLAIN}>
                  {t("Ver más")}
                </button>
              </div>
            ) : null
          }
        >
          {rows.length ? (
            <DataTable
              name="clinic-studies"
              label={t("Estudios")}
              columns={COLUMNS}
              rows={rows}
              keyOf={({ id }) => id}
              chosen={picked}
              onChoose={setPicked}
              onOpen={({ id }) => {
                setPicked(id);
                setOpen("one");
              }}
            />
          ) : said ? (
            <Nothing name="clinic-no-studies" title={t("Todavía no hay estudios.")}>
              {asks && !supervises
                ? t(
                    "Aquí verás los que pidas: de qué meses son, en qué estado están y, cuando se aprueben, sus datos sin identidad.",
                  )
                : t(
                    "Cuando alguien del centro pida datos sin identidad para un estudio, verás aquí quién lo pidió, de qué meses y en qué estado está.",
                  )}
            </Nothing>
          ) : (
            <NoRows>{error ? "" : t("Cargando…")}</NoRows>
          )}
        </ListPage>
      </div>
    </>
  );
}

function NewStudy({
  orgId,
  onBack,
  onMade,
  onTell,
}: {
  orgId: string;
  onBack: () => void;
  onMade: (id: string) => void;
  onTell: (change: { dirty: boolean }) => void;
}) {
  const [id] = useState(() => uuid());
  const [months] = useState(monthsOver);
  const [first] = useState({
    title: "",
    purpose: "",
    from: "",
    to: "",
    traits: ["age", "period", "sex"] as Trait[],
    facts: [...FACT_IDS] as Fact[],
  });
  const [data, setData] = useState(first);
  const set = (change: Partial<typeof first>) => setData((now) => ({ ...now, ...change }));
  const [tried, setTried] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const { busy, error, send } = useSending(() => onMade(id));
  const dirty = JSON.stringify(data) !== JSON.stringify(first);
  useUnsaved(dirty, onTell);
  const wrong = {
    title: data.title.trim() ? "" : t("Escribe el nombre."),
    purpose: data.purpose.trim() ? "" : t("Escribe para qué se usarán los datos."),
    from: data.from ? "" : t("Elige el primer mes."),
    to: !data.to
      ? t("Elige el último mes.")
      : data.to < data.from
        ? t("El último mes es anterior al primero.")
        : "",
    facts: data.facts.length ? "" : t("Elige al menos uno."),
  };
  const said = (key: keyof typeof wrong) => (tried ? wrong[key] : "");
  const flip = <T extends string>(list: T[], one: T, on: boolean): T[] =>
    on ? [...list, one] : list.filter((other) => other !== one);
  return (
    <FormPage
      name="study-form"
      title={t("Nuevo estudio")}
      dirty={dirty}
      onBack={onBack}
      error={error}
      foot={
        <button type="submit" disabled={busy} className={PRIMARY}>
          {busy ? t("Preparando…") : t("Pedir los datos")}
        </button>
      }
      onSubmit={(event) => {
        setTried(true);
        if (Object.values(wrong).some(Boolean)) {
          event.preventDefault();
          toFirstWrong(box.current);
          return;
        }
        void send(event, () => studyAsk({ data: { id, orgId, zone: ZONE, ...data } }));
      }}
    >
      <div ref={box} className="space-y-4">
        <Part title={t("Estudio")}>
          <TextInput
            label={t("Nombre del estudio")}
            required
            autoFocus
            most={120}
            value={data.title}
            onChange={(title) => set({ title })}
            error={said("title")}
            hint={t("No escribas el nombre de ningún paciente.")}
          />
          <TextArea
            label={t("Para qué se usarán los datos")}
            required
            most={1000}
            value={data.purpose}
            onChange={(purpose) => set({ purpose })}
            error={said("purpose")}
          />
          <div className={ROW}>
            <Pick
              label={t("Desde")}
              required
              choices={months}
              value={data.from}
              onChange={(from) => set({ from })}
              error={said("from")}
            />
            <Pick
              label={t("Hasta")}
              required
              choices={months}
              value={data.to}
              onChange={(to) => set({ to })}
              error={said("to")}
            />
          </div>
        </Part>
        <Part title={t("Quiénes son, sin decir quién")}>
          <p className="text-sm text-muted">
            {t(
              "Cuantos menos elijas, más detalle queda en cada uno: los datos se agrupan hasta que cada combinación sea de al menos {0} pacientes.",
              { 0: FEWEST },
            )}
          </p>
          <div className={ROW}>
            {TRAIT_IDS.map((one) => (
              <label key={one} className={CHECK}>
                <input
                  type="checkbox"
                  checked={data.traits.includes(one)}
                  onChange={(event) =>
                    set({ traits: flip(data.traits, one, event.target.checked) })
                  }
                />
                {t(TRAITS[one].name)}
              </label>
            ))}
          </div>
        </Part>
        <Part title={t("Qué se estudia")}>
          <div className={ROW}>
            {FACT_IDS.map((one) => (
              <label key={one} className={CHECK}>
                <input
                  type="checkbox"
                  checked={data.facts.includes(one)}
                  onChange={(event) => set({ facts: flip(data.facts, one, event.target.checked) })}
                />
                {t(FACTS[one])}
              </label>
            ))}
          </div>
          <Problem>{said("facts")}</Problem>
        </Part>
      </div>
    </FormPage>
  );
}

function OneStudy({
  study,
  onBack,
  onChanged,
  onTell,
}: {
  study: Study;
  onBack: () => void;
  onChanged: () => void;
  onTell: (change: { dirty: boolean }) => void;
}) {
  const reviews = useCan(PERMISSION.clinicSupervise) && !study.mine && study.state === "waiting";
  const [note, setNote] = useState("");
  const doing = useDoing(async () => onChanged());
  useUnsaved(Boolean(note), onTell);
  const { report } = study;
  const review = async (said: "approved" | "refused") => {
    if (await doing.run(() => studyReview({ data: { id: study.id, review: said, note } })))
      setNote("");
  };
  const take = async () => {
    const answer = await doing.run(() => studyTake({ data: { id: study.id } }));
    if (answer) download(`estudio-${study.from}-${study.to}.csv`, answer.file, "text/csv");
  };
  const count = (one: number) => one.toLocaleString(intl());
  const measured: [string, string][] = [
    [t("Pacientes"), count(report.patients)],
    [t("Atenciones"), count(report.rows)],
    [
      t("Se dejaron fuera por ser reconocibles"),
      t("{0} atenciones de {1} pacientes", {
        0: count(report.leftRows),
        1: count(report.leftPatients),
      }),
    ],
    [t("Pacientes del grupo más pequeño"), count(report.smallest)],
    [t("Riesgo más alto de acertar quién es alguien"), percent(highestRisk(report))],
    [t("Riesgo medio"), percent(averageRisk(report))],
    [t("Diagnósticos dichos con menos detalle"), count(report.blurred)],
  ];
  return (
    <FormPage
      name="study"
      title={study.title}
      about={`${t(STATE_NAMES[study.state])} · ${spanOf(study)}`}
      dirty={Boolean(note)}
      onBack={onBack}
      error={doing.error && t(doing.error)}
      foot={
        reviews ? (
          <>
            <button
              type="button"
              disabled={doing.busy}
              onClick={() => void review("refused")}
              className={PLAIN}
            >
              {t("Rechazar")}
            </button>
            <button
              type="button"
              disabled={doing.busy}
              onClick={() => void review("approved")}
              className={PRIMARY}
            >
              {t("Aprobar")}
            </button>
          </>
        ) : study.mine && study.state === "approved" ? (
          <button
            type="button"
            disabled={doing.busy}
            onClick={() => void take()}
            className={PRIMARY}
          >
            <Download aria-hidden="true" className="size-4" />
            {t("Descargar archivo")}
          </button>
        ) : undefined
      }
    >
      <Part title={t("Estudio")}>
        <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{study.purpose}</p>
        <p className="text-sm text-muted">
          {t("Lo pidió {0} el {1}.", { 0: study.actor, 1: moment(study.at) })}
        </p>
        {study.reviewer ? (
          <p className="text-sm text-muted">{t("Lo revisó {0}.", { 0: study.reviewer })}</p>
        ) : null}
        {study.note ? (
          <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{study.note}</p>
        ) : null}
        {study.state === "waiting" || study.state === "approved" ? (
          <p className="text-sm text-muted">
            {study.state === "waiting"
              ? study.mine
                ? t("Protección de datos tiene que aprobarlo para que puedas descargarlo.")
                : t("Si nadie lo revisa, se borra el {0}.", { 0: moment(study.until) })
              : t("El archivo se borra el {0}.", { 0: moment(study.until) })}
          </p>
        ) : null}
      </Part>
      <Part title={t("Riesgo de reconocer a alguien")}>
        <dl className="grid gap-x-6 gap-y-3 text-sm @3xl:grid-cols-2">
          {measured.map(([name, value]) => (
            <div key={name}>
              <dt className="text-muted">{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted">
          {t(
            "Es el riesgo para quien solo conoce la edad, el sexo, dónde vive y cuándo vino. Alguien que sepa más de un paciente podría reconocerlo.",
          )}
        </p>
        {study.overlaps ? (
          <p className="text-sm text-danger">
            {t(
              "Ya se aprobaron estudios de esos meses: {0}. Juntos pueden decir más que cada uno por separado.",
              { 0: study.overlaps },
            )}
          </p>
        ) : null}
      </Part>
      <Part title={t("Qué tiene el archivo")}>
        <dl className="grid gap-x-6 gap-y-3 text-sm @3xl:grid-cols-2">
          {TRAIT_IDS.flatMap((trait) => {
            const level = TRAITS[trait].levels.find(([id]) => id === report.detail[trait]);
            return level ? (
              <div key={trait}>
                <dt className="text-muted">{t(TRAITS[trait].name)}</dt>
                <dd>{t(level[1])}</dd>
              </div>
            ) : (
              []
            );
          })}
          {report.facts.map((fact) => (
            <div key={fact}>
              <dt className="text-muted">{t(FACTS[fact])}</dt>
              <dd>{t("Sale")}</dd>
            </div>
          ))}
        </dl>
      </Part>
      {reviews ? (
        <Part title={t("Revisión")}>
          <TextArea
            label={t("Explicación")}
            most={500}
            value={note}
            onChange={setNote}
            hint={t("Obligatoria si lo rechazas.")}
          />
        </Part>
      ) : null}
    </FormPage>
  );
}
