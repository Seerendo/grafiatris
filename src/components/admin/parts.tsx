import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { t } from "@/app/i18n";
import { readMe } from "@/app/me";
import { useScreenRefresh } from "@/app/screen";
import { Problem } from "@/components/modules/parts";
import { LIST, moment, PLAIN } from "@/components/modules/text";
import type { Event } from "@/server/accounts";

/** What is read from the server, and read again when it changes or is asked for. */
export function useRead<Output extends object>(
  read: () => Promise<({ ok: true } & Output) | { ok: false; error: string }>,
  key: string,
) {
  const [said, setSaid] = useState<Output | null>(null);
  const [error, setError] = useState("");
  const latest = useRef(read);
  useEffect(() => {
    latest.current = read;
  });
  const turn = useRef(0);
  const again = useCallback(async () => {
    const mine = ++turn.current;
    const answer = await latest.current().catch(() => null);
    // An older answer never goes over a newer one.
    if (mine !== turn.current) return;
    setError(answer?.ok ? "" : (answer?.error ?? "No se pudo completar."));
    if (answer?.ok) setSaid(answer);
  }, []);
  useEffect(() => {
    setSaid(null);
    void again();
  }, [again, key]);
  useScreenRefresh(() => void again());
  return { said, error, again };
}

/** Does something once at a time, says what went wrong, and reads again. */
export function useDoing(after: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async <Output extends object>(
    act: () => Promise<({ ok: true } & Output) | { ok: false; error: string }>,
  ): Promise<Output | null> => {
    if (busy) return null;
    setBusy(true);
    const answer = await act().catch(() => null);
    setError(answer?.ok ? "" : (answer?.error ?? "No se pudo completar."));
    await Promise.all([after(), readMe()]);
    setBusy(false);
    return answer?.ok ? answer : null;
  };
  return { busy, error, run };
}

export function Screen({ children }: { children: ReactNode }) {
  return (
    <div className="@container h-full overflow-y-auto">
      <div className="space-y-6 p-4">{children}</div>
    </div>
  );
}

export function Block({
  title,
  error = "",
  children,
}: {
  title: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="space-y-3">
      <h2 className="font-serif text-xl">{title}</h2>
      <Problem>{error ? t(error) : ""}</Problem>
      {children}
    </section>
  );
}

export const Rows = ({ children, name }: { children: ReactNode; name: string }) => (
  <ul data-ui={name} className={LIST}>
    {children}
  </ul>
);
export const Row = ({ children }: { children: ReactNode }) => (
  <li className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-sm">
    {children}
  </li>
);
export const Tag = ({ children, bad = false }: { children: ReactNode; bad?: boolean }) => (
  <span
    className={`rounded border px-1.5 py-0.5 text-xs ${bad ? "border-danger/50 text-danger" : "border-line text-muted"}`}
  >
    {children}
  </span>
);

/** The log, a page at a time. */
export function Activity({
  read,
  about,
}: {
  read: (
    before?: number,
  ) => Promise<{ ok: true; events: Event[]; more: boolean } | { ok: false; error: string }>;
  /** What it is of. */
  about: string;
}) {
  const { said, error } = useRead(() => read(), about);
  const [older, setOlder] = useState<{ of: object; events: Event[]; more: boolean } | null>(null);
  const next = older?.of === said ? older : null;
  const events = [...(said?.events ?? []), ...(next?.events ?? [])];
  const more = async () => {
    const answer = await read(events.at(-1)?.seq).catch(() => null);
    if (answer?.ok && said)
      setOlder({
        of: said,
        events: [...(next?.events ?? []), ...answer.events],
        more: answer.more,
      });
  };
  return (
    <Block title={t("Actividad")} error={error}>
      <Rows name="activity">
        {events.map((one) => (
          <Row key={one.seq}>
            <span className="w-44 shrink-0 text-muted">{moment(Date.parse(one.at))}</span>
            <span className="min-w-40">{one.actor || "—"}</span>
            <Tag bad={one.outcome === "denied"}>{t(one.area)}</Tag>
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{t(one.message)}</span>
          </Row>
        ))}
      </Rows>
      {(next?.more ?? said?.more) ? (
        <button type="button" onClick={() => void more()} className={PLAIN}>
          {t("Ver más")}
        </button>
      ) : null}
    </Block>
  );
}
