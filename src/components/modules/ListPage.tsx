import { useEffect, useRef, type ReactNode } from "react";
import { t } from "@/app/i18n";
import { SideStrip } from "./SideStrip";
import { BAR } from "./text";

/**
 * A list of a module: what is done with it on top, and its table on all the rest of the window. On
 * a very low one, such as with the page enlarged, all of it scrolls.
 */
export function ListPage({
  tools,
  bar,
  children,
  foot,
}: {
  /** None for whoever may do nothing there: then there is no strip. */
  tools: ReactNode;
  /** What is done with the one that is chosen. */
  bar?: ReactNode;
  children: ReactNode;
  foot?: ReactNode;
}) {
  return (
    <div data-finds className="flex h-full flex-col low:scroll-pb-16 low:overflow-y-auto">
      {tools ? (
        <div
          data-list-tools
          className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line p-3"
        >
          {tools}
        </div>
      ) : null}
      {bar}
      <div className="min-h-0 flex-1 low:flex-none">{children}</div>
      {foot}
    </div>
  );
}

/** What a list says instead of its rows. */
export const Said = ({ children }: { children: ReactNode }) => (
  <div className="p-4">{children}</div>
);

/** What a list says while it has nothing: that, and what will be there. */
export const Nothing = ({
  name,
  title,
  children,
}: {
  name: string;
  title: string;
  children: ReactNode;
}) => (
  <Said>
    <div role="status" data-ui={name} className="max-w-3xl space-y-1 text-sm">
      <p className="font-medium">{title}</p>
      <p className="text-muted">{children}</p>
    </div>
  </Said>
);

/**
 * What is done with the one that is chosen in a list. It is always there, so the rows do not move
 * under the pointer when one is chosen. In a narrow window it is under the list, at hand, and only
 * while there is one. In a very low one too, in one line that stays in sight.
 */
export function Bar({
  chosen,
  idle,
  onOpen,
  children,
}: {
  /** What the one that is chosen is called. */
  chosen?: string;
  /** What it says while there is none. */
  idle?: string;
  onOpen?: () => void;
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const had = useRef(false);
  useEffect(() => {
    // What was done took it out of the list, with the button that was pressed: on to the next.
    if (had.current && !chosen && document.activeElement === document.body)
      box.current?.parentElement
        ?.querySelector<HTMLElement>("[data-row], [data-appointment], input")
        ?.focus({ preventScroll: true });
    had.current = Boolean(chosen);
    // Under the list, it takes its room from the end of it.
    if (chosen)
      box.current?.parentElement
        ?.querySelector('[data-row][aria-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
  }, [chosen]);
  return (
    <div
      ref={box}
      role="toolbar"
      aria-label={t("Con lo seleccionado")}
      data-ui="module-bar"
      // Without rows there is nothing to choose. With them it is always there, as is their place.
      className={`flex shrink-0 border-b border-line bg-surface [[data-finds]:not(:has([data-row]))_&]:hidden low:sticky low:bottom-0 low:z-20 low:order-last low:border-t low:border-b-0 @max-3xl:order-last @max-3xl:border-t @max-3xl:border-b-0 ${chosen ? "" : "low:hidden @max-3xl:hidden"}`}
    >
      <SideStrip
        back={t("Ver acciones anteriores")}
        on={t("Ver más acciones")}
        className="flex min-h-12 flex-wrap items-center gap-2 px-3 py-1.5 low:w-max low:min-w-full low:flex-nowrap! low:py-1! @max-3xl:py-2 @max-3xl:[&>button]:flex-1 low:[&>button]:flex-none! low:[&>button]:whitespace-nowrap"
      >
        <p
          aria-live="polite"
          title={chosen}
          className={`min-w-32 flex-1 truncate text-sm low:max-w-48 low:flex-none! low:basis-auto! @max-3xl:basis-full ${chosen ? "font-medium" : "text-muted"}`}
        >
          {chosen || idle || t("Nada seleccionado")}
        </p>
        {chosen && onOpen ? (
          <button type="button" onClick={onOpen} className={BAR}>
            {t("Abrir")}
          </button>
        ) : null}
        {chosen ? children : null}
      </SideStrip>
    </div>
  );
}
