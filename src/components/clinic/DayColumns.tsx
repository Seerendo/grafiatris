import { useState, type KeyboardEvent } from "react";
import { intl } from "@/app/i18n";
import { topOf } from "@/domain/clinic-overview";

/**
 * How many there were in each day or month. What is pointed at, touched or reached with the arrows
 * is said over them; all of it is in the table of the page too.
 */
export function DayColumns({
  name,
  values,
  labels,
  ticks,
}: {
  name: string;
  values: readonly number[];
  /** Each one in full, and as it goes under its column. */
  labels: readonly string[];
  ticks: readonly string[];
}) {
  const [at, setAt] = useState<number | null>(null);
  const top = topOf(Math.max(...values));
  const count = values.length;
  const shown = at !== null && at < count ? at : null;
  const marks =
    count < 8 ? values.map((_, index) => index) : [0, Math.floor((count - 1) / 2), count - 1];
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setAt(
      shown === null ? (step > 0 ? 0 : count - 1) : Math.min(count - 1, Math.max(0, shown + step)),
    );
  };
  return (
    <div>
      <p role="status" className="h-5 truncate text-xs text-muted">
        {shown === null ? null : (
          <>
            <span className="font-semibold text-fg">{values[shown]!.toLocaleString(intl())}</span>{" "}
            {labels[shown]}
          </>
        )}
      </p>
      <div className="mt-1 flex gap-2 text-xs text-muted tabular-nums">
        <div
          aria-hidden="true"
          className="flex h-32 flex-col justify-between text-right leading-none"
        >
          {[top, top / 2, 0].map((one) => (
            <span key={one}>{one.toLocaleString(intl())}</span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            role="group"
            aria-label={name}
            tabIndex={0}
            onKeyDown={onKeyDown}
            onBlur={() => setAt(null)}
            onPointerLeave={(event) => {
              // A finger leaves what it touched in sight.
              if (event.pointerType === "mouse") setAt(null);
            }}
            className="relative mt-1.5 flex h-29 border-b border-line"
          >
            {[0, 50].map((place) => (
              <span
                key={place}
                aria-hidden="true"
                style={{ top: `${place}%` }}
                className="absolute inset-x-0 border-t border-line/60"
              />
            ))}
            {values.map((value, index) => (
              <span
                key={labels[index]}
                data-column={value}
                onPointerEnter={() => setAt(index)}
                onPointerDown={() => setAt(index)}
                className="relative flex h-full flex-1 items-end justify-center px-px"
              >
                <span
                  style={{ height: `${(value / top) * 100}%`, minHeight: value ? 2 : 0 }}
                  className={`w-full max-w-6 rounded-t bg-accent ${shown === null || shown === index ? "" : "opacity-50"}`}
                />
              </span>
            ))}
          </div>
          <div aria-hidden="true" className={`mt-1 flex ${count < 8 ? "" : "justify-between"}`}>
            {marks.map((index) => (
              <span key={index} className={count < 8 ? "min-w-0 flex-1 truncate text-center" : ""}>
                {ticks[index]}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
