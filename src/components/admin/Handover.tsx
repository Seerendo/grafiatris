import { useState } from "react";
import { t } from "@/app/i18n";
import { readMe } from "@/app/me";
import { refreshScreen } from "@/app/screen";
import { TextArea } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { Part, Problem } from "@/components/modules/parts";
import { Pick } from "@/components/modules/Pick";
import { useSending } from "@/components/modules/sending";
import { useUnsaved } from "@/components/modules/tabs";
import { moment, PLAIN, PRIMARY } from "@/components/modules/text";
import { Modal } from "@/components/ui/Modal";
import { Sure } from "@/components/ui/Sure";
import {
  accountList,
  handoverAsk,
  handoverGive,
  handoverList,
  handoverReview,
} from "@/server/accounts.functions";
import type { Handover } from "@/server/handover";
import { useRead } from "./parts";

type Known = { id: string; name: string; login: string };
const calledOf = ({ name, login }: Known) => `${name} (${login})`;
const MOST = 300;

/** Whoever directs a centre hands it over to somebody of its team, and leaves it. */
export function GiveDirection({
  orgId,
  centre,
  team,
  onBack,
  onTell,
}: {
  orgId: string;
  centre: string;
  team: readonly Known[];
  onBack: () => void;
  onTell: (change: { dirty: boolean }) => void;
}) {
  const [userId, setUserId] = useState("");
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const dirty = Boolean(userId || reason);
  useUnsaved(dirty, onTell);
  const to = team.find(({ id }) => id === userId);
  return (
    <FormPage
      name="give-direction"
      title={t("Pasar la dirección")}
      about={centre}
      dirty={dirty}
      onBack={onBack}
      error={error}
      foot={
        <button type="submit" className={PRIMARY}>
          {t("Pasar la dirección")}
        </button>
      }
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (to && reason.trim()) setAsking(true);
      }}
    >
      <Part title={t("Dirección")}>
        <p className="text-sm text-muted">
          {t(
            "La otra persona empieza a dirigir el centro y tú dejas de hacerlo, a la vez. Tus otros roles no cambian.",
          )}
        </p>
        <Pick
          label={t("Quién la recibe")}
          required
          choices={team.map((one) => ({ id: one.id, name: calledOf(one) }))}
          value={userId}
          onChange={setUserId}
          hint={t("Alguien del equipo. Si no está, agrégalo primero con otro rol.")}
          error={tried && !to ? t("Elige a una persona.") : ""}
        />
        <Why value={reason} onChange={setReason} tried={tried} />
      </Part>
      {asking && to ? (
        <Sure
          title={t("¿Pasar la dirección a {0}?", { 0: to.name })}
          text={t(
            "Dejarás de dirigir {0} en este momento. Para volver, tendrá que darte el rol quien la dirija.",
            { 0: centre },
          )}
          action={t("Pasar la dirección")}
          onClose={() => setAsking(false)}
          onYes={async () => {
            const answer = await handoverGive({ data: { orgId, userId, reason } }).catch(
              () => null,
            );
            setAsking(false);
            setError(answer?.ok ? "" : t(answer?.error ?? "No se pudo completar."));
            if (!answer?.ok) return;
            onTell({ dirty: false });
            onBack();
            // What they may open is other from now on.
            await readMe();
            refreshScreen();
          }}
        />
      ) : null}
    </FormPage>
  );
}

const Why = ({
  value,
  onChange,
  tried,
}: {
  value: string;
  onChange: (text: string) => void;
  tried: boolean;
}) => (
  <TextArea
    label={t("Motivo")}
    required
    most={MOST}
    value={value}
    onChange={onChange}
    hint={t("Queda en la actividad del centro.")}
    error={tried && !value.trim() ? t("Escribe el motivo.") : ""}
  />
);

type Lead = Known & { active: boolean; held: boolean };
const leadOf = (one: Lead) =>
  !one.active
    ? t("{0}: cuenta desactivada", { 0: calledOf(one) })
    : one.held
      ? t("{0}: espera confirmación", { 0: calledOf(one) })
      : calledOf(one);

/** Whoever runs the installation asks for another direction: somebody of the centre approves it. */
export function AskHandover({
  centre,
  seen,
  onBack,
  onSaved,
  onTell,
}: {
  centre: { id: string; name: string; leads: readonly Lead[] };
  seen: number;
  onBack: () => void;
  onSaved: () => void;
  onTell: (change: { dirty: boolean }) => void;
}) {
  const { said, error: unread } = useRead(() => accountList({ data: {} }), seen);
  const only = centre.leads.length === 1 ? centre.leads[0]!.id : "";
  const [fromId, setFromId] = useState(only);
  const [userId, setUserId] = useState("");
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);
  const { busy, error, send } = useSending(onSaved);
  const dirty = Boolean(userId || reason || fromId !== only);
  useUnsaved(dirty, onTell);
  const from = centre.leads.find(({ id }) => id === fromId);
  // Whoever has it and can use it does not take it again.
  const able =
    said?.accounts.filter(
      (one) => one.active && !one.admin && !(one.id === fromId && !from?.held),
    ) ?? null;
  const missing = centre.leads.length > 0 && !fromId;
  return (
    <FormPage
      name="ask-handover"
      title={t("Pedir el relevo de la dirección")}
      about={centre.name}
      dirty={dirty}
      onBack={onBack}
      error={error || (unread && t(unread))}
      foot={
        <button type="submit" disabled={busy} className={PRIMARY}>
          {t("Pedir el relevo")}
        </button>
      }
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!userId || !reason.trim() || missing) return;
        void send(event, () =>
          handoverAsk({
            data: { orgId: centre.id, ...(fromId ? { fromId } : {}), userId, reason },
          }),
        );
      }}
    >
      <Part title={t("Relevo")}>
        <p data-ui="handover-about" className="text-sm text-muted">
          {t(
            "Nada cambia hasta que alguien del centro lo apruebe: Protección de datos u otra persona de Dirección y, si no hay nadie así, alguien del equipo. No lo aprueba quien entra ni quien sale.",
          )}
        </p>
        {centre.leads.length ? (
          <Pick
            label={t("Quién la deja")}
            required
            choices={centre.leads.map((one) => ({ id: one.id, name: leadOf(one) }))}
            value={fromId}
            onChange={setFromId}
            error={tried && missing ? t("Elige a una persona.") : ""}
          />
        ) : null}
        <Pick
          label={t("Quién la recibe")}
          required
          choices={able && able.map((one) => ({ id: one.id, name: calledOf(one) }))}
          value={userId}
          onChange={setUserId}
          error={tried && !userId ? t("Elige a una persona.") : ""}
        />
        <Why value={reason} onChange={setReason} tried={tried} />
      </Part>
    </FormPage>
  );
}

/** What waits for an answer in the centres of whoever looks, over everything else. */
export function Handovers({ seen }: { seen: number }) {
  const { said, again } = useRead(() => handoverList({ data: {} }), seen);
  const [open, setOpen] = useState("");
  const one = said?.handovers.find(({ id }) => id === open);
  return (
    <>
      {said?.handovers.map((each) => (
        <div
          key={each.id}
          data-ui="handover-waits"
          className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-accent/10 px-4 py-1 text-sm"
        >
          <p className="min-w-52 flex-1">
            {each.may
              ? t("{0}: se pidió cambiar la dirección y espera tu respuesta.", { 0: each.centre })
              : t("{0}: se pidió cambiar la dirección. Lo decide otra persona del centro.", {
                  0: each.centre,
                })}
          </p>
          <button type="button" onClick={() => setOpen(each.id)} className={PLAIN}>
            {each.may ? t("Revisar") : t("Ver")}
          </button>
        </div>
      ))}
      {one ? (
        <Review
          key={one.id}
          one={one}
          onClose={() => setOpen("")}
          onDone={() => {
            setOpen("");
            void again();
            refreshScreen();
          }}
        />
      ) : null}
    </>
  );
}

function Review({
  one,
  onClose,
  onDone,
}: {
  one: Handover;
  onClose: () => void;
  onDone: () => void;
}) {
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const same = one.from?.id === one.to.id;
  const say = async (approve: boolean) => {
    if (!approve && !note.trim()) return setTried(true);
    setBusy(true);
    const answer = await handoverReview({ data: { id: one.id, approve, note } }).catch(() => null);
    setBusy(false);
    setError(answer?.ok ? "" : t(answer?.error ?? "No se pudo completar."));
    if (answer?.ok) onDone();
  };
  const lines: [string, string][] = [
    [t("Centro"), one.centre],
    ...(same || !one.from
      ? []
      : [[t("Deja la dirección"), calledOf(one.from)] as [string, string]]),
    [same ? t("Se confirma en la dirección") : t("Recibe la dirección"), calledOf(one.to)],
    [t("Su cuenta existe desde"), moment(one.to.since)],
    [
      t("Roles que tiene en el centro"),
      one.to.roles.length ? one.to.roles.map((role) => t(role)).join(", ") : t("Ninguno"),
    ],
    [t("Lo pidió"), `${one.actor} · ${moment(one.at)}`],
    [t("Motivo"), one.reason],
  ];
  return (
    <Modal
      title={t("Relevo de la dirección")}
      closable
      onClose={onClose}
      footer={
        one.may ? (
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" disabled={busy} onClick={() => void say(false)} className={PLAIN}>
              {t("No aprobar")}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void say(true)}
              className={PRIMARY}
            >
              {t("Aprobar el relevo")}
            </button>
          </div>
        ) : undefined
      }
    >
      <div data-ui="handover-review" className="space-y-4 text-sm">
        <dl className="space-y-2">
          {lines.map(([label, text]) => (
            <div key={label}>
              <dt className="text-xs text-muted">{label}</dt>
              <dd className="[overflow-wrap:anywhere]">{text}</dd>
            </div>
          ))}
        </dl>
        {one.may ? (
          <>
            <p className="text-muted">
              {t(
                "Quien dirige el centro decide quién ve a los pacientes. Aprueba solo si conoces a esa persona y sabes que le corresponde.",
              )}
            </p>
            <TextArea
              label={t("Nota")}
              most={MOST}
              rows={2}
              value={note}
              onChange={setNote}
              hint={t("Necesaria si no lo apruebas.")}
              error={tried && !note.trim() ? t("Escribe por qué no se aprueba.") : ""}
            />
          </>
        ) : null}
        <Problem>{error}</Problem>
      </div>
    </Modal>
  );
}

/** Why whoever directs a centre has nothing of the patients, and what to do if they also attend. */
export function WhyNoPatients({ className }: { className: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {t("¿Por qué no veo pacientes?")}
      </button>
      {open ? (
        <Modal title={t("Dirigir no abre historias")} closable onClose={() => setOpen(false)}>
          <div data-ui="why-no-patients" className="space-y-3 text-sm">
            <p>
              {t(
                "Dirección decide quién trabaja en el centro y qué hace cada uno. Por eso no ve pacientes: nadie se da a sí mismo el acceso a las historias.",
              )}
            </p>
            <p className="font-medium">{t("Si también atiendes")}</p>
            <ol className="list-decimal space-y-2 pl-5">
              <li>
                {t(
                  "Otra persona de Dirección abre Equipo, te elige y te da además Medicina, Enfermería o el rol que te corresponda.",
                )}
              </li>
              <li>
                {t(
                  "Si solo diriges tú, da primero el rol de Dirección a otra persona de confianza, en Equipo. Después ella te da el tuyo.",
                )}
              </li>
            </ol>
            <p className="text-muted">
              {t("Queda escrito en la actividad del centro, igual que cualquier otro rol.")}
            </p>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
