import { useState } from "react";
import { t } from "@/app/i18n";
import { NoRows, useDoing, useLog, Wrong } from "@/components/admin/parts";
import { DataTable } from "@/components/modules/DataTable";
import { TextArea } from "@/components/modules/fields";
import { FormPage } from "@/components/modules/FormPage";
import { Bar, ListPage, Nothing } from "@/components/modules/ListPage";
import { Part } from "@/components/modules/parts";
import { useUnsaved } from "@/components/modules/tabs";
import { moment, PLAIN } from "@/components/modules/text";
import type { Column } from "@/components/modules/use-columns";
import { Sure } from "@/components/ui/Sure";
import type { Patient } from "@/domain/clinic";
import { receivedLink, receivedList, receivedRefuse } from "@/server/clinic-exchange.functions";
import type { Received as One } from "@/server/clinic/foreign";
import { Alike } from "./Alike";
import type { InTab } from "./ClinicScreen";
import { Chosen, PatientField } from "./Finder";
import { dayOf, doubtText, nameOf } from "./text";

const calledOf = ({ who }: One) =>
  [who.given, who.family].filter(Boolean).join(" ") || t("Sin identificar");
const papersOf = ({ who }: One) =>
  who.papers.map(({ name, number }) => [name, number].filter(Boolean).join(" ")).join(" · ");
const COLUMNS: Column<One>[] = [
  { id: "who", name: "De quién dice que es", cell: calledOf, long: true },
  { id: "papers", name: "Documentos", cell: papersOf, long: true },
  { id: "born", name: "Nacimiento", cell: (one) => one.who.born && dayOf(one.who.born) },
  { id: "source", name: "Quién lo envió", cell: (one) => one.source, long: true },
  { id: "at", name: "Fecha y hora", cell: (one) => moment(one.at) },
];

/** Records that other systems sent, for who knows the patients to say whose they are. */
export function Received(tab: InTab) {
  const { orgId, seen, onChanged } = tab;
  const { said, rows, error, more } = useLog(
    (before) => receivedList({ data: { orgId, before } }),
    (answer) => answer.received,
    seen,
  );
  const [picked, setPicked] = useState("");
  const [open, setOpen] = useState(false);
  const one = rows.find(({ id }) => id === picked);
  return (
    <>
      {open && one ? (
        <OneReceived
          key={one.id}
          {...tab}
          one={one}
          onBack={() => setOpen(false)}
          onDone={() => {
            setOpen(false);
            setPicked("");
            onChanged();
          }}
        />
      ) : null}
      <div className={open && one ? "hidden" : "h-full"}>
        <ListPage
          tools={
            <p className="text-sm text-muted">
              {t("Historias que enviaron otros sistemas y esperan que alguien diga de quién son.")}
            </p>
          }
          bar={
            <>
              <Wrong>{error}</Wrong>
              <Bar chosen={one && calledOf(one)} onOpen={() => setOpen(true)} />
            </>
          }
          foot={
            more ? (
              <div className="shrink-0 border-t border-line p-2">
                <button type="button" onClick={more} className={PLAIN}>
                  {t("Ver más")}
                </button>
              </div>
            ) : null
          }
        >
          {rows.length ? (
            <DataTable
              name="clinic-received"
              label={t("Recibidos")}
              columns={COLUMNS}
              rows={rows}
              keyOf={({ id }) => id}
              chosen={picked}
              onChoose={setPicked}
              onOpen={({ id }) => {
                setPicked(id);
                setOpen(true);
              }}
            />
          ) : said ? (
            <Nothing
              name="clinic-none-received"
              title={t("No hay historias recibidas por revisar.")}
            >
              {t("Cuando otro sistema envíe una, aparecerá aquí para decir de qué paciente es.")}
            </Nothing>
          ) : (
            <NoRows>{error ? "" : t("Cargando…")}</NoRows>
          )}
        </ListPage>
      </div>
    </>
  );
}

function OneReceived({
  one,
  orgId,
  seen,
  onOpen,
  onTell,
  onBack,
  onDone,
}: InTab & { one: One; onBack: () => void; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [doubt, setDoubt] = useState<{ patient: Patient; text: string } | null>(null);
  const doing = useDoing(async () => {});
  useUnsaved(Boolean(note), onTell);
  const link = async (patient: Patient, sure: boolean) => {
    const answer = await doing.run(() =>
      receivedLink({ data: { orgId, id: one.id, patientId: patient.id, sure } }),
    );
    setDoubt(answer?.asks ? { patient, text: doubtText(answer.asks) } : null);
    if (answer && !answer.asks) onDone();
  };
  const refuse = async () => {
    if (await doing.run(() => receivedRefuse({ data: { orgId, id: one.id, note } }))) onDone();
  };
  const said: [string, string][] = [
    [t("Nombre"), calledOf(one)],
    [t("Documentos"), papersOf(one)],
    [t("Nacimiento"), one.who.born && dayOf(one.who.born)],
    [t("Quién lo envió"), one.source],
    [t("Fecha y hora"), moment(one.at)],
  ];
  return (
    <FormPage
      name="clinic-received-one"
      title={calledOf(one)}
      dirty={Boolean(note)}
      onBack={onBack}
      error={doing.error && t(doing.error)}
    >
      <Part title={t("De quién dice que es")}>
        <dl className="grid gap-x-6 gap-y-3 text-sm @3xl:grid-cols-2">
          {said.map(([name, value]) => (
            <div key={name}>
              <dt className="text-muted">{name}</dt>
              <dd className="[overflow-wrap:anywhere]">{value || "—"}</dd>
            </div>
          ))}
        </dl>
        <p className="text-sm text-muted">
          {t("Lo que dice de su salud solo lo verá el médico que lo atienda.")}
        </p>
      </Part>
      <Part title={t("Pacientes que podrían ser")}>
        {one.candidates.length ? (
          one.candidates.map(({ patient, whys, differences }) => (
            <div key={patient.id} className="space-y-2 border-b border-line pb-3 last:border-0">
              <Chosen patient={patient} onOpen={() => onOpen(patient.id)} />
              <Alike whys={whys} differences={differences} />
              <button
                type="button"
                disabled={doing.busy}
                onClick={() => void link(patient, false)}
                className={PLAIN}
              >
                {t("Es este paciente")}
              </button>
            </div>
          ))
        ) : (
          <p className="text-sm text-muted">{t("Ninguno se le parece.")}</p>
        )}
      </Part>
      <Part title={t("Es otro paciente")}>
        <p className="text-sm text-muted">
          {t("Si todavía no está registrado, regístralo primero en Pacientes.")}
        </p>
        <PatientField
          orgId={orgId}
          seen={seen}
          patient={null}
          onChoose={(patient) => void link(patient, false)}
        />
      </Part>
      <Part title={t("No es de ningún paciente de aquí")}>
        <TextArea label={t("Explicación")} most={300} value={note} onChange={setNote} />
        <button
          type="button"
          disabled={doing.busy || !note.trim()}
          onClick={() => void refuse()}
          className={PLAIN}
        >
          {t("Rechazar y borrar lo que dice")}
        </button>
      </Part>
      {doubt ? (
        <Sure
          title={t("¿Seguro que es {0}?", { 0: nameOf(doubt.patient) })}
          text={doubt.text}
          action={t("Sí, es la misma persona")}
          onClose={() => setDoubt(null)}
          onYes={() => link(doubt.patient, true)}
        />
      ) : null}
    </FormPage>
  );
}
