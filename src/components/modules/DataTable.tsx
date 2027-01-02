import { ArrowDown, ArrowUp, Columns3 } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { t } from "@/app/i18n";
import { Modal } from "@/components/ui/Modal";
import { PLAIN } from "./text";
import type { Column, useColumns } from "./use-columns";

/** What a row is about: on a phone, where each row is a card, it is its title. */
const TITLES = ["name", "patient"];

/** The button that opens the choice of columns. */
export function ColumnsButton<Row>({
  columns,
  chosen,
}: {
  columns: readonly Column<Row>[];
  chosen: ReturnType<typeof useColumns<Row>>;
}) {
  const [open, setOpen] = useState(false);
  const { ids, choose, reset } = chosen;
  const rest = columns.filter((one) => !ids.includes(one.id)).map((one) => one.id);
  const move = (at: number, by: number) => {
    const next = [...ids];
    [next[at], next[at + by]] = [next[at + by]!, next[at]!];
    choose(next);
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={PLAIN}>
        <Columns3 className="size-4" aria-hidden="true" />
        <span className="@max-3xl:sr-only">{t("Columnas")}</span>
      </button>
      {open ? (
        <Modal
          title={t("Columnas")}
          closable
          onClose={() => setOpen(false)}
          footer={
            <div className="flex justify-between gap-2">
              <button type="button" onClick={reset} className={PLAIN}>
                {t("Restablecer")}
              </button>
              <button type="button" onClick={() => setOpen(false)} className={PLAIN}>
                {t("Listo")}
              </button>
            </div>
          }
        >
          <ul data-ui="table-columns">
            {[...ids, ...rest].map((id, at) => {
              const name = t(columns.find((one) => one.id === id)!.name);
              const on = at < ids.length;
              return (
                <li key={id} className="flex min-h-11 items-center gap-1 text-sm">
                  <label className="flex min-h-11 min-w-0 flex-1 items-center gap-3">
                    <input
                      type="checkbox"
                      checked={on}
                      // One stays: a table with none says nothing.
                      disabled={on && ids.length === 1}
                      onChange={() => choose(on ? ids.filter((one) => one !== id) : [...ids, id])}
                    />
                    <span className="truncate">{name}</span>
                  </label>
                  {on
                    ? (
                        [
                          [t("Subir {0}", { 0: name }), -1, at === 0, ArrowUp],
                          [t("Bajar {0}", { 0: name }), 1, at === ids.length - 1, ArrowDown],
                        ] as const
                      ).map(([label, by, last, Icon]) => (
                        <button
                          key={by}
                          type="button"
                          aria-label={label}
                          title={label}
                          disabled={last}
                          onClick={() => move(at, by)}
                          className="grid size-11 place-items-center rounded-md text-muted hover:bg-elevated hover:text-fg disabled:opacity-30"
                        >
                          <Icon className="size-4" aria-hidden="true" />
                        </button>
                      ))
                    : null}
                </li>
              );
            })}
          </ul>
        </Modal>
      ) : null}
    </>
  );
}

/**
 * Rows of a module. A click chooses one, and what is done with it is in a bar outside: there are no
 * buttons in the table. A double click or Enter opens it, the arrows go from one to the next, and
 * Escape lets it go. Tab stops once in the rows, in the one that is chosen: from it the next stop is
 * out of them, so what is done is done with that one. In a narrow window each row is a card, with the name of each column beside
 * what it says, and nothing is cut on the right.
 */
export function DataTable<Row>({
  name,
  label,
  columns,
  rows,
  late = false,
  keyOf,
  chosen,
  onChoose,
  onOpen,
  closed,
  order,
  onOrder,
}: {
  name: string;
  label: string;
  columns: readonly Column<Row>[];
  rows: readonly Row[];
  /** They are of what was asked before: seen until those of now come, and nothing is done with them. */
  late?: boolean;
  keyOf: (row: Row) => string;
  /** The key of the one that is chosen, or "": what is done with it is outside the table. */
  chosen: string;
  onChoose: (key: string) => void;
  onOpen: (row: Row) => void;
  /** One that whoever looks may not open. */
  closed?: (row: Row) => boolean;
  order?: string;
  onOrder?: (order: string) => void;
}) {
  const keys = (event: KeyboardEvent<HTMLTableRowElement>, row: Row) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter") onOpen(row);
    else if (event.key === "Escape" && chosen) onChoose("");
    else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      const { nextElementSibling, previousElementSibling } = event.currentTarget;
      const next = event.key === "ArrowDown" ? nextElementSibling : previousElementSibling;
      if (next instanceof HTMLElement) next.focus();
    } else return;
    event.preventDefault();
  };
  const [last, setLast] = useState("");
  const has = (key: string) => rows.some((row) => keyOf(row) === key);
  /** The only row where Tab stops: the one that is chosen, or the last where the keyboard was. */
  const stop = has(chosen) ? chosen : has(last) ? last : rows[0] && keyOf(rows[0]);
  const cell = "border-b border-line px-4 py-2 text-left align-middle";
  return (
    <div className="h-full overflow-auto low:h-auto">
      <table
        data-ui={name}
        // Drawn as cards it is still a table for whoever hears it.
        role="table"
        aria-label={label}
        aria-busy={late}
        className="w-full touch-manipulation border-separate border-spacing-0 text-sm @max-3xl:block"
      >
        <thead
          role="rowgroup"
          className={`@max-3xl:sticky @max-3xl:top-0 @max-3xl:z-10 @max-3xl:block @max-3xl:border-b @max-3xl:border-line @max-3xl:bg-surface ${columns.some(({ sorts }) => sorts && onOrder) ? "" : "@max-3xl:sr-only"}`}
        >
          <tr
            role="row"
            className="@max-3xl:flex @max-3xl:gap-5 @max-3xl:overflow-x-auto @max-3xl:px-4"
          >
            {columns.map(({ id, name, sorts }) => {
              const at = sorts && order ? sorts.indexOf(order) : -1;
              const up = at >= 0 && !sorts![at]!.startsWith("-");
              return (
                <th
                  key={id}
                  scope="col"
                  role="columnheader"
                  aria-sort={at < 0 ? undefined : up ? "ascending" : "descending"}
                  className={`${cell} sticky top-0 z-10 bg-surface text-xs font-medium whitespace-nowrap text-muted @max-3xl:static @max-3xl:border-0 @max-3xl:p-0 ${sorts && onOrder ? "" : "@max-3xl:sr-only"}`}
                >
                  {sorts && onOrder ? (
                    <button
                      type="button"
                      onClick={() => onOrder(sorts[at === 0 ? 1 : 0])}
                      className="inline-flex min-h-8 items-center gap-1 hover:text-fg @max-3xl:min-h-11"
                    >
                      {t(name)}
                      {at < 0 ? null : up ? (
                        <ArrowUp className="size-3" aria-hidden="true" />
                      ) : (
                        <ArrowDown className="size-3" aria-hidden="true" />
                      )}
                    </button>
                  ) : (
                    t(name)
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody
          role="rowgroup"
          inert={late}
          className={`@max-3xl:block ${late ? "opacity-50" : ""}`}
        >
          {rows.map((row) => {
            const key = keyOf(row);
            return (
              <tr
                key={key}
                role="row"
                tabIndex={key === stop ? 0 : -1}
                data-row={key}
                data-closed={closed?.(row) ? "" : undefined}
                aria-selected={chosen === key}
                onFocus={(event) => {
                  setLast(key);
                  // Coming back to it from outside does not choose again what was let go.
                  if (event.currentTarget.matches(":focus-visible")) onChoose(key);
                }}
                onClick={() => onChoose(key)}
                onDoubleClick={() => {
                  window.getSelection()?.removeAllRanges();
                  onOpen(row);
                }}
                onKeyDown={(event) => keys(event, row)}
                className="cursor-default outline-none hover:bg-elevated/60 focus-visible:shadow-[inset_2px_0_0_var(--color-accent)] aria-selected:bg-accent/10 @max-3xl:flex @max-3xl:flex-col @max-3xl:gap-1 @max-3xl:border-b @max-3xl:border-line @max-3xl:px-4 @max-3xl:py-3"
              >
                {columns.map(({ id, name, cell: draw, long }) => {
                  const value = draw(row);
                  const title = TITLES.includes(id);
                  return (
                    <td
                      key={id}
                      role="cell"
                      title={long && typeof value === "string" ? value : undefined}
                      className={`${cell} ${long ? "max-w-80 truncate" : "whitespace-nowrap"} @max-3xl:max-w-none @max-3xl:gap-3 @max-3xl:border-0 @max-3xl:p-0 @max-3xl:whitespace-normal ${title ? "@max-3xl:order-first @max-3xl:font-medium" : ""} ${value ? "@max-3xl:flex" : "@max-3xl:hidden"}`}
                    >
                      {title ? null : (
                        <span
                          aria-hidden="true"
                          className="hidden w-28 shrink-0 text-muted @max-3xl:inline"
                        >
                          {t(name)}
                        </span>
                      )}
                      <span
                        className={`@max-3xl:min-w-0 @max-3xl:flex-1 @max-3xl:[overflow-wrap:anywhere] ${long ? "@max-3xl:line-clamp-3" : ""}`}
                      >
                        {value}
                      </span>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
