import { useCallback, useEffect, useState, type FormEvent } from "react";
import { t } from "@/app/i18n";
import { ROW, TextArea, TextInput } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { Part, Problem } from "@/components/modules/parts";
import { useSending } from "@/components/modules/sending";
import { useUnsaved } from "@/components/modules/tabs";
import { PRIMARY } from "@/components/modules/text";
import { LEVELS, MOST_AREA, MOST_AREAS, scaleRight, type Scale } from "@/domain/clinic-emergency";
import { saveTriageScale, triageScale } from "@/server/clinic-emergency.functions";
import type { InTab } from "./ClinicScreen";
import { levelText } from "./emergency-text";
import { ScreenKey, TriageConditions } from "./TriageConditions";

/** How emergency works in this centre: of whoever directs it, who sees nobody there. */
export function TriageTimes({ orgId, asked, onTell, onChanged }: InTab) {
  const [read, setRead] = useState<Scale | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const answer = await triageScale({ data: { orgId } }).catch(() => null);
    setError(answer?.ok ? "" : t(answer?.error ?? "No se pudo completar."));
    if (answer?.ok) setRead(answer.scale);
  }, [orgId]);
  useEffect(() => {
    const wait = setTimeout(() => void load(), 0);
    return () => clearTimeout(wait);
  }, [load, asked]);
  if (!read)
    return (
      <div className="p-4 text-sm text-muted">
        {error ? <Problem>{error}</Problem> : t("Cargando…")}
      </div>
    );
  return (
    <Times
      key={read.version}
      orgId={orgId}
      seen={asked}
      had={read}
      onTell={onTell}
      onSaved={() => {
        onChanged();
        void load();
      }}
    />
  );
}

function Times({
  orgId,
  seen,
  had,
  onTell,
  onSaved,
}: Pick<InTab, "orgId" | "onTell"> & { seen: number; had: Scale; onSaved: () => void }) {
  const [first] = useState(() => ({
    triage: String(had.triage),
    minutes: had.minutes.map(String),
    boxes: String(had.boxes),
    observation: String(had.observation),
    areas: had.areas.join("\n"),
  }));
  const [draft, setDraft] = useState(first);
  const { busy, error, setError, send } = useSending(onSaved);
  const dirty = JSON.stringify(draft) !== JSON.stringify(first);
  useUnsaved(dirty, onTell);
  const read = (text: string) => (/^\d{1,4}$/.test(text.trim()) ? Number(text) : -1);
  const areas = draft.areas
    .split("\n")
    .map((one) => one.trim())
    .filter(Boolean);
  const scale = {
    triage: read(draft.triage),
    minutes: draft.minutes.map(read),
    boxes: read(draft.boxes),
    observation: read(draft.observation),
    areas,
  };
  const submit = (event: FormEvent) => {
    if (!scaleRight(scale)) {
      // The same with what was there before, to say which of them is wrong.
      const { boxes, observation } = had;
      setError(
        t(
          !scaleRight({ ...scale, boxes, observation, areas: [] })
            ? "Escribe minutos enteros, y a cada nivel no menos que al anterior."
            : !scaleRight({ ...scale, areas: [] })
              ? "La permanencia va de 30 a 1380 minutos, que son 23 horas."
              : "Escribe cada área una sola vez, en pocas palabras.",
        ),
      );
      return;
    }
    void send(event, () =>
      saveTriageScale({ data: { orgId, scale: { ...scale, version: had.version } } }),
    );
  };
  return (
    <FormPage
      name="clinic-triage-times"
      title={t("Ajustes de emergencia")}
      about={t("Con ellos el tablero avisa. Los niveles y sus colores no cambian.")}
      dirty={dirty}
      error={error}
      onSubmit={submit}
      foot={
        <button type="submit" disabled={busy || !dirty} className={PRIMARY}>
          {t("Guardar")}
        </button>
      }
    >
      <Part title={t("Minutos desde la llegada")}>
        <div className={ROW}>
          <TextInput
            label={t("Hasta el triaje")}
            inputMode="numeric"
            most={2}
            value={draft.triage}
            onChange={(triage) => setDraft({ ...draft, triage })}
          />
          {LEVELS.map((level) => (
            <TextInput
              key={level}
              label={levelText(level)}
              inputMode="numeric"
              most={4}
              value={draft.minutes[level - 1]!}
              onChange={(value) =>
                setDraft({
                  ...draft,
                  minutes: draft.minutes.map((one, at) => (at === level - 1 ? value : one)),
                })
              }
            />
          ))}
        </div>
      </Part>
      <Part title={t("Permanencia y áreas")}>
        <div className={ROW}>
          <TextInput
            label={t("Minutos en atención")}
            inputMode="numeric"
            most={4}
            value={draft.boxes}
            onChange={(boxes) => setDraft({ ...draft, boxes })}
            hint={t("La norma dice 4 horas como máximo.")}
          />
          <TextInput
            label={t("Minutos en observación")}
            inputMode="numeric"
            most={4}
            value={draft.observation}
            onChange={(observation) => setDraft({ ...draft, observation })}
            hint={t("La norma dice 12 horas, y siempre menos de 23.")}
          />
        </div>
        <TextArea
          label={t("Áreas del servicio, una en cada línea")}
          rows={5}
          most={MOST_AREAS * (MOST_AREA + 1)}
          value={draft.areas}
          onChange={(text) => setDraft({ ...draft, areas: text })}
        />
      </Part>
      <TriageConditions orgId={orgId} seen={seen} />
      <ScreenKey orgId={orgId} seen={seen} />
    </FormPage>
  );
}
