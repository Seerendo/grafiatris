import { useCallback, useEffect, useState, type FormEvent } from "react";
import { t } from "@/app/i18n";
import { ROW, TextInput } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { Part, Problem } from "@/components/modules/parts";
import { useSending } from "@/components/modules/sending";
import { useUnsaved } from "@/components/modules/tabs";
import { PRIMARY } from "@/components/modules/text";
import { LEVELS, scaleRight, type Scale } from "@/domain/clinic-emergency";
import { saveTriageScale, triageScale } from "@/server/clinic-emergency.functions";
import type { InTab } from "./ClinicScreen";
import { levelText } from "./emergency-text";

/** Within how long each level is to be seen in this centre: of whoever directs it. */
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
  had,
  onTell,
  onSaved,
}: Pick<InTab, "orgId" | "onTell"> & { had: Scale; onSaved: () => void }) {
  const [first] = useState(() => ({
    triage: String(had.triage),
    minutes: had.minutes.map(String),
  }));
  const [draft, setDraft] = useState(first);
  const { busy, error, setError, send } = useSending(onSaved);
  const dirty = JSON.stringify(draft) !== JSON.stringify(first);
  useUnsaved(dirty, onTell);
  const read = (text: string) => (/^\d{1,4}$/.test(text.trim()) ? Number(text) : -1);
  const scale = { triage: read(draft.triage), minutes: draft.minutes.map(read) };
  const submit = (event: FormEvent) => {
    if (!scaleRight(scale)) {
      setError(t("Escribe minutos enteros, y a cada nivel no menos que al anterior."));
      return;
    }
    void send(event, () =>
      saveTriageScale({ data: { orgId, scale: { ...scale, version: had.version } } }),
    );
  };
  return (
    <FormPage
      name="clinic-triage-times"
      title={t("Tiempos de triaje")}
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
    </FormPage>
  );
}
