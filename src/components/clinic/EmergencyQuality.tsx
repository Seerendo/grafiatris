import { useState, type FormEvent, type ReactNode } from "react";
import { intl, t } from "@/app/i18n";
import { useRead } from "@/components/admin/parts";
import { TextArea } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { Part } from "@/components/modules/parts";
import { Pick } from "@/components/modules/Pick";
import { useSending } from "@/components/modules/sending";
import { useUnsaved } from "@/components/modules/tabs";
import { PLAIN, PRIMARY } from "@/components/modules/text";
import { Select } from "@/components/ui/Select";
import { ageOn } from "@/domain/clinic";
import { LEVELS, type Level } from "@/domain/clinic-emergency";
import type { Waited } from "@/domain/clinic-emergency-figures";
import {
  emergencyQuality,
  nextTriageReview,
  saveTriageReview,
} from "@/server/clinic-emergency.functions";
import type { ToReview } from "@/server/clinic/emergency-quality";
import type { InTab } from "./ClinicScreen";
import { lasting, levelText } from "./emergency-text";
import { LevelTag, TriageFacts } from "./EmergencyParts";
import { Facts } from "./parts";
import { CHECK } from "./PatientFields";
import { VitalsTable } from "./Vitals";
import { dayAt } from "./when";

type Quarter = { name: string; from: number; to: number };
/** This one and the four before. */
function quarters(): Quarter[] {
  const now = new Date();
  const first = Math.floor(now.getMonth() / 3) * 3;
  return Array.from({ length: 5 }, (_, back) => {
    const from = new Date(now.getFullYear(), first - back * 3, 1);
    const to = new Date(now.getFullYear(), first - back * 3 + 3, 1);
    return {
      name: t("Trimestre {0} de {1}", { 0: from.getMonth() / 3 + 1, 1: from.getFullYear() }),
      from: from.getTime(),
      to: to.getTime(),
    };
  });
}
const dayName = (at: number) =>
  new Date(at).toLocaleDateString(intl(), { day: "numeric", month: "long", year: "numeric" });
/** How many were seen in time; where the time is none, what says it, if anybody was seen. */
function inTimeText({ count, median, due, inTime }: Waited): string {
  if (due !== null) return part(inTime, due);
  if (median !== null) return t("De inmediato: mira la mediana");
  return count ? t("De inmediato: nadie atendido todavía") : "—";
}
const time = (minutes: number | null) => (minutes === null ? "—" : lasting(minutes * 60_000));
const part = (some: number | null, all: number | null) =>
  !all || some === null
    ? "—"
    : t("{0} de {1} ({2})", {
        0: some,
        1: all,
        2: (some / all).toLocaleString(intl(), { style: "percent", maximumFractionDigits: 0 }),
      });

/** How the service goes: the times of each level, and the triages that are looked at again. */
export function EmergencyQuality({ orgId, seen, onTell, onChanged }: InTab) {
  const [all] = useState(quarters);
  const [at, setAt] = useState(0);
  return (
    <Quality
      key={at}
      {...{ orgId, seen, onTell, onChanged }}
      span={all[at]!}
      choose={
        <Select
          label={t("Periodo")}
          value={String(at)}
          onChange={(value) => setAt(Number(value))}
          className="min-w-40 text-sm"
        >
          {all.map(({ name }, index) => (
            <option key={name} value={index}>
              {name}
            </option>
          ))}
        </Select>
      }
    />
  );
}

function Quality({
  orgId,
  seen,
  span: { name: period, from, to },
  choose,
  onTell,
  onChanged,
}: Omit<InTab, "active" | "asked" | "centres" | "onOpen" | "onSwap" | "onRegister"> & {
  span: Quarter;
  choose: ReactNode;
}) {
  const data = { orgId, from, to };
  const { said, error, again } = useRead(() => emergencyQuality({ data }), seen);
  const [next, setNext] = useState<ToReview | null>(null);
  const [failed, setFailed] = useState("");
  const [busy, setBusy] = useState(false);
  const review = async () => {
    setBusy(true);
    const answer = await nextTriageReview({ data }).catch(() => null);
    setBusy(false);
    setFailed(answer?.ok ? "" : t(answer?.error ?? "No se pudo completar."));
    setNext(answer?.ok ? answer.next : null);
    await again();
  };
  if (next)
    return (
      <Review
        key={next.triage.id}
        of={next}
        onTell={onTell}
        onBack={() => setNext(null)}
        onSaved={() => {
          onChanged();
          void review();
        }}
      />
    );
  const figures = said?.figures;
  const audit = said?.audit;
  const rows: { id: string; name: ReactNode; of: Waited }[] = figures
    ? [
        { id: "triage", name: t("Hasta el triaje"), of: figures.triage },
        ...LEVELS.map((level) => ({
          id: String(level),
          name: <LevelTag level={level} />,
          of: figures.levels[level],
        })),
      ]
    : [];
  return (
    <FormPage
      name="clinic-emergency-quality"
      title={t("Calidad de emergencia")}
      about={t("Cuenta a quienes llegaron en el periodo, con los tiempos que el centro tiene hoy.")}
      aside={choose}
      error={failed || t(error)}
    >
      {!figures || !audit ? (
        <p className="text-sm text-muted">{error ? "" : t("Cargando…")}</p>
      ) : (
        <>
          {figures.arrivals ? (
            <>
              <Part title={t("Llegadas")}>
                <Facts
                  of={[
                    [t("Llegaron"), String(figures.arrivals)],
                    [t("Se fueron sin ser atendidos"), part(figures.unseen, figures.arrivals)],
                    [t("Con más de un triaje"), part(figures.again, figures.arrivals)],
                    [t("Pasaron por observación"), part(figures.observed, figures.arrivals)],
                    [t("Estancia, mediana"), time(figures.stay.median)],
                    [t("Estancia más larga"), time(figures.stay.longest)],
                  ]}
                />
              </Part>
              <Part title={t("Espera desde la llegada")}>
                <ul data-ui="clinic-emergency-waits" className="divide-y divide-line text-sm">
                  {rows.map(({ id, name, of }) => (
                    <li key={id} className="grid gap-2 py-3 @3xl:grid-cols-[12rem_1fr]">
                      <span className="font-medium">{name}</span>
                      <Facts
                        of={[
                          [t("Personas"), String(of.count)],
                          [
                            t("Mediana y más larga"),
                            of.median === null ? "—" : `${time(of.median)} · ${time(of.longest)}`,
                          ],
                          [t("A tiempo"), inTimeText(of)],
                        ]}
                      />
                    </li>
                  ))}
                </ul>
              </Part>
            </>
          ) : (
            <Part title={t("Llegadas")}>
              <div role="status" data-ui="clinic-emergency-none" className="space-y-1 text-sm">
                <p className="font-medium">{t("{0}: sin llegadas a emergencia.", { 0: period })}</p>
                <p className="text-muted">
                  {t("Del {0} al {1}.", { 0: dayName(from), 1: dayName(to - 1) })}{" "}
                  {to > Date.now()
                    ? t(
                        "El trimestre sigue en curso: con la primera llegada verás aquí cuántas personas vinieron y cuánto esperaron según su nivel.",
                      )
                    : t("Sin llegadas no hay tiempos de espera ni de estancia que calcular.")}{" "}
                  {t("Arriba puedes elegir otro trimestre.")}
                </p>
              </div>
            </Part>
          )}
          <Part title={t("Revisión de triajes")}>
            <p className="text-sm text-muted">
              {t(
                "Se revisan 2 de cada 100 triajes de cada persona, y al menos 10. Los mira alguien de Enfermería o Medicina que no los hizo, sin ver de quién son.",
              )}
            </p>
            {audit.asked ? (
              <Facts
                of={[
                  [t("Revisados"), part(audit.done, audit.asked)],
                  [t("Mismo nivel"), part(audit.same, audit.done)],
                  [t("Era más urgente"), part(audit.more, audit.done)],
                  [t("Era menos urgente"), part(audit.less, audit.done)],
                  [t("Incompletos"), part(audit.incomplete, audit.done)],
                ]}
              />
            ) : (
              <p className="text-sm">{t("En este periodo no hay triajes que revisar.")}</p>
            )}
            {audit.asked && said.reviews ? (
              said.mine ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void review()}
                  className={PLAIN}
                >
                  {t("Revisar el siguiente")} ({said.mine})
                </button>
              ) : (
                <p className="text-sm">{t("No tienes triajes por revisar.")}</p>
              )
            ) : null}
          </Part>
        </>
      )}
    </FormPage>
  );
}

const AGES = { d: "{0} días", m: "{0} meses", y: "{0} años" } as const;
function Review({
  of: { triage, number, arrivedAt, born, bornAbout },
  onTell,
  onBack,
  onSaved,
}: {
  onTell: InTab["onTell"];
  of: ToReview;
  onBack: () => void;
  onSaved: () => void;
}) {
  const [level, setLevel] = useState<Level | 0>(0);
  const [complete, setComplete] = useState(true);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const { busy, error, send } = useSending(onSaved);
  const dirty = Boolean(level || note || !complete);
  useUnsaved(dirty, onTell);
  const asksNote = (level !== 0 && level !== triage.level) || !complete;
  const wrong = { level: !level, note: asksNote && !note.trim() };
  const age = born ? ageOn(born, dayAt(arrivedAt)) : null;
  const submit = (event: FormEvent) => {
    if (wrong.level || wrong.note) return setTried(true);
    void send(event, () =>
      saveTriageReview({ data: { triageId: triage.id, level: level as Level, complete, note } }),
    );
  };
  return (
    <FormPage
      name="clinic-triage-review"
      title={t("Revisar triaje")}
      about={[
        t("Turno {0}", { 0: number }),
        t("Triaje a los {0} de llegar", { 0: lasting(triage.at - arrivedAt) }),
        age
          ? `${t(AGES[age.unit], { 0: age.count })}${bornAbout ? ` (${t("aproximada")})` : ""}`
          : t("Edad desconocida"),
      ].join(" · ")}
      dirty={dirty}
      onBack={onBack}
      error={error}
      onSubmit={submit}
      foot={
        <button type="submit" disabled={busy} className={PRIMARY}>
          {t("Guardar revisión")}
        </button>
      }
    >
      <Part title={t("Triaje")}>
        <TriageFacts of={triage} />
        {Object.keys(triage.data.take.values).length ? (
          <VitalsTable
            records={[{ id: "", centre: "", actor: "", data: { takes: [triage.data.take] } }]}
            born={born}
            onOpen={() => {}}
          />
        ) : null}
      </Part>
      <Part title={t("Revisión")}>
        <Pick
          label={t("Qué nivel le darías")}
          required
          choices={LEVELS.map((one) => ({ id: String(one), name: levelText(one) }))}
          value={level ? String(level) : ""}
          onChange={(value) => setLevel(Number(value) as Level)}
          error={tried && wrong.level ? t("Elige un nivel.") : ""}
        />
        <label className={CHECK}>
          <input
            type="checkbox"
            checked={complete}
            onChange={(event) => setComplete(event.target.checked)}
          />
          {t("Está completo: no falta nada de lo que había que ver")}
        </label>
        <TextArea
          label={t("Qué encontraste")}
          most={1_000}
          required={asksNote}
          value={note}
          onChange={setNote}
          error={tried && wrong.note ? t("Escribe qué encontraste.") : ""}
        />
      </Part>
    </FormPage>
  );
}
