import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { t } from "@/app/i18n";
import { ROW, TextArea, TextInput } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { Part, Problem } from "@/components/modules/parts";
import { Pick } from "@/components/modules/Pick";
import { toFirstWrong, useSending } from "@/components/modules/sending";
import { useUnsaved } from "@/components/modules/tabs";
import { PRIMARY } from "@/components/modules/text";
import type { Patient } from "@/domain/clinic";
import { addDays } from "@/domain/clinic-agenda";
import {
  AIRWAY_NAMES,
  AIRWAYS,
  ARRIVAL_NAMES,
  ARRIVALS,
  asksState,
  AWAY,
  BREATHING_NAMES,
  BREATHINGS,
  CIRCULATION_NAMES,
  CIRCULATIONS,
  GLASGOW,
  GLASGOW_ANSWERS,
  GLASGOW_NAMES,
  glasgowOf,
  LEAVING_NAMES,
  leavingFaults,
  LEAVINGS,
  LEVELS,
  needsWhy,
  PUPIL_NAMES,
  PUPILS,
  STATE_NAMES,
  STATES,
  TO_SERVICE,
  TRIAGE_VITALS,
  triageFaults,
  UNSEEN,
  type Airway,
  type Arrival,
  type ArrivalWay,
  type Breathing,
  type Circulation,
  type Glasgow,
  type LeavingState,
  type LeavingTo,
  type Level,
  type Pupil,
  type Scale,
} from "@/domain/clinic-emergency";
import {
  AIR_NAMES,
  AIRS,
  AWARENESS,
  AWARENESS_NAMES,
  readNumber,
  TEMPERATURE_WAYS,
  WAY_NAMES,
  type Air,
  type Awareness,
  type Take,
  type TemperatureWay,
  type VitalId,
} from "@/domain/clinic-nursing";
import type { TriageList } from "@/domain/clinic-triage-list";
import { uuid } from "@/lib/uuid";
import {
  arriveAtEmergency,
  changeEmergencyArrival,
  identifyEmergency,
  leaveClinicEmergency,
  saveEmergencyTriage,
  triageConditions,
} from "@/server/clinic-emergency.functions";
import type { Emergency, May } from "@/server/clinic/emergency";
import type { InTab } from "./ClinicScreen";
import { calledOf, lasting, levelText, ticketOf } from "./emergency-text";
import { LevelTag } from "./EmergencyParts";
import { Chosen, Finder } from "./Finder";
import { momentOf, timeOf } from "./nursing-draft";
import { dayAt } from "./when";
import { useNewPatient } from "./use-new-patient";
import { TimeInput } from "./Vitals";

const CHECK_IT = "Revisa lo que está marcado.";
const NEEDED = "Este dato es obligatorio.";
const choicesOf = <Id extends string>(ids: readonly Id[], names: Record<Id, string>) =>
  ids.map((id) => ({ id, name: t(names[id]) }));
const differs = (one: unknown, other: unknown) => JSON.stringify(one) !== JSON.stringify(other);

type Written = Omit<Arrival, "reason">;
const NOBODY: Written = {
  label: "",
  way: "walking",
  broughtBy: "",
  phone: "",
  source: "",
  sentBy: "",
};
function ArrivalFields({
  value,
  named,
  onChange,
}: {
  value: Written;
  /** It is known who they are. */
  named: boolean;
  onChange: (change: Partial<Written>) => void;
}) {
  return (
    <div className={ROW}>
      <TextInput
        label={t("Cómo reconocerle")}
        most={200}
        value={value.label}
        onChange={(label) => onChange({ label })}
        hint={named ? "" : t("Por ejemplo, la ropa o la edad que aparenta.")}
      />
      <Pick
        label={t("Cómo llegó")}
        required
        choices={choicesOf(ARRIVALS, ARRIVAL_NAMES)}
        value={value.way}
        onChange={(way) => way && onChange({ way: way as ArrivalWay })}
      />
      <TextInput
        label={t("Quién le trae")}
        most={200}
        value={value.broughtBy}
        onChange={(broughtBy) => onChange({ broughtBy })}
      />
      <TextInput
        label={t("Teléfono de quien le trae")}
        most={60}
        inputMode="tel"
        value={value.phone}
        onChange={(phone) => onChange({ phone })}
      />
      <TextInput
        label={t("Fuente de información")}
        most={200}
        value={value.source ?? ""}
        onChange={(source) => onChange({ source })}
        hint={t("Quién cuenta lo que pasó: el paciente, un familiar, un documento.")}
      />
      <TextInput
        label={t("Referido de")}
        most={200}
        value={value.sentBy ?? ""}
        onChange={(sentBy) => onChange({ sentBy })}
      />
    </div>
  );
}

/** Somebody has just come. Who they are may wait. */
export function ArriveForm({
  orgId,
  seen,
  onRegister,
  onTell,
  onBack,
  onSaved,
}: Pick<InTab, "orgId" | "seen" | "onRegister" | "onTell"> & {
  onBack: () => void;
  onSaved: (id: string) => void;
}) {
  const [id] = useState(() => uuid());
  const [first] = useState(() => ({
    ...NOBODY,
    reason: "",
    time: timeOf(Date.now()),
    patient: null as Patient | null,
  }));
  const [draft, setDraft] = useState(first);
  const [query, setQuery] = useState("");
  const [tried, setTried] = useState(false);
  const set = (change: Partial<typeof draft>) => setDraft((had) => ({ ...had, ...change }));
  const fresh = useNewPatient(onRegister, (patient) => set({ patient }));
  const { busy, error, send } = useSending(() => onSaved(id));
  const dirty = differs(draft, first);
  useUnsaved(dirty, onTell);
  const { patient, time, reason, ...arrival } = draft;
  /** The last time the clock said so: late at night it may be that of yesterday. */
  const arrivedAt = () => {
    if (time === first.time) return undefined;
    const now = Date.now();
    const today = momentOf(dayAt(now), time);
    if (today === null || today <= now + 60_000) return today;
    return momentOf(addDays(dayAt(now), -1), time);
  };
  const submit = (event: FormEvent) => {
    const at = arrivedAt();
    setTried(true);
    if (at === null) return toFirstWrong(event.currentTarget as HTMLElement);
    void send(event, () =>
      arriveAtEmergency({
        data: {
          id,
          orgId,
          ...(patient ? { patientId: patient.id } : {}),
          ...(at === undefined ? {} : { arrivedAt: at }),
          arrival: { ...arrival, reason },
        },
      }),
    );
  };
  return (
    <FormPage
      name="clinic-emergency-arrive"
      title={t("Registrar llegada a emergencia")}
      about={t("Nada es obligatorio: los datos pueden completarse después del triaje.")}
      dirty={dirty}
      onBack={onBack}
      error={error || (fresh.error ? t(fresh.error) : "")}
      onSubmit={submit}
      foot={
        <button type="submit" disabled={busy} className={PRIMARY}>
          {t("Registrar llegada")}
        </button>
      }
    >
      <Part title={t("Llegada")}>
        <ArrivalFields value={arrival} named={Boolean(patient)} onChange={set} />
        <div className={ROW}>
          <TextArea
            label={t("Motivo")}
            most={1_000}
            rows={2}
            value={reason}
            onChange={(next) => set({ reason: next })}
          />
          <TimeInput
            label={t("Hora de llegada")}
            value={time}
            onChange={(next) => set({ time: next })}
            error={tried && arrivedAt() === null ? t("Escribe la hora.") : ""}
          />
        </div>
      </Part>
      <Part title={t("Quién es")}>
        {patient ? (
          <Chosen patient={patient} onChange={() => set({ patient: null })} />
        ) : (
          <>
            <p className="text-sm text-muted">{t("Si no se sabe, déjalo para después.")}</p>
            <Finder
              orgId={orgId}
              seen={seen}
              query={query}
              onQuery={setQuery}
              onChoose={(one) => set({ patient: one })}
              onNew={fresh.begin}
            />
          </>
        )}
      </Part>
    </FormPage>
  );
}

type Of = { emergency: Emergency; onBack: () => void; onSaved: () => void };

/** What was said at the door, corrected. */
export function ArrivalForm({ emergency, onTell, onBack, onSaved }: Of & Pick<InTab, "onTell">) {
  const { id, version, patient } = emergency;
  const [first] = useState((): Written => {
    const { label, way, broughtBy, phone, source = "", sentBy = "" } = emergency.arrival;
    return { label, way, broughtBy, phone, source, sentBy };
  });
  const [draft, setDraft] = useState(first);
  const { busy, error, send } = useSending(onSaved);
  const dirty = differs(draft, first);
  useUnsaved(dirty, onTell);
  return (
    <FormPage
      name="clinic-emergency-arrival"
      title={t("Corregir la llegada")}
      about={`${ticketOf(emergency)} · ${calledOf(emergency)}`}
      dirty={dirty}
      onBack={onBack}
      error={error}
      onSubmit={(event) =>
        void send(event, () => changeEmergencyArrival({ data: { id, version, arrival: draft } }))
      }
      foot={
        <button type="submit" disabled={busy} className={PRIMARY}>
          {t("Guardar")}
        </button>
      }
    >
      <Part title={t("Llegada")}>
        <ArrivalFields
          value={draft}
          named={Boolean(patient)}
          onChange={(change) => setDraft((had) => ({ ...had, ...change }))}
        />
      </Part>
    </FormPage>
  );
}

/** Says who they are: somebody who has a record, or is given one. */
export function IdentifyForm({
  emergency,
  orgId,
  seen,
  onRegister,
  onBack,
  onSaved,
}: Of & Pick<InTab, "orgId" | "seen" | "onRegister">) {
  const { id, version } = emergency;
  const [query, setQuery] = useState("");
  const [patient, setPatient] = useState<Patient | null>(null);
  const fresh = useNewPatient(onRegister, setPatient);
  const { busy, error, send } = useSending(onSaved);
  return (
    <FormPage
      name="clinic-emergency-identify"
      title={t("Decir quién es")}
      about={`${ticketOf(emergency)} · ${calledOf(emergency)}`}
      dirty={Boolean(patient)}
      onBack={onBack}
      error={error || (fresh.error ? t(fresh.error) : "")}
      onSubmit={(event) => {
        if (patient)
          void send(event, () =>
            identifyEmergency({ data: { id, version, patientId: patient.id } }),
          );
      }}
      foot={
        <button type="submit" disabled={busy || !patient} className={PRIMARY}>
          {t("Es esta persona")}
        </button>
      }
    >
      <Part title={t("Paciente")}>
        {patient ? (
          <Chosen patient={patient} onChange={() => setPatient(null)} />
        ) : (
          <Finder
            orgId={orgId}
            seen={seen}
            query={query}
            onQuery={setQuery}
            onChoose={setPatient}
            onNew={fresh.begin}
          />
        )}
      </Part>
    </FormPage>
  );
}

/** The five of them, each with its colour, its name and its time. It is chosen by a person. */
function Levels({
  value,
  scale,
  error,
  onChange,
}: {
  value: Level | null;
  scale: Scale;
  error: string;
  onChange: (level: Level) => void;
}) {
  const name = useId();
  return (
    <fieldset data-ui="clinic-levels" className="min-w-0">
      <legend className="text-sm text-muted">
        {t("Nivel")}
        <span aria-hidden="true" className="ml-0.5 text-danger">
          *
        </span>
      </legend>
      <div className="mt-1 grid gap-2 @3xl:grid-cols-5">
        {LEVELS.map((level) => (
          <label
            key={level}
            className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-line bg-inset px-3 py-2 text-sm has-checked:border-accent has-checked:bg-elevated"
          >
            <input
              type="radio"
              name={name}
              checked={value === level}
              aria-invalid={error ? true : undefined}
              onChange={() => onChange(level)}
            />
            <span className="min-w-0">
              <LevelTag level={level} />
              <span className="mt-1 block text-xs text-muted">
                {scale.minutes[level - 1]
                  ? t("Hasta {0}", { 0: lasting(scale.minutes[level - 1]! * 60_000) })
                  : t("De inmediato")}
              </span>
            </span>
          </label>
        ))}
      </div>
      <div className="mt-1">
        <Problem>{error}</Problem>
      </div>
    </fieldset>
  );
}

type TriageDraft = {
  level: Level | null;
  reason: string;
  /** Which one of the list, by its place there. */
  condition: string;
  area: string;
  why: string;
  airway: Airway | "";
  breathing: Breathing | "";
  circulation: Circulation | "";
  values: Partial<Record<VitalId, string>>;
  way: TemperatureWay | "";
  awareness: Awareness | "";
  air: Air | "";
  missing: string;
  note: string;
  glasgow: Record<keyof Glasgow, string>;
  right: Pupil | "";
  left: Pupil | "";
  refill: string;
};
const PARTS_OF = ["eyes", "verbal", "motor"] as const;

/**
 * How urgent they are, said by whoever looks at them. Where the centre has a list, the condition that
 * is chosen brings its level, which may be another if it is said why; nothing that is measured
 * suggests one nor changes it.
 */
export function TriageForm({
  emergency,
  scale,
  onTell,
  onBack,
  onSaved,
}: Of & Pick<InTab, "onTell"> & { scale: Scale }) {
  const { id, orgId, version, triages } = emergency;
  /** Undefined while it comes, and null where there is none. */
  const [list, setList] = useState<TriageList | null>();
  const [unread, setUnread] = useState("");
  useEffect(() => {
    let on = true;
    void triageConditions({ data: { orgId } })
      .catch(() => null)
      .then((answer) => {
        if (!on) return;
        setList(answer?.ok ? answer.list : null);
        setUnread(answer?.ok ? "" : t("No se pudo leer la lista de condiciones."));
      });
    return () => {
      on = false;
    };
  }, [orgId]);
  const [triageId] = useState(() => uuid());
  const [takeId] = useState(() => uuid());
  const [first] = useState((): TriageDraft => ({
    level: null,
    reason: emergency.arrival.reason ?? "",
    condition: "",
    area: emergency.area,
    why: "",
    airway: "",
    breathing: "",
    circulation: "",
    values: {},
    way: "",
    awareness: "",
    air: "",
    missing: "",
    note: "",
    glasgow: { eyes: "", verbal: "", motor: "" },
    right: "",
    left: "",
    refill: "",
  }));
  const [draft, setDraft] = useState(first);
  const [tried, setTried] = useState(false);
  const set = (change: Partial<TriageDraft>) => setDraft((had) => ({ ...had, ...change }));
  const { busy, error, setError, send } = useSending(onSaved);
  const box = useRef<HTMLDivElement>(null);
  const dirty = differs(draft, first);
  useUnsaved(dirty, onTell);

  const values: Take["values"] = {};
  const broken: VitalId[] = [];
  for (const one of TRIAGE_VITALS) {
    const value = readNumber(draft.values[one.id] ?? "");
    if (value === null) broken.push(one.id);
    else if (value !== undefined) values[one.id] = value;
  }
  const take = (): Take => ({
    id: takeId,
    at: Date.now(),
    values,
    ...(draft.way && values.temperature !== undefined ? { way: draft.way } : {}),
    ...(draft.awareness ? { awareness: draft.awareness } : {}),
    ...(draft.air ? { air: draft.air } : {}),
    ...(draft.missing.trim() ? { missing: draft.missing.trim() } : {}),
    ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
  });
  const faults = triageFaults(
    { id: takeId, at: 0, values, ...(draft.missing.trim() ? { missing: draft.missing } : {}) },
    draft.level,
  );
  const said = PARTS_OF.filter((part) => draft.glasgow[part]);
  const glasgow =
    said.length === PARTS_OF.length
      ? {
          eyes: Number(draft.glasgow.eyes),
          verbal: Number(draft.glasgow.verbal),
          motor: Number(draft.glasgow.motor),
        }
      : undefined;
  const refill = readNumber(draft.refill);
  const condition = draft.condition ? list?.conditions[Number(draft.condition)] : undefined;
  const explains = !draft.level || needsWhy(draft.level, condition);
  const wrong = {
    level: !draft.level,
    reason: !draft.reason.trim(),
    why: explains && !draft.why.trim(),
    airway: !draft.airway,
    breathing: !draft.breathing,
    circulation: !draft.circulation,
    values: broken.length > 0 || faults.wrong.length > 0 || faults.over,
    empty: faults.empty,
    glasgow: said.length > 0 && !glasgow,
    refill: refill === null || (refill !== undefined && (refill < 0 || refill > 20)),
  };
  const needed = (bad: boolean) => (tried && bad ? t(NEEDED) : "");
  const submit = (event: FormEvent) => {
    if (Object.values(wrong).some(Boolean)) {
      setTried(true);
      setError(t(CHECK_IT));
      toFirstWrong(box.current);
      return;
    }
    void send(event, () =>
      saveEmergencyTriage({
        data: {
          id,
          version,
          triageId,
          level: draft.level!,
          ...(list && condition
            ? { condition: { list: list.id, index: Number(draft.condition) } }
            : {}),
          // One that is no longer of the centre stays as it was.
          ...(scale.areas.includes(draft.area) || !draft.area ? { area: draft.area } : {}),
          data: {
            reason: draft.reason,
            airway: draft.airway as Airway,
            breathing: draft.breathing as Breathing,
            circulation: draft.circulation as Circulation,
            take: take(),
            ...(glasgow ? { glasgow } : {}),
            ...(draft.right || draft.left
              ? {
                  pupils: {
                    ...(draft.right ? { right: draft.right } : {}),
                    ...(draft.left ? { left: draft.left } : {}),
                  },
                }
              : {}),
            ...(refill === undefined || refill === null ? {} : { refill }),
            why: draft.why,
          },
        },
      }),
    );
  };
  return (
    <FormPage
      name="clinic-triage"
      title={triages ? t("Nuevo triaje") : t("Triaje")}
      about={`${ticketOf(emergency)} · ${calledOf(emergency)}`}
      aside={triages ? <LevelTag level={emergency.level} /> : null}
      dirty={dirty}
      onBack={onBack}
      error={error}
      onSubmit={submit}
      foot={
        <button type="submit" disabled={busy} className={PRIMARY}>
          {t("Guardar triaje")}
        </button>
      }
    >
      <div ref={box} className="space-y-4">
        <Part title={t("Motivo y estado")}>
          <TextArea
            label={t("Motivo")}
            required
            most={1_000}
            rows={2}
            value={draft.reason}
            onChange={(reason) => set({ reason })}
            error={needed(wrong.reason)}
          />
          <div className={ROW}>
            <Pick
              label={t("Vía aérea")}
              required
              choices={choicesOf(AIRWAYS, AIRWAY_NAMES)}
              value={draft.airway}
              onChange={(airway) => set({ airway: airway as Airway })}
              error={needed(wrong.airway)}
            />
            <Pick
              label={t("Respiración")}
              required
              choices={choicesOf(BREATHINGS, BREATHING_NAMES)}
              value={draft.breathing}
              onChange={(breathing) => set({ breathing: breathing as Breathing })}
              error={needed(wrong.breathing)}
            />
            <Pick
              label={t("Circulación")}
              required
              choices={choicesOf(CIRCULATIONS, CIRCULATION_NAMES)}
              value={draft.circulation}
              onChange={(circulation) => set({ circulation: circulation as Circulation })}
              error={needed(wrong.circulation)}
            />
          </div>
        </Part>
        <Part title={t("Nivel de urgencia")}>
          {list ? (
            <>
              <Pick
                label={t("Condición")}
                none={t("Ninguna de la lista")}
                choices={list.conditions.map((one, index) => ({
                  id: String(index),
                  name: [one.group, one.text].filter(Boolean).join(": "),
                  hint: [levelText(one.level), one.note].filter(Boolean).join(" · "),
                }))}
                value={draft.condition}
                onChange={(next) => {
                  const one = next ? list.conditions[Number(next)] : undefined;
                  set({ condition: next, ...(one ? { level: one.level } : {}) });
                }}
                hint={t("Están de la más urgente a la menos: elige la primera que se cumple.")}
              />
              {condition?.note ? <p className="text-sm text-muted">{condition.note}</p> : null}
            </>
          ) : null}
          <Problem>{unread}</Problem>
          <Levels
            value={draft.level}
            scale={scale}
            error={tried && wrong.level ? t("Elige un nivel.") : ""}
            onChange={(level) => set({ level })}
          />
          <TextArea
            label={t("Por qué este nivel")}
            required={explains}
            most={1_000}
            rows={2}
            value={draft.why}
            onChange={(why) => set({ why })}
            error={needed(wrong.why)}
          />
          {scale.areas.length ? (
            <Pick
              label={t("Área a la que va")}
              none={t("Sin decir")}
              choices={scale.areas.map((area) => ({ id: area, name: area }))}
              value={draft.area}
              onChange={(area) => set({ area })}
            />
          ) : null}
        </Part>
        <Part title={t("Signos vitales")}>
          <div className={ROW}>
            {TRIAGE_VITALS.map(({ id: vital, name, unit, least, most }) => (
              <TextInput
                key={vital}
                label={`${t(name)} (${unit})`}
                most={7}
                value={draft.values[vital] ?? ""}
                onChange={(value) => set({ values: { ...draft.values, [vital]: value } })}
                error={
                  broken.includes(vital)
                    ? t("Escribe un número.")
                    : faults.wrong.includes(vital)
                      ? t("Entre {0} y {1}.", { 0: least, 1: most })
                      : ""
                }
              />
            ))}
            {draft.values.temperature ? (
              <Pick
                label={t("Cómo se tomó la temperatura")}
                choices={choicesOf(TEMPERATURE_WAYS, WAY_NAMES)}
                value={draft.way}
                onChange={(way) => set({ way: way as TemperatureWay | "" })}
                none={t("Sin registrar")}
              />
            ) : null}
            <Pick
              label={t("Respira")}
              choices={choicesOf(AIRS, AIR_NAMES)}
              value={draft.air}
              onChange={(air) => set({ air: air as Air | "" })}
              none={t("Sin registrar")}
            />
            <Pick
              label={t("Estado de conciencia")}
              choices={choicesOf(AWARENESS, AWARENESS_NAMES)}
              value={draft.awareness}
              onChange={(awareness) => set({ awareness: awareness as Awareness | "" })}
              none={t("Sin registrar")}
            />
          </div>
          {faults.over ? (
            <Problem>{t("La diastólica tiene que ser menor que la sistólica.")}</Problem>
          ) : null}
          <div className={ROW}>
            {faults.empty || draft.missing ? (
              <TextInput
                label={t("Por qué no se midió")}
                most={300}
                required={faults.empty || Boolean(draft.missing)}
                value={draft.missing}
                onChange={(missing) => set({ missing })}
                error={
                  tried && wrong.empty ? t("Mide algún signo vital o escribe por qué no.") : ""
                }
              />
            ) : null}
            <TextInput
              label={t("Observación")}
              most={500}
              value={draft.note}
              onChange={(note) => set({ note })}
            />
          </div>
        </Part>
        <Part title={t("Valoración neurológica")} folds={!said.length && !draft.refill}>
          <div className={ROW}>
            {PARTS_OF.map((part) => (
              <Pick
                key={part}
                label={t(GLASGOW_NAMES[part])}
                choices={GLASGOW_ANSWERS[part].map((answer, index) => ({
                  id: String(GLASGOW[part] - index),
                  name: `${GLASGOW[part] - index} · ${t(answer)}`,
                }))}
                value={draft.glasgow[part]}
                onChange={(value) => set({ glasgow: { ...draft.glasgow, [part]: value } })}
                none={t("Sin registrar")}
                error={
                  tried && wrong.glasgow && !draft.glasgow[part]
                    ? t("Completa las tres respuestas.")
                    : ""
                }
              />
            ))}
            <div className="text-sm">
              <p className="text-muted">{t("Glasgow")}</p>
              <output className="mt-1 flex h-11 items-center px-3 tabular-nums">
                {glasgow ? glasgowOf(glasgow) : "—"}
              </output>
            </div>
            <Pick
              label={t("Pupila derecha")}
              choices={choicesOf(PUPILS, PUPIL_NAMES)}
              value={draft.right}
              onChange={(right) => set({ right: right as Pupil | "" })}
              none={t("Sin registrar")}
            />
            <Pick
              label={t("Pupila izquierda")}
              choices={choicesOf(PUPILS, PUPIL_NAMES)}
              value={draft.left}
              onChange={(left) => set({ left: left as Pupil | "" })}
              none={t("Sin registrar")}
            />
            <TextInput
              label={t("Llenado capilar (s)")}
              most={4}
              value={draft.refill}
              onChange={(next) => set({ refill: next })}
              error={wrong.refill ? t("Entre {0} y {1}.", { 0: 0, 1: 20 }) : ""}
            />
          </div>
        </Part>
      </div>
    </FormPage>
  );
}

/** They leave: where to, and how they are. */
export function LeaveForm({
  emergency,
  may,
  onTell,
  onBack,
  onSaved,
}: Of & Pick<InTab, "onTell"> & { may: May }) {
  const { id, version, status } = emergency;
  const [first] = useState({
    to: "" as LeavingTo | "",
    state: "" as LeavingState | "",
    place: "",
    service: "",
    note: "",
    days: "",
  });
  const [draft, setDraft] = useState(first);
  const [tried, setTried] = useState(false);
  const set = (change: Partial<typeof draft>) => setDraft((had) => ({ ...had, ...change }));
  const { busy, error, setError, send } = useSending(onSaved);
  const box = useRef<HTMLDivElement>(null);
  const dirty = differs(draft, first);
  useUnsaved(dirty, onTell);
  const care = status === "care";
  const choices = LEAVINGS.filter((to) =>
    UNSEEN.includes(to) ? !care : may.care && (care || to === "died"),
  );
  const { to } = draft;
  const seen = to !== "" && !UNSEEN.includes(to);
  const days = draft.days.trim() ? Number(draft.days) : null;
  const faults = {
    ...leavingFaults({ ...draft, state: draft.state || undefined, days }),
    days: days !== null && !(Number.isInteger(days) && days >= 1 && days <= 365),
  };
  const needed = (bad: boolean) => (tried && bad ? t(NEEDED) : "");
  const submit = (event: FormEvent) => {
    if (!to || Object.values(faults).some(Boolean)) {
      setTried(true);
      setError(t(CHECK_IT));
      toFirstWrong(box.current);
      return;
    }
    void send(event, () =>
      leaveClinicEmergency({
        data: {
          id,
          version,
          leaving: {
            to,
            ...(asksState(to) && draft.state ? { state: draft.state } : {}),
            place: AWAY.includes(to) ? draft.place : "",
            ...(TO_SERVICE.includes(to) && draft.service.trim() ? { service: draft.service } : {}),
            note: draft.note,
            days: seen && to !== "died" ? days : null,
          },
        },
      }),
    );
  };
  return (
    <FormPage
      name="clinic-emergency-leave"
      title={t("Egreso de emergencia")}
      about={`${ticketOf(emergency)} · ${calledOf(emergency)}`}
      dirty={dirty}
      onBack={onBack}
      error={error}
      onSubmit={submit}
      foot={
        <button type="submit" disabled={busy} className={PRIMARY}>
          {t("Registrar egreso")}
        </button>
      }
    >
      <div ref={box}>
        <Part title={t("Egreso")}>
          <div className={ROW}>
            <Pick
              label={t("Destino")}
              required
              choices={choicesOf(choices, LEAVING_NAMES)}
              value={to}
              onChange={(next) => set({ to: next as LeavingTo })}
              error={needed(faults.to)}
              hint={
                care || !may.care
                  ? ""
                  : t("Para los demás destinos, marca primero que lo atiendes.")
              }
            />
            {to && asksState(to) ? (
              <Pick
                label={t("Condición al salir")}
                required
                choices={choicesOf(STATES, STATE_NAMES)}
                value={draft.state}
                onChange={(state) => set({ state: state as LeavingState })}
                error={needed(faults.state)}
              />
            ) : null}
            {to && AWAY.includes(to) ? (
              <TextInput
                label={t("Establecimiento al que va")}
                required
                value={draft.place}
                onChange={(place) => set({ place })}
                error={needed(faults.place)}
              />
            ) : null}
            {to && TO_SERVICE.includes(to) ? (
              <TextInput
                label={t("Servicio que lo recibe")}
                most={200}
                value={draft.service}
                onChange={(service) => set({ service })}
              />
            ) : null}
            {seen && to !== "died" ? (
              <TextInput
                label={t("Días de reposo")}
                inputMode="numeric"
                most={3}
                value={draft.days}
                onChange={(next) => set({ days: next })}
                error={faults.days ? t("Entre {0} y {1}.", { 0: 1, 1: 365 }) : ""}
              />
            ) : null}
          </div>
          <TextArea
            label={to === "died" ? t("Causa") : t("Notas")}
            required={to === "died"}
            most={2_000}
            value={draft.note}
            onChange={(note) => set({ note })}
            error={needed(faults.note)}
          />
        </Part>
      </div>
    </FormPage>
  );
}
