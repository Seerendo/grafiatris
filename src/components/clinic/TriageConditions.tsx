import { Copy, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { t } from "@/app/i18n";
import { useDoing, useRead } from "@/components/admin/parts";
import { INPUT, ROW, TextInput } from "@/components/modules/fields";
import { Part, Problem } from "@/components/modules/parts";
import { moment, PLAIN } from "@/components/modules/text";
import { LEVELS } from "@/domain/clinic-emergency";
import { CodesFileError, tableIn } from "@/domain/clinic-codes-file";
import { conditionsIn, type Condition } from "@/domain/clinic-triage-list";
import {
  closeEmergencyScreen,
  emergencyScreen,
  endTriageConditions,
  makeEmergencyScreen,
  saveTriageConditions,
  triageConditions,
} from "@/server/clinic-emergency.functions";
import { LevelTag } from "./EmergencyParts";
import { Facts } from "./parts";

const Counted = ({ of }: { of: readonly Condition[] }) => (
  <div data-ui="clinic-conditions" className="space-y-2">
    {LEVELS.map((level) => {
      const some = of.filter((one) => one.level === level);
      return (
        <details key={level}>
          <summary className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <LevelTag level={level} />
            {t("{0} condiciones", { 0: some.length })}
          </summary>
          <ul className="list-disc space-y-1 py-1 pl-6 text-sm [overflow-wrap:anywhere]">
            {some.map((one, index) => (
              <li key={index}>{[one.group, one.text].filter(Boolean).join(": ")}</li>
            ))}
          </ul>
        </details>
      );
    })}
  </div>
);

/** The conditions of each level: those of the Ministerio, or those of a file with its permission. */
export function TriageConditions({ orgId, seen }: { orgId: string; seen: number }) {
  const { said, error, again } = useRead(() => triageConditions({ data: { orgId } }), seen);
  const doing = useDoing(again);
  const [own, setOwn] = useState<{ name: string; conditions: Condition[] } | null>(null);
  const [source, setSource] = useState("");
  const [permission, setPermission] = useState("");
  const [wrong, setWrong] = useState("");
  const [tried, setTried] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const list = said?.list;
  const load = async (chosen: File) => {
    setWrong("");
    setOwn(null);
    try {
      const found = conditionsIn(
        await tableIn({ name: chosen.name, data: new Uint8Array(await chosen.arrayBuffer()) }),
      );
      if ("line" in found)
        setWrong(
          found.line === 1
            ? t(
                "La primera línea tiene que nombrar las columnas: nivel, grupo, condición, explicación.",
              )
            : t("Revisa la línea {0} del archivo.", { 0: found.line }),
        );
      else setOwn({ name: chosen.name, conditions: found.conditions });
    } catch (problem) {
      setWrong(
        t(problem instanceof CodesFileError ? problem.message : "No se pudo leer ese archivo."),
      );
    }
  };
  const use = async () => {
    setTried(true);
    if (!own || !source.trim() || !permission.trim()) return;
    const answer = await doing.run(() =>
      saveTriageConditions({
        data: { orgId, own: { source, permission, conditions: own.conditions } },
      }),
    );
    if (!answer) return;
    setOwn(null);
    setSource("");
    setPermission("");
    setTried(false);
  };
  const failed = wrong || t(doing.error || error);
  return (
    <Part title={t("Condiciones de cada nivel")}>
      <p className="text-sm text-muted">
        {t(
          "Quien hace el triaje elige una condición y de ella sale el nivel, que puede cambiar si escribe por qué. Sin lista, elige el nivel directamente.",
        )}
      </p>
      {list ? (
        <>
          <Facts
            of={[
              [t("De dónde sale"), list.source],
              [t("Con qué permiso se usa"), list.permission],
              [t("Quién la puso"), `${list.actor} · ${moment(list.at)}`],
            ]}
          />
          <Counted of={list.conditions} />
        </>
      ) : said ? (
        <p className="text-sm">{t("Este centro no usa ninguna lista.")}</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {said && !list ? (
          <button
            type="button"
            disabled={doing.busy}
            onClick={() => void doing.run(() => saveTriageConditions({ data: { orgId } }))}
            className={PLAIN}
          >
            {t("Usar la lista del MSP")}
          </button>
        ) : null}
        {list ? (
          <button
            type="button"
            disabled={doing.busy}
            onClick={() =>
              void doing.run(() => endTriageConditions({ data: { orgId, id: list.id } }))
            }
            className={PLAIN}
          >
            {t("Dejar de usar esta lista")}
          </button>
        ) : null}
        <input
          ref={file}
          type="file"
          hidden
          accept=".csv,.xlsx"
          aria-label={t("Cargar otra lista")}
          onChange={(event) => {
            const [chosen] = event.target.files ?? [];
            event.target.value = "";
            if (chosen) void load(chosen);
          }}
        />
        <button type="button" onClick={() => file.current?.click()} className={PLAIN}>
          <Upload className="size-4" aria-hidden="true" />
          {t("Cargar otra lista")}
        </button>
      </div>
      {own ? (
        <div className="space-y-3 rounded-md border border-line p-3">
          <p className="text-sm font-medium [overflow-wrap:anywhere]">{own.name}</p>
          <Counted of={own.conditions} />
          <div className={ROW}>
            <TextInput
              label={t("De dónde sale")}
              required
              value={source}
              onChange={setSource}
              error={tried && !source.trim() ? t("Este dato es obligatorio.") : ""}
            />
            <TextInput
              label={t("Con qué permiso se usa")}
              required
              most={500}
              value={permission}
              onChange={setPermission}
              hint={t("Los diagramas de Manchester tienen dueño: hace falta su licencia.")}
              error={tried && !permission.trim() ? t("Este dato es obligatorio.") : ""}
            />
          </div>
          <button type="button" disabled={doing.busy} onClick={() => void use()} className={PLAIN}>
            {t("Usar esta lista")}
          </button>
        </div>
      ) : null}
      <Problem>{failed}</Problem>
    </Part>
  );
}

/** The address of the screen of the waiting room, which is said once. */
export function ScreenKey({ orgId, seen }: { orgId: string; seen: number }) {
  const { said, error, again } = useRead(() => emergencyScreen({ data: { orgId } }), seen);
  const doing = useDoing(again);
  const [address, setAddress] = useState("");
  const [copied, setCopied] = useState(false);
  const make = async () => {
    setCopied(false);
    const answer = await doing.run(() => makeEmergencyScreen({ data: { orgId } }));
    if (answer) setAddress(`${window.location.origin}/sala#${answer.key}`);
  };
  const screen = said?.screen;
  return (
    <Part title={t("Pantalla de la sala de espera")}>
      <p className="text-sm text-muted">
        {t(
          "Muestra los turnos y cuánto espera cada color, sin nombres, motivos ni el nivel de cada turno. Se abre en un televisor, sin iniciar sesión.",
        )}
      </p>
      {screen ? (
        <p className="text-sm">
          {t("Abierta por {0}, {1}.", { 0: screen.actor, 1: moment(screen.at) })}
        </p>
      ) : null}
      {address && screen ? (
        <>
          <p className="text-sm">
            {t("Cópiala ahora: no se vuelve a mostrar. Ábrela en la pantalla de la sala.")}
          </p>
          <input
            readOnly
            aria-label={t("Dirección de la pantalla")}
            value={address}
            onFocus={(event) => event.target.select()}
            className={`${INPUT} font-mono`}
          />
        </>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {address && screen ? (
          <button
            type="button"
            onClick={() =>
              void navigator.clipboard?.writeText(address).then(
                () => setCopied(true),
                () => undefined,
              )
            }
            className={PLAIN}
          >
            <Copy className="size-4" aria-hidden="true" />
            {copied ? t("Copiada") : t("Copiar")}
          </button>
        ) : null}
        <button type="button" disabled={doing.busy} onClick={() => void make()} className={PLAIN}>
          {screen ? t("Cambiar la dirección") : t("Abrir la pantalla")}
        </button>
        {screen ? (
          <button
            type="button"
            disabled={doing.busy}
            onClick={() =>
              void doing
                .run(() => closeEmergencyScreen({ data: { orgId } }))
                .then(() => setAddress(""))
            }
            className={PLAIN}
          >
            {t("Cerrar la pantalla")}
          </button>
        ) : null}
      </div>
      <Problem>{t(doing.error || error)}</Problem>
    </Part>
  );
}
