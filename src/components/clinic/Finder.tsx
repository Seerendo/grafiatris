import { Search, UserPlus } from "lucide-react";
import { useRef, useState } from "react";
import { t } from "@/app/i18n";
import { useCan } from "@/app/permissions";
import { FindWindow } from "@/components/modules/FindWindow";
import { INPUT } from "@/components/modules/fields";
import { Problem } from "@/components/modules/parts";
import { PLAIN } from "@/components/modules/text";
import { NotRead } from "@/components/ui/NotRead";
import type { Patient, PatientOrder } from "@/domain/clinic";
import { PERMISSION } from "@/domain/permissions";
import { PATIENT_COLUMNS, PERSON_COLUMNS } from "./columns";
import { Empty, NoMatch } from "./parts";
import { aboutOf, nameOf, numberText } from "./text";
import { usePatients } from "./use-patients";

/** Enough to tell one from another. */
const SEEN = ["number", "name", "document", "born", "phone"];
const few = (all: typeof PATIENT_COLUMNS) => all.filter(({ id }) => SEEN.includes(id));
const PATIENTS = few(PATIENT_COLUMNS);
const PEOPLE = few(PERSON_COLUMNS);

/** Finds somebody by their name, document or number, or registers whoever is not there. */
export function Finder({
  orgId,
  seen,
  title,
  query,
  onQuery,
  onChoose,
  onNew,
  onClose,
  people = false,
  except,
  error = "",
}: {
  orgId: string;
  seen: number;
  title?: string;
  query: string;
  onQuery: (query: string) => void;
  onChoose: (patient: Patient) => void;
  /** Without it, only who is there. */
  onNew?: () => void;
  onClose: () => void;
  /** Everybody, and not only the patients. */
  people?: boolean;
  /** Whoever is not to be chosen. */
  except?: string;
  error?: string;
}) {
  const enrols = useCan(PERMISSION.clinicEnrol);
  const [order, setOrder] = useState<PatientOrder>("-updated");
  const [page, setPage] = useState(0);
  const { found, late, failed, retry } = usePatients(orgId, { query, order, page, people }, seen);
  const shown = found?.patients.filter((one) => one.id !== except) ?? null;
  const write = (text: string) => {
    onQuery(text);
    setPage(0);
  };
  const what = people ? t("Buscar persona") : t("Buscar paciente");
  return (
    <FindWindow
      name="clinic-finder"
      title={title ?? what}
      placeholder={what}
      query={query}
      onQuery={write}
      columns={people ? PEOPLE : PATIENTS}
      rows={shown}
      late={late}
      keyOf={({ id }) => id}
      nameOf={nameOf}
      order={order}
      onOrder={(next) => {
        setOrder(next as PatientOrder);
        setPage(0);
      }}
      page={page}
      more={found?.more}
      onPage={setPage}
      onChoose={onChoose}
      onClose={onClose}
      note={error ? <Problem>{error}</Problem> : null}
      tools={
        enrols && onNew ? (
          <button type="button" onClick={onNew} className={PLAIN}>
            <UserPlus className="size-4" aria-hidden="true" />
            {people ? t("Nueva persona") : t("Nuevo paciente")}
          </button>
        ) : null
      }
      instead={
        failed ? (
          <NotRead onRetry={retry} />
        ) : !shown || shown.length ? undefined : query.trim() ? (
          <NoMatch
            text={
              people
                ? t("Nadie coincide con la búsqueda.")
                : t("Ningún paciente coincide con la búsqueda.")
            }
            onClear={() => write("")}
          />
        ) : (
          <Empty text={people ? t("Todavía no hay personas.") : t("Todavía no hay pacientes.")} />
        )
      }
    />
  );
}

/**
 * Whose something is, in a form: one line, which opens the search over it. What was looked for is
 * there the next time, as when somebody comes back without registering anybody.
 */
export function PatientField({
  orgId,
  seen,
  patient,
  starts = false,
  onChoose,
  onNew,
  onOpen,
  onClear,
}: {
  orgId: string;
  seen: number;
  patient: Patient | null;
  /** Begins by looking for them: there is nothing else to do first. */
  starts?: boolean;
  onChoose: (patient: Patient) => void;
  /** Without it, only who is there. */
  onNew?: () => void;
  onOpen?: (id: string) => void;
  onClear?: () => void;
}) {
  const enrols = useCan(PERMISSION.clinicEnrol);
  const [open, setOpen] = useState(starts && !patient);
  const [query, setQuery] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const shut = () => {
    setOpen(false);
    // Whoever uses the keyboard goes on from here, unless they were taken somewhere else.
    requestAnimationFrame(() => {
      const now = document.activeElement;
      if (!now || now === document.body) box.current?.querySelector("button")?.focus();
    });
  };
  const register = onNew
    ? () => {
        setOpen(false);
        onNew();
      }
    : undefined;
  return (
    <div ref={box}>
      {patient ? (
        <Chosen
          patient={patient}
          onOpen={onOpen && (() => onOpen(patient.id))}
          onChange={() => setOpen(true)}
          onClear={onClear}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-haspopup="dialog"
            data-ui="clinic-find"
            onClick={() => setOpen(true)}
            className={`${INPUT} flex w-auto min-w-48 flex-1 items-center gap-3 text-left text-sm hover:border-accent`}
          >
            <Search className="size-4 shrink-0 text-faint" aria-hidden="true" />
            <span className="text-muted">{t("Buscar paciente")}</span>
          </button>
          {enrols && register ? (
            <button type="button" onClick={register} className={PLAIN}>
              <UserPlus className="size-4" aria-hidden="true" />
              {t("Nuevo paciente")}
            </button>
          ) : null}
        </div>
      )}
      {open ? (
        <Finder
          orgId={orgId}
          seen={seen}
          query={query}
          onQuery={setQuery}
          onChoose={(one) => {
            shut();
            onChoose(one);
          }}
          onNew={register}
          onClose={shut}
        />
      ) : null}
    </div>
  );
}

/** The one that was chosen. */
export function Chosen({
  patient,
  onOpen,
  onChange,
  onClear,
}: {
  patient: Patient;
  onOpen?: () => void;
  onChange?: () => void;
  /** Nobody again. */
  onClear?: () => void;
}) {
  return (
    <div data-ui="clinic-chosen" className="flex flex-wrap items-center gap-3">
      <p className="min-w-48 flex-1 text-sm">
        <span className="block font-medium [overflow-wrap:anywhere]">{nameOf(patient)}</span>
        <span className="text-xs text-muted">
          {numberText(patient)} · {aboutOf(patient)}
        </span>
      </p>
      {onOpen ? (
        <button type="button" onClick={onOpen} className={PLAIN}>
          {t("Ver ficha")}
        </button>
      ) : null}
      {onChange ? (
        <button type="button" onClick={onChange} className={PLAIN}>
          {t("Cambiar")}
        </button>
      ) : null}
      {onClear ? (
        <button type="button" onClick={onClear} className={PLAIN}>
          {t("Quitar")}
        </button>
      ) : null}
    </div>
  );
}
