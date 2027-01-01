import { Copy, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { t } from "@/app/i18n";
import { useCan } from "@/app/permissions";
import { NoRows, Tag, useDoing, useRead, Wrong } from "@/components/admin/parts";
import { DataTable } from "@/components/modules/DataTable";
import { INPUT, TextInput } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { Bar, ListPage } from "@/components/modules/ListPage";
import { Part, Problem } from "@/components/modules/parts";
import { toFirstWrong } from "@/components/modules/sending";
import { useUnsaved } from "@/components/modules/tabs";
import { BAR, moment, PLAIN, PRIMARY } from "@/components/modules/text";
import type { Column } from "@/components/modules/use-columns";
import { Sure } from "@/components/ui/Sure";
import { PERMISSION } from "@/domain/permissions";
import { KEY_DAYS, SYSTEM_STATES, type OtherSystem } from "@/domain/systems";
import {
  systemApprove,
  systemEnd,
  systemList,
  systemMake,
} from "@/server/clinic-exchange.functions";
import type { InTab } from "./ClinicScreen";
import { CHECK } from "./PatientFields";

const ASKS = "Pedir la historia de un paciente";
const SENDS = "Enviar historias";
const COLUMNS: Column<OtherSystem>[] = [
  { id: "name", name: "Sistema", cell: (one) => one.name, long: true },
  {
    id: "can",
    name: "Qué puede hacer",
    cell: (one) => [one.asks && t(ASKS), one.sends && t(SENDS)].filter(Boolean).join(" · "),
    long: true,
  },
  {
    id: "state",
    name: "Estado",
    cell: (one) => (
      <Tag bad={one.state === "ended" || one.state === "over"}>{t(SYSTEM_STATES[one.state])}</Tag>
    ),
  },
  { id: "last", name: "Última vez", cell: (one) => (one.lastAt ? moment(one.lastAt) : "") },
  { id: "until", name: "Caduca", cell: (one) => moment(one.until) },
  { id: "actor", name: "Quién la creó", cell: (one) => one.actor, long: true },
  { id: "approver", name: "Quién la aprobó", cell: (one) => one.approver, long: true },
];

/** Other systems that may come in. One person makes the key, and another lets it in. */
export function Connections({ orgId, seen, onChanged, onTell }: InTab) {
  const makes = useCan(PERMISSION.clinicManage);
  const approves = useCan(PERMISSION.clinicSupervise);
  const { said, error } = useRead(() => systemList({ data: { orgId } }), seen);
  const [picked, setPicked] = useState("");
  const [making, setMaking] = useState(false);
  const [ending, setEnding] = useState(false);
  const doing = useDoing(async () => onChanged());
  const one = said?.systems.find(({ id }) => id === picked);
  return (
    <>
      {making ? (
        <NewSystem
          orgId={orgId}
          onTell={onTell}
          onBack={() => setMaking(false)}
          onMade={onChanged}
        />
      ) : null}
      <div className={making ? "hidden" : "h-full"}>
        <ListPage
          tools={
            makes ? (
              <button type="button" onClick={() => setMaking(true)} className={PRIMARY}>
                <Plus className="size-4" aria-hidden="true" />
                {t("Nueva conexión")}
              </button>
            ) : (
              <p className="text-sm text-muted">
                {t("Una conexión no abre nada hasta que Protección de datos la aprueba.")}
              </p>
            )
          }
          bar={
            <>
              <Wrong>{error || doing.error}</Wrong>
              <Bar chosen={one?.name}>
                {one?.state === "waiting" && approves && !one.mine ? (
                  <button
                    type="button"
                    disabled={doing.busy}
                    onClick={() => void doing.run(() => systemApprove({ data: { id: one.id } }))}
                    className={BAR}
                  >
                    {t("Aprobar")}
                  </button>
                ) : null}
                {one && one.state !== "ended" ? (
                  <button
                    type="button"
                    disabled={doing.busy}
                    onClick={() => setEnding(true)}
                    className={BAR}
                  >
                    {t("Cerrar la conexión")}
                  </button>
                ) : null}
              </Bar>
            </>
          }
        >
          {said?.systems.length ? (
            <DataTable
              name="clinic-connections"
              label={t("Conexiones")}
              columns={COLUMNS}
              rows={said.systems}
              keyOf={({ id }) => id}
              chosen={picked}
              onChoose={setPicked}
              onOpen={({ id }) => setPicked(id)}
            />
          ) : (
            <NoRows>
              {said ? t("Ningún otro sistema puede entrar.") : error ? "" : t("Cargando…")}
            </NoRows>
          )}
        </ListPage>
      </div>
      {ending && one ? (
        <Sure
          title={t("¿Cerrar la conexión con {0}?", { 0: one.name })}
          text={t("Deja de entrar en este momento, y su clave no vuelve a servir.")}
          action={t("Cerrar la conexión")}
          onClose={() => setEnding(false)}
          onYes={async () => {
            await doing.run(() => systemEnd({ data: { id: one.id } }));
            setEnding(false);
          }}
        />
      ) : null}
    </>
  );
}

function NewSystem({
  orgId,
  onBack,
  onMade,
  onTell,
}: Pick<InTab, "orgId" | "onTell"> & { onBack: () => void; onMade: () => void }) {
  const [name, setName] = useState("");
  const [asks, setAsks] = useState(false);
  const [sends, setSends] = useState(false);
  const [key, setKey] = useState("");
  const [copied, setCopied] = useState(false);
  const [tried, setTried] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const doing = useDoing(async () => {});
  const dirty = !key && Boolean(name || asks || sends);
  useUnsaved(dirty, onTell);
  const make = async () => {
    setTried(true);
    if (!name.trim() || (!asks && !sends)) return toFirstWrong(box.current);
    const answer = await doing.run(() => systemMake({ data: { orgId, name, asks, sends } }));
    if (!answer) return;
    setKey(answer.key);
    onMade();
  };
  if (key)
    return (
      <FormPage
        name="clinic-system-key"
        title={name}
        onBack={onBack}
        cancel={<></>}
        foot={
          <button type="button" onClick={onBack} className={PRIMARY}>
            {t("Ya la guardé")}
          </button>
        }
      >
        <Part title={t("Clave")}>
          <p className="text-sm">
            {t(
              "Cópiala ahora: no se vuelve a mostrar. Entrégala a quien lleva el otro sistema por un medio seguro.",
            )}
          </p>
          <input
            readOnly
            aria-label={t("Clave de la conexión")}
            value={key}
            onFocus={(event) => event.target.select()}
            className={`${INPUT} font-mono`}
          />
          <button
            type="button"
            onClick={() =>
              void navigator.clipboard?.writeText(key).then(
                () => setCopied(true),
                () => undefined,
              )
            }
            className={PLAIN}
          >
            <Copy className="size-4" aria-hidden="true" />
            {copied ? t("Copiada") : t("Copiar")}
          </button>
          <p className="text-sm text-muted">
            {t("No sirve hasta que Protección de datos apruebe la conexión.")}
          </p>
        </Part>
      </FormPage>
    );
  return (
    <FormPage
      name="clinic-system-form"
      title={t("Nueva conexión")}
      dirty={dirty}
      onBack={onBack}
      error={doing.error && t(doing.error)}
      onSubmit={() => void make()}
      foot={
        <button type="submit" disabled={doing.busy} className={PRIMARY}>
          {t("Crear la clave")}
        </button>
      }
    >
      <div ref={box} className="space-y-4">
        <Part title={t("Otro sistema")}>
          <TextInput
            label={t("Nombre del sistema")}
            required
            autoFocus
            most={80}
            value={name}
            onChange={setName}
            error={tried && !name.trim() ? t("Escribe el nombre.") : ""}
            hint={t("Así aparecerá en el registro de accesos de cada paciente.")}
          />
        </Part>
        <Part title={t("Qué puede hacer")}>
          <label className={CHECK}>
            <input
              type="checkbox"
              checked={asks}
              onChange={(event) => setAsks(event.target.checked)}
            />
            {t(ASKS)}
          </label>
          <p className="text-sm text-muted">
            {t(
              "Recibe la historia completa, de todos los centros de la institución, si sabe el documento y la fecha de nacimiento. Cada vez dice quién la pide y para qué, y queda en Motivos de acceso.",
            )}
          </p>
          <label className={CHECK}>
            <input
              type="checkbox"
              checked={sends}
              onChange={(event) => setSends(event.target.checked)}
            />
            {t(SENDS)}
          </label>
          <p className="text-sm text-muted">
            {t("Quedan en Recibidos hasta que Admisión diga de qué paciente son.")}
          </p>
          <Problem>{tried && !asks && !sends ? t("Elige al menos uno.") : ""}</Problem>
        </Part>
        <p className="text-sm text-muted">
          {t("La clave sirve {0} días desde hoy.", { 0: KEY_DAYS })}
        </p>
      </div>
    </FormPage>
  );
}
