import { t } from "@/app/i18n";
import { DayInput, ROW, TextArea, TextInput } from "@/components/modules/fields";
import { Part } from "@/components/modules/parts";
import { Pick } from "@/components/modules/Pick";
import {
  AREA_NAMES,
  AREAS,
  CAUSE_NAMES,
  CAUSES,
  COMING_NAMES,
  COMINGS,
  EVENT_KIND_NAMES,
  EVENT_KINDS,
  INJURIES,
  INJURY_NAMES,
  injuryNumber,
  PREGNANCY_ANSWERS,
  PREGNANCY_NUMBERS,
  PREGNANCY_TEXTS,
  SIDE_NAMES,
  SIDES,
  type Cause,
  type Coming,
  type Injury,
} from "@/domain/clinic-urgent";
import { BodyMap } from "./BodyMap";
import { Lines, OneOf } from "./CareParts";
import {
  injuryRight,
  newInjury,
  numberRight,
  writtenInjuries,
  type Answer,
  type UrgentDraft,
} from "./urgent-draft";
import { TimeInput } from "./Vitals";
import { today } from "./text";

/** What is written of an emergency and of no other attention (docs/EMERGENCY.md). */

export type UrgentWriting = {
  draft: UrgentDraft;
  set: (change: Partial<UrgentDraft>) => void;
  /** Whether what is wrong is marked by now. */
  tried: boolean;
};
const NEEDED = "Este dato es obligatorio.";
const ANSWERS = [
  ["yes", "Sí"],
  ["no", "No"],
] as const;

/** Yes, no, or nothing that was said. */
const YesNo = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: Answer;
  onChange: (value: Answer) => void;
}) => (
  <Pick
    label={label}
    choices={ANSWERS.map(([id, name]) => ({ id, name: t(name) }))}
    value={value}
    onChange={(next) => onChange(next as Answer)}
  />
);
export const Check = ({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) => (
  <label className="flex min-h-11 items-center gap-3 text-sm">
    <input
      type="checkbox"
      checked={value}
      onChange={(event) => onChange(event.target.checked)}
      className="size-4 shrink-0"
    />
    {label}
  </label>
);
const dayError = (day: string | null) =>
  day === null
    ? t("Escribe la fecha como día/mes/año.")
    : day > today()
      ? t("Ese día todavía no llega.")
      : "";

export const ComingPart = ({ draft, set }: UrgentWriting) => (
  <Part title={t("Llegada a emergencia")}>
    <div className={ROW}>
      <Pick
        label={t("Condición de llegada")}
        choices={COMINGS.map((id) => ({ id, name: t(COMING_NAMES[id]) }))}
        value={draft.coming}
        onChange={(coming) => set({ coming: coming as Coming | "" })}
      />
      <Pick
        label={t("Causa")}
        choices={CAUSES.map((id) => ({ id, name: t(CAUSE_NAMES[id]) }))}
        value={draft.cause}
        onChange={(cause) => set({ cause: cause as Cause | "" })}
      />
    </div>
  </Part>
);

const KIND_GROUPS = [
  ["Accidente", EVENT_KINDS.slice(0, 8)],
  ["Violencia", EVENT_KINDS.slice(8, 15)],
  ["Intoxicación", EVENT_KINDS.slice(15)],
] as const;
export function EventPart({ draft: { event }, set: setAll }: UrgentWriting) {
  const set = (change: Partial<typeof event>) => setAll({ event: { ...event, ...change } });
  return (
    <>
      {KIND_GROUPS.map(([name, kinds]) => (
        <Part key={name} title={t(name)}>
          <div className="grid grid-cols-1 gap-x-4 @md:grid-cols-2 @3xl:grid-cols-3">
            {kinds.map((one) => (
              <Check
                key={one}
                label={t(EVENT_KIND_NAMES[one])}
                value={event.kinds.includes(one)}
                onChange={(on) =>
                  set({
                    kinds: on
                      ? [...event.kinds, one]
                      : event.kinds.filter((other) => other !== one),
                  })
                }
              />
            ))}
          </div>
        </Part>
      ))}
      <Part title={t("Cómo ocurrió")}>
        <div className={ROW}>
          <DayInput
            label={t("Fecha del evento")}
            value={event.day}
            onChange={(day) => set({ day })}
            error={dayError(event.day)}
          />
          <TimeInput
            label={t("Hora del evento")}
            value={event.time}
            onChange={(time) => set({ time })}
          />
          <TextInput
            label={t("Lugar del evento")}
            most={200}
            value={event.place}
            onChange={(place) => set({ place })}
          />
          <TextInput
            label={t("Dirección del evento")}
            most={300}
            value={event.address}
            onChange={(address) => set({ address })}
          />
          <YesNo
            label={t("Custodia policial")}
            value={event.custody}
            onChange={(custody) => set({ custody })}
          />
          <YesNo
            label={t("Notificación a la autoridad")}
            value={event.notified}
            onChange={(notified) => set({ notified })}
          />
          <TextInput
            label={t("Valor de alcocheck")}
            most={60}
            value={event.alcohol}
            onChange={(alcohol) => set({ alcohol })}
          />
        </div>
        <Check
          label={t("Aliento sugestivo de alcohol")}
          value={event.breath}
          onChange={(breath) => set({ breath })}
        />
        <TextArea
          label={t("Observaciones")}
          most={2_000}
          value={event.note}
          onChange={(note) => set({ note })}
        />
      </Part>
    </>
  );
}

export function InjuriesPart({ draft, set, tried }: UrgentWriting) {
  const there = writtenInjuries(draft.injuries);
  const placed = there.filter((one): one is Injury => injuryRight(one));
  return (
    <>
      <Part title={t("Examen de trauma o crítico")}>
        <TextArea
          label={t("Descripción")}
          most={3_000}
          rows={5}
          value={draft.trauma}
          onChange={(trauma) => set({ trauma })}
        />
      </Part>
      <Lines
        name={(one, at) =>
          one.kind
            ? `${injuryNumber(one.kind)}. ${t(INJURY_NAMES[one.kind])}`
            : t("Lesión {0}", { 0: at + 1 })
        }
        add={t("Añadir lesión")}
        remove={t("Quitar lesión")}
        lines={draft.injuries}
        blank={newInjury}
        onChange={(injuries) => set({ injuries })}
      >
        {(one, change) => {
          const marked = tried && there.includes(one);
          return (
            <>
              <OneOf
                label={t("Tipo de lesión")}
                required
                ids={INJURIES}
                names={INJURY_NAMES}
                value={one.kind}
                onChange={(kind) => change({ kind })}
                error={marked && !one.kind ? t(NEEDED) : ""}
              />
              <OneOf
                label={t("Parte del cuerpo")}
                required
                ids={AREAS}
                names={AREA_NAMES}
                value={one.area}
                onChange={(area) => change({ area })}
                error={marked && !one.area ? t(NEEDED) : ""}
              />
              <OneOf
                label={t("Lado")}
                required
                ids={SIDES}
                names={SIDE_NAMES}
                value={one.side}
                onChange={(side) => change({ side })}
              />
              <TextInput
                label={t("Observación")}
                most={300}
                value={one.note}
                onChange={(note) => change({ note })}
              />
            </>
          );
        }}
      </Lines>
      {placed.length ? (
        <Part title={t("Localización de las lesiones")}>
          <div data-ui="clinic-body" className="flex flex-wrap justify-center gap-6 text-muted">
            {SIDES.map((side) => (
              <figure key={side} className="w-36 text-center text-xs">
                <BodyMap side={side} injuries={placed} name={t(SIDE_NAMES[side])} />
                <figcaption>{t(SIDE_NAMES[side])}</figcaption>
              </figure>
            ))}
          </div>
        </Part>
      ) : null}
    </>
  );
}

const APPLIES = [
  ["yes", "Sí"],
  ["no", "No aplica"],
] as const;
export function PregnancyPart({ draft, set }: UrgentWriting) {
  const { pregnant, numbers, answers, texts, last } = draft;
  return (
    <Part title={t("Embarazo y parto")}>
      <div className={ROW}>
        <Pick
          label={t("Embarazo o parto")}
          choices={APPLIES.map(([id, name]) => ({ id, name: t(name) }))}
          value={pregnant}
          onChange={(next) => set({ pregnant: next as Answer })}
        />
        {pregnant === "yes" ? (
          <>
            <DayInput
              label={t("Fecha de última menstruación")}
              value={last}
              onChange={(next) => set({ last: next })}
              error={dayError(last)}
            />
            {PREGNANCY_NUMBERS.map(([id, name, least, most]) => (
              <TextInput
                key={id}
                label={t(name)}
                inputMode="numeric"
                most={5}
                value={numbers[id] ?? ""}
                onChange={(next) => set({ numbers: { ...numbers, [id]: next } })}
                error={
                  numberRight(id, numbers[id]) ? "" : t("Entre {0} y {1}.", { 0: least, 1: most })
                }
              />
            ))}
            {PREGNANCY_ANSWERS.map(([id, name]) => (
              <YesNo
                key={id}
                label={t(name)}
                value={answers[id] ?? ""}
                onChange={(next) => set({ answers: { ...answers, [id]: next } })}
              />
            ))}
            {PREGNANCY_TEXTS.map(([id, name, most]) => (
              <TextInput
                key={id}
                label={t(name)}
                most={most}
                value={texts[id] ?? ""}
                onChange={(next) => set({ texts: { ...texts, [id]: next } })}
              />
            ))}
          </>
        ) : null}
      </div>
      {pregnant === "yes" ? (
        <TextArea
          label={t("Observaciones del embarazo")}
          most={2_000}
          value={draft.pregnancyNote}
          onChange={(pregnancyNote) => set({ pregnancyNote })}
        />
      ) : null}
    </Part>
  );
}
