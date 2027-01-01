import { FileUp } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { intl, t } from "@/app/i18n";
import { useDoing, useRead } from "@/components/admin/parts";
import { TextArea, TextInput } from "@/components/modules/fields";
import { Part, Problem } from "@/components/modules/parts";
import { useUnsaved } from "@/components/modules/tabs";
import { moment, PLAIN, PRIMARY } from "@/components/modules/text";
import { Sure } from "@/components/ui/Sure";
import type { Patient } from "@/domain/clinic";
import { FOREIGN_PARTS, MOST_BYTES } from "@/domain/systems";
import { foreignAdd, foreignList, foreignRemove } from "@/server/clinic-exchange.functions";
import type { Foreign } from "@/server/clinic/foreign";
import type { InTab } from "./ClinicScreen";
import { dayOf, doubtText, nameOf } from "./text";

/** As much of a date as the other system wrote. */
function whenOf(when: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(when)) return dayOf(when);
  if (/^\d{4}-\d{2}-\d{2}T/.test(when) && !Number.isNaN(Date.parse(when)))
    return moment(Date.parse(when));
  if (/^\d{4}-\d{2}$/.test(when))
    return new Date(`${when}-15T12:00:00`).toLocaleDateString(intl(), {
      month: "long",
      year: "numeric",
    });
  return when;
}

/** What other systems wrote of a patient: to be read, and never as if it were ours. */
export function Foreigns({
  patient,
  seen,
  onTell,
}: {
  patient: Patient;
  seen: number;
  /** Without it they are only read: what is around has its own changes to tell of. */
  onTell?: InTab["onTell"];
}) {
  const { said, error, again } = useRead(
    () => foreignList({ data: { patientId: patient.id } }),
    seen,
  );
  const [adding, setAdding] = useState(false);
  /** What is being written in each part of it, told as one. */
  const [written, setWritten] = useState<readonly string[]>([]);
  const mark = useCallback(
    (id: string, dirty: boolean) =>
      setWritten((now) =>
        now.includes(id) === dirty ? now : dirty ? [...now, id] : now.filter((one) => one !== id),
      ),
    [],
  );
  return (
    <Part title={t("De otros sistemas")}>
      <p className="text-sm text-muted">
        {t(
          "Lo escribieron otros y no se comprueba aquí. Lo que des por cierto, escríbelo tú en sus antecedentes.",
        )}
      </p>
      <Problem>{error && t(error)}</Problem>
      {said?.foreign.map((one) => (
        <One
          key={one.id}
          patient={patient}
          one={one}
          onMark={mark}
          fixed={!onTell}
          onGone={again}
        />
      ))}
      {said && !said.foreign.length ? (
        <p className="text-sm text-muted">{t("No hay historias de otros sistemas.")}</p>
      ) : null}
      {onTell ? <Unsaved dirty={written.length > 0} onTell={onTell} /> : null}
      {!onTell ? null : adding ? (
        <Add
          patient={patient}
          onMark={mark}
          onClose={(added) => {
            setAdding(false);
            if (added) void again();
          }}
        />
      ) : (
        <button type="button" onClick={() => setAdding(true)} className={PLAIN}>
          <FileUp className="size-4" aria-hidden="true" />
          {t("Añadir un archivo")}
        </button>
      )}
    </Part>
  );
}

type Mark = (id: string, dirty: boolean) => void;
/** Marks what is being written, until it goes. */
function useMark(id: string, dirty: boolean, mark: Mark) {
  useEffect(() => {
    mark(id, dirty);
    return () => mark(id, false);
  }, [id, dirty, mark]);
}
function Unsaved({ dirty, onTell }: { dirty: boolean; onTell: InTab["onTell"] }) {
  useUnsaved(dirty, onTell);
  return null;
}

function One({
  patient,
  one,
  fixed,
  onMark,
  onGone,
}: {
  patient: Patient;
  one: Foreign;
  fixed: boolean;
  onMark: Mark;
  onGone: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [note, setNote] = useState("");
  const doing = useDoing(onGone);
  useMark(one.id, Boolean(note), onMark);
  return (
    <section
      aria-label={one.source}
      data-ui="clinic-foreign"
      className="space-y-3 rounded-lg border border-line p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-48 flex-1 text-sm">
          <span className="block font-medium [overflow-wrap:anywhere]">{one.source}</span>
          <span className="text-xs text-muted">
            {[
              one.written && t("Escrita el {0}", { 0: whenOf(one.written) }),
              t("Añadida por {0} el {1}", { 0: one.actor, 1: moment(one.at) }),
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </p>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={PLAIN}>
          {open ? t("Ocultar") : t("Leer")}
        </button>
      </div>
      {open ? (
        <>
          {one.parts.map(({ id, lines }) => (
            <div key={id}>
              <h4 className="text-sm font-medium">{t(FOREIGN_PARTS[id] ?? id)}</h4>
              <ul className="divide-y divide-line text-sm">
                {lines.map((line, at) => (
                  <li key={at} className="py-2 [overflow-wrap:anywhere]">
                    <span>{line.text}</span>
                    {line.when ? (
                      <span className="text-xs text-muted"> · {whenOf(line.when)}</span>
                    ) : null}
                    {line.more.map((more, index) => (
                      <span
                        key={index}
                        className={`block text-xs whitespace-pre-wrap ${line.care && index === 0 ? "text-danger" : "text-muted"}`}
                      >
                        {t(more)}
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {one.unread.length ? (
            <p className="text-sm text-danger">
              {t("El archivo trae más cosas que aquí no se muestran: {0}.", {
                0: one.unread.map(({ kind, count }) => `${kind} (${count})`).join(", "),
              })}
            </p>
          ) : null}
          {fixed ? null : removing ? (
            <>
              <TextArea
                label={t("Por qué no es de este paciente")}
                most={300}
                value={note}
                onChange={setNote}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRemoving(false);
                    setNote("");
                  }}
                  className={PLAIN}
                >
                  {t("Cancelar")}
                </button>
                <button
                  type="button"
                  disabled={doing.busy || !note.trim()}
                  onClick={() =>
                    void doing.run(() =>
                      foreignRemove({ data: { patientId: patient.id, id: one.id, note } }),
                    )
                  }
                  className={PRIMARY}
                >
                  {t("Quitarla")}
                </button>
              </div>
            </>
          ) : (
            <button type="button" onClick={() => setRemoving(true)} className={PLAIN}>
              {t("No es de este paciente")}
            </button>
          )}
          <Problem>{doing.error && t(doing.error)}</Problem>
        </>
      ) : null}
    </section>
  );
}

function Add({
  patient,
  onMark,
  onClose,
}: {
  patient: Patient;
  onMark: Mark;
  onClose: (added: boolean) => void;
}) {
  const [source, setSource] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [doubt, setDoubt] = useState("");
  const [wrong, setWrong] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const doing = useDoing(async () => {});
  useMark("new", Boolean(source || file), onMark);
  const add = async (sure: boolean) => {
    setWrong("");
    if (!source.trim()) return setWrong(t("Escribe de dónde viene."));
    if (!file) return setWrong(t("Elige un archivo."));
    if (file.size > MOST_BYTES) return setWrong(t("El archivo es demasiado grande."));
    const text = await file.text().catch(() => "");
    if (!text) return setWrong(t("No se pudo leer el archivo."));
    const answer = await doing.run(() =>
      foreignAdd({ data: { patientId: patient.id, source, file: text, sure } }),
    );
    setDoubt(answer?.asks ? doubtText(answer.asks) : "");
    if (answer && !answer.asks) onClose(true);
  };
  return (
    <div data-ui="clinic-foreign-add" className="space-y-3 rounded-lg border border-line p-3">
      <TextInput
        label={t("De dónde viene")}
        required
        autoFocus
        most={120}
        value={source}
        onChange={setSource}
        hint={t("El hospital o el sistema que escribió el archivo.")}
      />
      <input
        ref={input}
        type="file"
        aria-label={t("Archivo")}
        accept=".json,application/json,application/fhir+json"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => setFile(event.target.files?.[0] ?? null)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => input.current?.click()} className={PLAIN}>
          {t("Elegir archivo")}
        </button>
        <span className="text-sm text-muted [overflow-wrap:anywhere]">
          {file?.name ?? t("HL7 FHIR R4, en JSON")}
        </span>
      </div>
      <Problem>{wrong || (doing.error && t(doing.error))}</Problem>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onClose(false)} className={PLAIN}>
          {t("Cancelar")}
        </button>
        <button
          type="button"
          disabled={doing.busy}
          onClick={() => void add(false)}
          className={PRIMARY}
        >
          {t("Añadir a su historia")}
        </button>
      </div>
      {doubt ? (
        <Sure
          title={t("¿Seguro que es {0}?", { 0: nameOf(patient) })}
          text={doubt}
          action={t("Sí, es la misma persona")}
          onClose={() => setDoubt("")}
          onYes={() => add(true)}
        />
      ) : null}
    </div>
  );
}
