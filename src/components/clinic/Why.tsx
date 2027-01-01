import { useState } from "react";
import { t } from "@/app/i18n";
import { TextArea } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { Part } from "@/components/modules/parts";
import { Pick } from "@/components/modules/Pick";
import { useSending } from "@/components/modules/sending";
import { PRIMARY } from "@/components/modules/text";
import { NOTELESS, REASON_KINDS, REASON_NAMES, type ReasonKind } from "@/domain/clinic";
import { uuid } from "@/lib/uuid";
import { saveAccessReason } from "@/server/clinic-reasons.functions";

/** Whom it is asked for, as the server says it. */
export type Asked = { id: string; name: string };

/** Why somebody is to see the record of a patient they are not attending. */
export function Why({
  orgId,
  of,
  walkIn = false,
  onBack,
  onDone,
}: {
  orgId: string;
  of: Asked;
  /** They are here, without an appointment. */
  walkIn?: boolean;
  onBack?: () => void;
  onDone: () => void;
}) {
  const [id] = useState(() => uuid());
  const [kind, setKind] = useState<ReasonKind | "">(walkIn ? "walkin" : "");
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const { busy, error, send } = useSending(onDone);
  const needed = kind !== "" && !NOTELESS.includes(kind);
  const wrong = {
    kind: kind ? "" : t("Elige un motivo."),
    note: needed && !note.trim() ? t("Escribe el motivo.") : "",
  };
  return (
    <FormPage
      name="clinic-why"
      over={t("Historia clínica")}
      title={of.name}
      {...(onBack ? { onBack } : {})}
      error={error}
      foot={
        <button type="submit" disabled={busy} className={PRIMARY}>
          {t("Ver la historia")}
        </button>
      }
      onSubmit={(event) => {
        setTried(true);
        if (!kind || wrong.note) return;
        void send(event, () =>
          saveAccessReason({ data: { id, orgId, patientId: of.id, kind, note } }),
        );
      }}
    >
      <Part title={t("Motivo para ver la historia")}>
        <p className="mb-4 text-sm text-muted">
          {t(
            "No tienes una cita ni una atención con este paciente. Con el motivo podrás ver su historia durante 24 horas, y Protección de datos lo revisará.",
          )}
        </p>
        <div className="space-y-3">
          <Pick
            label={t("Motivo")}
            required
            choices={REASON_KINDS.map((one) => ({ id: one, name: t(REASON_NAMES[one]) }))}
            value={kind}
            onChange={(next) => setKind(next as ReasonKind | "")}
            error={tried ? wrong.kind : ""}
          />
          <TextArea
            label={t("Explicación")}
            required={needed}
            most={500}
            value={note}
            onChange={setNote}
            error={tried ? wrong.note : ""}
          />
        </div>
      </Part>
    </FormPage>
  );
}
