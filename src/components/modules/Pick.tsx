import { Check, ChevronDown, Plus, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { t } from "@/app/i18n";
import { usePlacement } from "@/components/ui/use-placement";
import { foldText } from "@/domain/search-text";
import { INPUT, Labeled } from "./fields";
import { FindWindow } from "./FindWindow";
import type { Column } from "./use-columns";

export type Choice = { id: string; name: string; hint?: string };
/** With more than these, they may be looked for in a window too. */
const FEW = 10;
/** What is looked for in the server comes until these. */
const MOST = 100;
const COLUMNS: Column<Choice>[] = [{ id: "name", name: "Nombre", cell: (one) => one.name }];
const HINTED: Column<Choice>[] = [
  ...COLUMNS,
  { id: "hint", name: "Detalle", cell: (one) => one.hint ?? "" },
];

/**
 * One of a list, found by writing part of it. Whoever may make another does so right there, and it
 * is chosen: what was being written in the form stays. Escape closes only the list. When there are
 * many, F2 or the last line looks for it in a window over the form.
 */
export function Pick({
  label,
  choices,
  value,
  onChange,
  none,
  onMake,
  onSearch,
  empty,
  required,
  error,
  hint,
  disabled,
}: {
  label: string;
  /** Null while they come. */
  choices: readonly Choice[] | null;
  /** Its id, or "" for none. */
  value: string;
  onChange: (id: string) => void;
  /** What having none is called, where it may be. */
  none?: string;
  /** Makes one called that and gives its id, or says why not. */
  onMake?: (name: string) => Promise<{ id: string } | { error: string }>;
  /** Of a list too long to come whole: what is written, and `choices` are what was found with it. */
  onSearch?: (text: string) => void;
  /** Said when there is nothing to choose from. */
  empty?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  /** Enter was pressed before there was anything to choose from. */
  const [waits, setWaits] = useState(false);
  /** What is written in the window, while it is open. */
  const [finding, setFinding] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const list = useId();
  const style = usePlacement(() => box.current, panel, open, 320);
  const many = Boolean(onSearch) || (choices?.length ?? 0) > FEW;
  const chosen = choices?.find((one) => one.id === value);
  const wanted = foldText(text.trim());
  const shown = (choices ?? []).filter(
    (one) => onSearch || foldText(`${one.name} ${one.hint ?? ""}`).includes(wanted),
  );
  // Until they come nobody knows whether it is there already.
  const makes =
    onMake && choices && wanted && !choices.some((one) => foldText(one.name) === wanted)
      ? text.trim()
      : "";
  const count = shown.length + (makes ? 1 : 0);
  const active = Math.min(at, count - 1);
  useEffect(() => {
    panel.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, open]);
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !box.current?.contains(target)) shut();
    };
    window.addEventListener("mousedown", away);
    return () => window.removeEventListener("mousedown", away);
  }, [open]);

  const begin = () => {
    if (open || disabled) return;
    setText("");
    onSearch?.("");
    setFailed("");
    setAt(
      Math.max(
        0,
        (choices ?? []).findIndex((one) => one.id === value),
      ),
    );
    setOpen(true);
  };
  const shut = () => {
    setOpen(false);
    setWaits(false);
    setText("");
  };
  const find = () => {
    if (!open) onSearch?.("");
    setFinding(open ? text : "");
    shut();
  };
  const choose = (id: string) => {
    onChange(id);
    shut();
    // Making one takes a while: whoever is already somewhere else stays there.
    const now = document.activeElement;
    if (!now || now === document.body || box.current?.contains(now)) input.current?.focus();
  };
  const take = async (index: number) => {
    const one = shown[index];
    if (one) return choose(one.id);
    if (!makes || !onMake || busy) return;
    setBusy(true);
    const made = await onMake(makes);
    setBusy(false);
    if ("id" in made) choose(made.id);
    else setFailed(made.error);
  };
  // What was asked for is taken as soon as it comes; making one is asked for again.
  const comes = waits && choices !== null;
  useEffect(() => {
    if (!comes) return;
    setWaits(false);
    if (wanted && shown[0]) choose(shown[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comes]);
  const keys = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) begin();
      else setAt(Math.max(0, Math.min(count - 1, active + (event.key === "ArrowDown" ? 1 : -1))));
    } else if (event.key === "Enter") {
      // It never sends the form.
      event.preventDefault();
      if (open && !choices) setWaits(true);
      else if (open) void take(active);
      else begin();
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      event.nativeEvent.stopImmediatePropagation();
      shut();
    } else if (event.key === "F2" && many) {
      event.preventDefault();
      find();
    } else if (event.key === "Tab") shut();
  };
  return (
    <Labeled label={label} required={required} error={error} hint={hint}>
      {(names) => (
        <div ref={box} className="relative">
          <input
            ref={input}
            {...names}
            role="combobox"
            aria-expanded={open}
            aria-controls={list}
            aria-activedescendant={open && count ? `${list}-${active}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            disabled={disabled}
            value={open ? text : (chosen?.name ?? "")}
            title={chosen?.name}
            placeholder={open ? (chosen?.name ?? t("Buscar…")) : (none ?? t("Elegir…"))}
            onChange={(event) => {
              if (!open) begin();
              setText(event.target.value);
              onSearch?.(event.target.value);
              setAt(0);
              setWaits(false);
              setFailed("");
            }}
            onClick={begin}
            onKeyDown={keys}
            className={`${INPUT} truncate pr-16`}
          />
          {value && none && !disabled ? (
            <button
              type="button"
              tabIndex={-1}
              aria-label={t("Quitar {0}", { 0: label })}
              title={t("Quitar")}
              onClick={() => choose("")}
              className="absolute top-1/2 right-9 grid size-7 -translate-y-1/2 place-items-center text-faint hover:text-fg"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-faint"
          />
          {open
            ? createPortal(
                <div
                  ref={panel}
                  data-ui="pick"
                  style={{ ...style, width: box.current?.offsetWidth }}
                  className="fixed z-50 min-w-56 overflow-y-auto rounded-lg border border-line bg-surface p-1 text-sm shadow-2xl"
                >
                  <ul id={list} role="listbox" aria-label={label}>
                    {shown.map((one, index) => (
                      <li
                        key={one.id}
                        id={`${list}-${index}`}
                        role="option"
                        aria-selected={one.id === value}
                        data-active={index === active}
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseMove={() => setAt(index)}
                        onClick={() => void take(index)}
                        className="flex min-h-11 cursor-pointer items-center gap-2 rounded px-3 py-1.5 data-[active=true]:bg-elevated"
                      >
                        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                          {one.name}
                          {one.hint ? (
                            <span className="ml-2 text-xs text-muted">{one.hint}</span>
                          ) : null}
                        </span>
                        {one.id === value ? (
                          <Check className="size-4 shrink-0 text-accent" aria-hidden="true" />
                        ) : null}
                      </li>
                    ))}
                    {makes ? (
                      <li
                        id={`${list}-${shown.length}`}
                        role="option"
                        aria-selected={false}
                        data-active={active === shown.length}
                        onMouseDown={(event) => event.preventDefault()}
                        onMouseMove={() => setAt(shown.length)}
                        onClick={() => void take(shown.length)}
                        className="flex min-h-11 cursor-pointer items-center gap-2 rounded px-3 py-1.5 text-accent data-[active=true]:bg-elevated"
                      >
                        <Plus className="size-4 shrink-0" aria-hidden="true" />
                        <span className="min-w-0 [overflow-wrap:anywhere]">
                          {t("Crear «{0}»", { 0: makes })}
                        </span>
                      </li>
                    ) : null}
                  </ul>
                  {failed ? (
                    <p role="alert" className="px-3 py-2 text-danger">
                      {failed}
                    </p>
                  ) : count ? null : (
                    <p className="px-3 py-2 text-muted">
                      {choices ? (empty ?? t("No hay ninguno.")) : t("Cargando…")}
                    </p>
                  )}
                  {many ? (
                    <button
                      type="button"
                      tabIndex={-1}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={find}
                      className="sticky -bottom-1 -mx-1 -mb-1 flex min-h-11 w-[calc(100%+0.5rem)] items-center gap-2 border-t border-line bg-surface px-4 py-1.5 text-left text-accent hover:bg-elevated"
                    >
                      <Search className="size-4 shrink-0" aria-hidden="true" />
                      {t("Buscar en una ventana")}
                    </button>
                  ) : null}
                </div>,
                document.body,
              )
            : null}
          {finding === null ? null : (
            <Finding
              label={label}
              choices={choices}
              query={finding}
              searched={Boolean(onSearch)}
              empty={empty}
              onQuery={(next) => {
                setFinding(next);
                onSearch?.(next);
              }}
              onChoose={(id) => {
                setFinding(null);
                choose(id);
              }}
              onClose={() => {
                setFinding(null);
                onSearch?.("");
              }}
            />
          )}
        </div>
      )}
    </Labeled>
  );
}

/** All of them in a window, with what tells one from another beside it. */
function Finding({
  label,
  choices,
  query,
  searched,
  empty,
  onQuery,
  onChoose,
  onClose,
}: {
  label: string;
  choices: readonly Choice[] | null;
  query: string;
  /** They come already looked for. */
  searched: boolean;
  empty?: string;
  onQuery: (query: string) => void;
  onChoose: (id: string) => void;
  onClose: () => void;
}) {
  const wanted = foldText(query.trim());
  const shown =
    choices?.filter(
      (one) => searched || foldText(`${one.name} ${one.hint ?? ""}`).includes(wanted),
    ) ?? null;
  return (
    <FindWindow
      name="pick-window"
      title={label}
      placeholder={t("Buscar…")}
      query={query}
      onQuery={onQuery}
      columns={shown?.some(({ hint }) => hint) ? HINTED : COLUMNS}
      rows={shown}
      keyOf={({ id }) => id}
      nameOf={({ name }) => name}
      note={
        searched && (shown?.length ?? 0) >= MOST ? (
          <p className="text-sm text-muted">
            {t("Hay más de {0}: escribe más para encontrarlo.", { 0: MOST })}
          </p>
        ) : null
      }
      instead={
        shown && !shown.length ? (
          <p role="status" className="p-4 text-sm text-muted">
            {empty ?? t("No hay ninguno.")}
          </p>
        ) : undefined
      }
      onChoose={({ id }) => onChoose(id)}
      onClose={onClose}
    />
  );
}
