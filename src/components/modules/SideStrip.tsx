import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type HTMLAttributes } from "react";

/** Where a strip wider than its place is; null while all of it fits. */
type Ends = { start: boolean; end: boolean } | null;

/**
 * One line that may be wider than its place. Then it has a button on each side to go to the rest,
 * and no bar of the browser. What is selected in it is brought into sight.
 */
export function SideStrip({
  back,
  on,
  selected = "",
  ...inner
}: HTMLAttributes<HTMLDivElement> & {
  /** What the button of each side is called. */
  back: string;
  on: string;
  /** Another one: it is looked for again. */
  selected?: string;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState<Ends>(null);
  const look = () => {
    const [all, seen, whole] = [outer.current, strip.current, line.current];
    // Not in sight, as when another tab of the window is: nothing to measure.
    if (!all?.clientWidth || !seen || !whole) return;
    // Against the whole place, and not what the buttons leave: they would come and go.
    const next =
      whole.offsetWidth > all.clientWidth
        ? {
            start: seen.scrollLeft <= 1,
            end: seen.scrollLeft + seen.clientWidth >= seen.scrollWidth - 1,
          }
        : null;
    setEnds((now) => (now?.start === next?.start && now?.end === next?.end ? now : next));
  };
  /** The selected one to the middle, moving nothing but the strip. */
  const reveal = () => {
    const seen = strip.current;
    const one = seen?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!seen || !one) return;
    const [box, own] = [seen.getBoundingClientRect(), one.getBoundingClientRect()];
    seen.scrollLeft += own.left + own.width / 2 - (box.left + box.width / 2);
  };
  useEffect(() => {
    const observer = new ResizeObserver(() => {
      look();
      reveal();
    });
    for (const one of [outer, strip, line]) if (one.current) observer.observe(one.current);
    return () => observer.disconnect();
  }, []);
  // Also when the page chooses it, to show what is missing.
  useEffect(reveal, [selected]);
  /** To the next one that is not whole, so that none is passed over without being seen. */
  const go = (way: -1 | 1) => {
    const seen = strip.current;
    if (!seen) return;
    const box = seen.getBoundingClientRect();
    const all = [...seen.querySelectorAll("button, a, [role=tab]")]
      .map((one) => one.getBoundingClientRect())
      .filter(({ width }) => width > 0);
    const cut =
      way > 0
        ? all.find(({ right }) => right > box.right + 1)
        : all.filter(({ left }) => left < box.left - 1).at(-1);
    const wanted = cut ? (way > 0 ? cut.left - box.left - 8 : box.right - cut.right - 8) : 0;
    // None, or one wider than the strip.
    const far = wanted > 1 ? wanted : seen.clientWidth * 0.75;
    seen.scrollBy({ left: way * far, behavior: "smooth" });
  };
  const side = (way: -1 | 1, done: boolean) => {
    const Icon = way < 0 ? ChevronLeft : ChevronRight;
    const text = way < 0 ? back : on;
    return (
      <button
        type="button"
        // The keyboard goes through what is in it, and it follows.
        tabIndex={-1}
        data-menu-skip
        aria-label={text}
        title={text}
        disabled={done}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => go(way)}
        className={`grid min-h-11 w-11 shrink-0 place-items-center rounded-none! border-line text-accent hover:bg-elevated disabled:text-faint disabled:opacity-40 ${way < 0 ? "border-r" : "border-l"}`}
      >
        <Icon className="size-5" aria-hidden="true" />
      </button>
    );
  };
  return (
    <div ref={outer} className="flex min-w-0 flex-1 overflow-hidden">
      {ends ? side(-1, ends.start) : null}
      <div
        ref={strip}
        onScroll={look}
        // One that was selected already may have been left out of sight.
        onClick={(event) => {
          if ((event.target as HTMLElement).closest('[aria-selected="true"]')) reveal();
        }}
        // The browser leaves as it is one that is seen in part. Not under the pointer: it would move.
        onFocus={({ currentTarget: seen, target }) => {
          if (!target.matches(":focus-visible")) return;
          const [box, own] = [seen.getBoundingClientRect(), target.getBoundingClientRect()];
          if (own.left < box.left) seen.scrollLeft -= box.left - own.left + 8;
          else if (own.right > box.right) seen.scrollLeft += own.right - box.right + 8;
        }}
        className="min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto [&::-webkit-scrollbar]:hidden"
      >
        <div ref={line} {...inner} />
      </div>
      {ends ? side(1, ends.end) : null}
    </div>
  );
}
