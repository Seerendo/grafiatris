import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { t } from "@/app/i18n";
import { Modal } from "@/components/ui/Modal";
import { Pager } from "@/components/ui/Pager";
import { SearchField } from "@/components/ui/SearchField";
import { DataTable } from "./DataTable";
import { PLAIN, PRIMARY } from "./text";
import type { Column } from "./use-columns";

/**
 * Looks for one of many, over what asks for it: the form behind stays as it was and as long as it
 * was, however many there are (docs/DESIGN.md). A click looks at one; a double click, Enter or the
 * button takes it.
 */
export function FindWindow<Row>({
  name,
  title,
  placeholder,
  query,
  onQuery,
  columns,
  rows,
  late = false,
  keyOf,
  nameOf,
  order,
  onOrder,
  page = 0,
  more = false,
  onPage,
  tools,
  note,
  instead,
  onChoose,
  onClose,
}: {
  /** The `data-ui` of its table. */
  name: string;
  title: string;
  placeholder: string;
  query: string;
  onQuery: (query: string) => void;
  columns: readonly Column<Row>[];
  /** Null while they come. */
  rows: readonly Row[] | null;
  /** They are those of what was written before. */
  late?: boolean;
  keyOf: (row: Row) => string;
  nameOf: (row: Row) => string;
  order?: string;
  onOrder?: (order: string) => void;
  page?: number;
  more?: boolean;
  onPage?: (page: number) => void;
  /** Next to what is written. */
  tools?: ReactNode;
  /** Said under it. */
  note?: ReactNode;
  /** In the place of the table: there is none, or they could not be read. */
  instead?: ReactNode;
  onChoose: (row: Row) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const one = late ? undefined : rows?.find((row) => keyOf(row) === picked);
  useEffect(() => {
    // On a phone its keyboard would cover what there is to choose from.
    if (!window.matchMedia("(pointer: coarse)").matches)
      box.current?.querySelector<HTMLElement>('input[type="search"]')?.focus();
  }, []);
  const keys = (event: KeyboardEvent) => {
    if (!(event.target instanceof HTMLInputElement)) return;
    if (event.key !== "Enter" && event.key !== "ArrowDown") return;
    // What was found is looked at before it is taken.
    event.preventDefault();
    if (!late) box.current?.querySelector<HTMLElement>("tbody tr")?.focus();
  };
  return (
    <Modal title={title} wide fills closable onClose={onClose}>
      <div
        ref={box}
        data-finds
        data-ui="find-window"
        onKeyDown={keys}
        className="@container flex h-full flex-col gap-3 low:scroll-pb-14 low:overflow-y-auto"
      >
        <div className="flex shrink-0 flex-wrap gap-2">
          <SearchField
            value={query}
            onChange={onQuery}
            placeholder={placeholder}
            className="h-11 min-w-48 flex-1"
          />
          {tools}
        </div>
        {note}
        <div
          aria-busy={late}
          className={`min-h-0 flex-1 overflow-y-auto rounded-md border border-line low:flex-none ${late ? "opacity-60" : ""}`}
        >
          {instead ??
            (rows ? (
              <DataTable
                name={name}
                label={title}
                columns={columns}
                rows={rows}
                keyOf={keyOf}
                chosen={picked}
                onChoose={setPicked}
                onOpen={(row) => {
                  if (!late) onChoose(row);
                }}
                order={order}
                onOrder={onOrder}
              />
            ) : (
              <p className="p-4 text-sm text-muted">{t("Cargando…")}</p>
            ))}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 bg-surface low:sticky low:bottom-0 low:z-20">
          <p className="min-w-40 flex-1 truncate text-sm low:hidden">
            {one ? nameOf(one) : <span className="text-muted">{t("Elige uno de la lista.")}</span>}
          </p>
          {onPage ? <Pager page={page} more={more} onPage={onPage} /> : null}
          <button type="button" onClick={onClose} className={PLAIN}>
            {t("Cancelar")}
          </button>
          <button
            type="button"
            disabled={!one}
            onClick={() => one && onChoose(one)}
            className={PRIMARY}
          >
            {t("Elegir")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
