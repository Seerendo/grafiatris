import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { t } from "@/app/i18n";
import { readMe } from "@/app/me";
import { Said } from "@/components/modules/ListPage";
import { Problem } from "@/components/modules/parts";

type Answer<Output> = ({ ok: true } & Output) | { ok: false; error: string };

/** What is read from the server, and read again when it changes or is asked for (`seen`). */
export function useRead<Output extends object>(read: () => Promise<Answer<Output>>, seen: number) {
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
  useEffect(() => void again(), [again, seen]);
  return { said, error, again };
}

/** A log, the last of it first: `more` brings what is before, while there is any. */
export function useLog<Output extends { more: boolean }, Row extends { seq: number }>(
  read: (before?: number) => Promise<Answer<Output>>,
  rowsOf: (answer: Output) => readonly Row[],
  seen: number,
) {
  const { said, error } = useRead(() => read(), seen);
  const [older, setOlder] = useState<{ of: Output; rows: Row[]; more: boolean } | null>(null);
  const [failed, setFailed] = useState("");
  const next = older?.of === said ? older : null;
  const rows = said ? [...rowsOf(said), ...(next?.rows ?? [])] : [];
  const more = async () => {
    const answer = await read(rows.at(-1)?.seq).catch(() => null);
    setFailed(answer?.ok ? "" : (answer?.error ?? "No se pudo completar."));
    if (answer?.ok && said)
      setOlder({ of: said, rows: [...(next?.rows ?? []), ...rowsOf(answer)], more: answer.more });
  };
  return {
    said,
    rows,
    error: error || failed,
    more: (next?.more ?? said?.more) ? () => void more() : null,
  };
}

/** Does something once at a time, says what went wrong, and then reads again. */
export function useDoing(after: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async <Output extends object>(
    act: () => Promise<Answer<Output>>,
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

/** What went wrong with a list, over it. */
export const Wrong = ({ children }: { children: string }) =>
  children ? (
    <div className="shrink-0 border-b border-line px-4 py-2">
      <Problem>{t(children)}</Problem>
    </div>
  ) : null;

/** Instead of the rows, while there are none. */
export const NoRows = ({ children }: { children: string }) => (
  <Said>
    <p role="status" className="text-sm text-muted">
      {children}
    </p>
  </Said>
);

export const Tag = ({ children, bad = false }: { children: ReactNode; bad?: boolean }) => (
  <span
    className={`rounded border px-1.5 py-0.5 text-xs ${bad ? "border-danger/50 text-danger" : "border-line text-muted"}`}
  >
    {children}
  </span>
);
