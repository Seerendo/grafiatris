import { Printer } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { t } from "@/app/i18n";
import { useCan } from "@/app/permissions";
import { ROW, TextArea, TextInput } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { PaneBody, PaneStrip, type Pane } from "@/components/modules/Panes";
import { Part } from "@/components/modules/parts";
import { toFirstWrong, useSending } from "@/components/modules/sending";
import { useUnsaved } from "@/components/modules/tabs";
import { moment, PLAIN, PRIMARY } from "@/components/modules/text";
import {
  allergiesOf,
  CARE_MISSING,
  careMissing,
  tooMany,
  type CareNeed,
  type CareRecord,
} from "@/domain/clinic-care";
import type { Appointment, CatalogKind } from "@/domain/clinic-agenda";
import { monthsOn } from "@/domain/clinic-nursing";
import { PERMISSION } from "@/domain/permissions";
import { uuid } from "@/lib/uuid";
import { careForm002, careForm008, saveCareRecord } from "@/server/clinic-care.functions";
import type { ClinicalRecord } from "@/server/clinic/care";
import { AdvicePart, useTimes, WherePart } from "./attention-parts";
import {
  careDraftOf,
  careInput,
  daysOf,
  knownWrong,
  lineRight,
  written,
  type CareDraft,
} from "./care-draft";
import {
  AllergyStrip,
  BackgroundPart,
  DiagnosesPart,
  ExamPart,
  OrdersPart,
  PrescriptionPart,
  ReasonPart,
  ResultsPart,
  type Writing,
} from "./CareParts";
import { printPaper, type PaperKind } from "./CarePaper";
import { CareTable, measuredIn } from "./CareTable";
import { Foreigns } from "./Foreigns";
import type { InTab } from "./ClinicScreen";
import { blankTake, takeOf } from "./nursing-draft";
import { Facts } from "./parts";
import { aboutOf, nameOf, numberText } from "./text";
import { printForm002 } from "./print-form-002";
import { printForm008 } from "./print-form-008";
import { urgentWrong, type UrgentDraft } from "./urgent-draft";
import {
  Check,
  ComingPart,
  EventPart,
  InjuriesPart,
  PregnancyPart,
  type UrgentWriting,
} from "./UrgentParts";
import { useCatalog } from "./use-catalog";
import { Takes, VitalsTable } from "./Vitals";

const KINDS: readonly CatalogKind[] = ["care", "relation", "advice", "place"];
const CHECK_IT = "Revisa lo que está marcado.";
const MOST_ADVICE = 20;
/** What an official form may go without, in the words of where it is written. */
const WITHOUT = {
  centre: "el Unicódigo del centro",
  patient: "la cédula del paciente",
  professional: "los nombres y la cédula del profesional",
  coming: "la condición de llegada",
  leaving: "el egreso",
  insurance: "el seguro principal",
} as const;
const PANES = [
  ["reason", "Motivo de consulta"],
  ["event", "Accidente o violencia"],
  ["background", "Antecedentes"],
  ["takes", "Signos vitales"],
  ["exam", "Examen físico"],
  ["injuries", "Trauma y lesiones"],
  ["pregnancy", "Embarazo y parto"],
  ["results", "Resultados"],
  ["diagnoses", "Diagnóstico"],
  ["prescription", "Receta"],
  ["orders", "Pedidos"],
  ["plan", "Indicaciones"],
  ["evolution", "Evolución"],
  ["where", "Lugar de atención"],
] as const;
type PaneId = (typeof PANES)[number][0];
/** Only of who came to emergency. */
const URGENT: readonly PaneId[] = ["event", "injuries", "pregnancy"];
const PANE_OF: Record<CareNeed, PaneId> = {
  reason: "reason",
  allergies: "background",
  diagnoses: "diagnoses",
  where: "where",
};

/** The time they came to emergency it is of, and what for. */
export type FromEmergency = { id: string; reason: string };
/**
 * What a physician writes of a patient, a part in each tab: of an appointment, of somebody who
 * came without one, a draft that goes on, or one that ended and is corrected by who did it. It may
 * be left half done; it is of the record once it ends.
 */
export function CareForm({
  orgId,
  seen,
  read,
  record: first,
  appointment,
  emergency,
  onBack,
  onSaved,
  onDraft,
  onOpen,
  onTell,
}: {
  orgId: string;
  seen: number;
  read: ClinicalRecord;
  record?: CareRecord;
  appointment?: Appointment;
  emergency?: FromEmergency;
  onBack?: () => void;
  onSaved: () => void;
  /** A draft was kept, and it goes on. */
  onDraft: () => void;
  onOpen: InTab["onOpen"];
  onTell: InTab["onTell"];
}) {
  const { patient, records, nursing, emergencies } = read;
  const box = useRef<HTMLFieldSetElement>(null);
  const nurses = useCan(PERMISSION.clinicNurse);
  const [id] = useState(() => first?.id ?? uuid());
  const [version, setVersion] = useState(first?.version);
  const [background, setBackground] = useState(read.background);
  const [had, setHad] = useState(() => careDraftOf(first, Date.now(), appointment ?? emergency));
  const [draft, setDraft] = useState(had);
  const [tried, setTried] = useState<"" | "draft" | "done">("");
  const [kept, setKept] = useState(false);
  const { busy, error, setError, send } = useSending();
  const [without, setWithout] = useState("");
  const [printing, setPrinting] = useState(false);
  const catalog = useCatalog(orgId, seen, KINDS);
  const urgent = Boolean(first?.emergencyId ?? emergency?.id);
  const shown = PANES.filter(([one]) => urgent || !URGENT.includes(one));
  const ended = first?.status === "done";
  const locked = ended && !first.mine;
  const dirty = JSON.stringify(draft) !== JSON.stringify(had);
  useUnsaved(dirty, onTell);
  const set = (change: Partial<CareDraft>) => {
    setKept(false);
    setDraft((now) => ({ ...now, ...change }));
  };

  const months = monthsOn(patient.born, draft.day);
  const times = useTimes(draft, had);
  const takes = draft.takes
    .filter((one) => !blankTake(one))
    .map((one) => takeOf(one, draft.day, months));
  const added = written.add(draft.add);
  const asked =
    Boolean(draft.allergies || background.allergies) ||
    added.some((one) => one.kind === "allergy") ||
    allergiesOf(background).some((one) => draft.end[one.id] === undefined);
  const lacks = careMissing(
    { ...draft, where: { outside: draft.outside, place: draft.placeId } },
    asked,
  );
  /** What was written and is not right, which cannot be kept even in a draft. */
  const broken: Record<PaneId, boolean> = {
    reason: false,
    ...urgentWrong(draft.urgent),
    background: knownWrong(draft),
    takes: takes.some((one) => !one.right),
    exam:
      Object.values(draft.organs).some((note) => !note.trim()) ||
      Object.values(draft.exam).some((one) => one.finding === "abnormal" && !one.note.trim()),
    results: written.results(draft.results).some((one) => !lineRight.results(one)),
    diagnoses:
      Boolean(tooMany(draft.diagnoses)) || draft.diagnoses.some((one) => !lineRight.diagnosis(one)),
    prescription: written
      .prescription(draft.prescription)
      .some((one) => !lineRight.prescription(one)),
    orders:
      written.orders(draft.orders).some((one) => !lineRight.orders(one)) ||
      written.referrals(draft.referrals).some((one) => !lineRight.referrals(one)),
    plan: daysOf(draft.back) === null,
    evolution: false,
    where: times.bad,
  };
  const wrongIn = (pane: PaneId, done: boolean) =>
    broken[pane] || (done && lacks.some((need) => PANE_OF[need] === pane));
  const marked = tried !== "" && shown.some(([pane]) => wrongIn(pane, tried === "done"));
  const [pane, setPane] = useState<string>("reason");
  const missing = (need: CareNeed) =>
    tried === "done" && lacks.includes(need) ? t(CARE_MISSING[need]) : "";

  const save = async (done: boolean) => {
    const sent = draft;
    const answer = await saveCareRecord({
      data: {
        id,
        ...(version ? { version } : {}),
        orgId: first?.orgId ?? orgId,
        patientId: patient.id,
        ...((first?.appointmentId ?? appointment?.id)
          ? { appointmentId: first?.appointmentId ?? appointment!.id }
          : {}),
        ...((first?.emergencyId ?? emergency?.id)
          ? { emergencyId: first?.emergencyId ?? emergency!.id }
          : {}),
        done,
        start: times.start!,
        ...(times.end === null ? {} : { end: times.end }),
        ...careInput(
          sent,
          takes.map((one) => one.take),
          urgent,
        ),
      },
    });
    if (!answer.ok) return answer;
    if (done) {
      onSaved();
      return answer;
    }
    setVersion(answer.version);
    setBackground(answer.background);
    // What was said of the patient is of them by now; what was written meanwhile stays.
    const after = (one: CareDraft): CareDraft => ({
      ...one,
      allergies: one.allergies === sent.allergies ? "" : one.allergies,
      blood: one.blood === sent.blood ? "" : one.blood,
      add: one.add.filter((line) => !added.some((other) => other.id === line.id)),
      end: Object.fromEntries(
        Object.entries(one.end).filter(([item]) => sent.end[item] === undefined),
      ),
    });
    setHad(after(sent));
    setDraft(after);
    setKept(true);
    onDraft();
    return answer;
  };
  const submit = (event: FormEvent, done: boolean) => {
    const wrong = shown.find(([one]) => wrongIn(one, done))?.[0];
    if (wrong) {
      event.preventDefault();
      setTried(done ? "done" : "draft");
      setError(CHECK_IT);
      setPane(wrong);
      toFirstWrong(box.current);
      return;
    }
    void send(event, () => save(done));
  };

  const printForm = async () => {
    setPrinting(true);
    setError("");
    setWithout("");
    const failed = (error?: string) => setError(error ?? "No se pudo completar.");
    const told = (gaps: readonly (keyof typeof WITHOUT)[]) =>
      setWithout(gaps.map((one) => t(WITHOUT[one])).join(", "));
    const ask = { data: { id } };
    if (urgent) {
      const answer = await careForm008(ask).catch(() => null);
      if (answer?.ok) told(printForm008(answer.source));
      else failed(answer?.error);
    } else {
      const answer = await careForm002(ask).catch(() => null);
      if (answer?.ok) told(printForm002(answer.source));
      else failed(answer?.error);
    }
    setPrinting(false);
  };
  const writing: Writing = { draft, set, tried: tried !== "", catalog };
  const ofUrgent: UrgentWriting = {
    draft: draft.urgent,
    set: (change: Partial<UrgentDraft>) => {
      setKept(false);
      setDraft((now) => ({ ...now, urgent: { ...now.urgent, ...change } }));
    },
    tried: tried !== "",
  };
  const shows: Record<PaneId, () => ReactNode> = {
    reason: () => (
      <>
        {urgent ? <ComingPart {...ofUrgent} /> : null}
        <ReasonPart {...writing} had={had} error={missing("reason")} />
      </>
    ),
    event: () => <EventPart {...ofUrgent} />,
    injuries: () => <InjuriesPart {...ofUrgent} />,
    pregnancy: () => <PregnancyPart {...ofUrgent} />,
    background: () => (
      <>
        <BackgroundPart
          {...writing}
          known={background}
          locked={locked}
          error={missing("allergies")}
        />
        {urgent && !background.items.some((one) => !one.ended) ? (
          <Check
            label={t("No tiene antecedentes que anotar")}
            value={draft.urgent.noHistory}
            onChange={(noHistory) => ofUrgent.set({ noHistory })}
          />
        ) : null}
      </>
    ),
    takes: () => (
      <>
        {urgent ? (
          <Check
            label={t("Sin constantes vitales")}
            value={draft.urgent.noSigns}
            onChange={(noSigns) => ofUrgent.set({ noSigns })}
          />
        ) : null}
        <Part title={t("Tomas anteriores")}>
          <VitalsTable
            records={measuredIn({
              nursing,
              emergencies,
              records: records.filter((one) => one.id !== id),
              nurses,
            })}
            born={patient.born}
            onOpen={(place) => place && onOpen(place)}
          />
        </Part>
        <Takes
          takes={draft.takes}
          day={draft.day}
          months={months}
          tried={tried !== ""}
          onChange={(takes) => set({ takes })}
          mayBeNone
        />
      </>
    ),
    exam: () => <ExamPart {...writing} />,
    results: () => <ResultsPart {...writing} />,
    diagnoses: () => <DiagnosesPart {...writing} error={missing("diagnoses")} />,
    prescription: () => <PrescriptionPart {...writing} />,
    orders: () => <OrdersPart {...writing} urgent={urgent} />,
    plan: () => (
      <>
        <Part title={t("Indicaciones")}>
          <TextArea
            label={t("Indicaciones para el paciente")}
            most={3_000}
            rows={5}
            value={draft.instructions}
            onChange={(instructions) => set({ instructions })}
          />
          <TextArea
            label={t("Volver de inmediato si")}
            most={2_000}
            value={draft.alarm}
            onChange={(alarm) => set({ alarm })}
          />
          <div className={ROW}>
            <TextInput
              label={t("Próximo control en días")}
              inputMode="numeric"
              most={3}
              value={draft.back}
              onChange={(back) => set({ back })}
              error={broken.plan ? t("Escribe un número.") : ""}
            />
          </div>
        </Part>
        <AdvicePart
          chosen={draft.advice}
          had={first?.data.advice}
          most={MOST_ADVICE}
          catalog={catalog}
          onChange={(advice) => set({ advice })}
        />
      </>
    ),
    evolution: () => (
      <Part title={t("Evolución")}>
        <TextArea
          label={t("Evolución del paciente")}
          most={5_000}
          rows={8}
          value={draft.evolution}
          onChange={(evolution) => set({ evolution })}
        />
      </Part>
    ),
    where: () => (
      <WherePart
        draft={draft}
        had={had}
        times={times}
        catalog={catalog}
        error={missing("where")}
        onChange={set}
      />
    ),
  };
  const others = records.filter((one) => one.id !== id);
  const facts: [string, string][] = [
    ...(appointment
      ? ([
          [t("Cita"), moment(appointment.start)],
          [t("Servicio"), appointment.service],
          [t("Profesional"), appointment.professional],
          [t("Motivo"), appointment.reason],
          [t("Notas"), appointment.notes],
        ] satisfies [string, string][])
      : []),
    ...(first
      ? ([
          [t("Organización"), first.centre],
          [t("Registrado por"), first.actor],
        ] satisfies [string, string][])
      : []),
  ];
  const panes: Pane[] = [
    ...shown.map(([one, name]) => ({
      id: one as string,
      name: t(name),
      wrong: tried !== "" && wrongIn(one, tried === "done"),
      show: shows[one],
    })),
    {
      id: "history",
      name: t("Atenciones anteriores"),
      show: () => (
        <>
          {facts.length ? (
            <Part title={t("Atención")}>
              <Facts of={facts} />
            </Part>
          ) : null}
          <Part title={t("Atenciones anteriores")}>
            <CareTable records={others} onOpen={onOpen} />
          </Part>
          <Foreigns patient={patient} seen={0} />
        </>
      ),
    },
  ];
  const papers: [PaperKind, string][] =
    ended && !dirty
      ? [
          ...(first.data.prescription.length
            ? ([["prescription", "Imprimir receta"]] satisfies [PaperKind, string][])
            : []),
          ...(first.data.orders.length || first.data.referrals.length
            ? ([["orders", "Imprimir pedidos"]] satisfies [PaperKind, string][])
            : []),
        ]
      : [];
  return (
    <FormPage
      name="clinic-care"
      title={nameOf(patient)}
      about={`${numberText(patient)} · ${aboutOf(patient)}`}
      dirty={dirty}
      {...(onBack ? { onBack } : {})}
      error={(error === CHECK_IT && !marked ? "" : t(error)) || catalog.error}
      aside={
        <>
          {ended && !dirty ? (
            <button
              type="button"
              disabled={printing}
              onClick={() => void printForm()}
              className={PLAIN}
            >
              <Printer className="size-4" aria-hidden="true" />
              {urgent ? t("Imprimir formulario 008") : t("Imprimir formulario 002")}
            </button>
          ) : null}
          {papers.map(([kind, name]) => (
            <button
              key={kind}
              type="button"
              onClick={() => printPaper({ kind, patient, background, record: first! })}
              className={PLAIN}
            >
              <Printer className="size-4" aria-hidden="true" />
              {t(name)}
            </button>
          ))}
          <button type="button" onClick={() => onOpen(patient.id)} className={PLAIN}>
            {t("Ver ficha")}
          </button>
        </>
      }
      panes={
        <>
          <AllergyStrip of={background} />
          {without ? (
            <p role="status" className="px-4 py-2 text-sm text-muted">
              {t("El formulario salió sin: {0}.", { 0: without })}
            </p>
          ) : null}
          <PaneStrip label={t("Atención médica")} panes={panes} current={pane} onChange={setPane} />
        </>
      }
      foot={
        locked ? null : ended ? (
          <button type="submit" disabled={busy || !dirty} className={PRIMARY}>
            {t("Guardar cambios")}
          </button>
        ) : (
          <>
            {kept && !dirty ? (
              <span role="status" className="text-sm text-muted">
                {t("Borrador guardado.")}
              </span>
            ) : null}
            <button
              type="button"
              disabled={busy || (Boolean(version) && !dirty)}
              onClick={(event) => submit(event, false)}
              className={PLAIN}
            >
              {t("Guardar borrador")}
            </button>
            <button type="submit" disabled={busy} className={PRIMARY}>
              {t("Finalizar atención")}
            </button>
          </>
        )
      }
      onSubmit={(event) => {
        if (!locked) submit(event, true);
      }}
    >
      <fieldset ref={box} disabled={locked} className="min-w-0 space-y-4">
        <PaneBody panes={panes} current={pane} />
      </fieldset>
    </FormPage>
  );
}
