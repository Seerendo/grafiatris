import { useEffect, useState } from "react";
import { intl, t } from "@/app/i18n";
import { LEVELS } from "@/domain/clinic-emergency";
import type { WaitingRoom as Shown } from "@/server/clinic/emergency-screen";
import { LevelTag } from "./EmergencyParts";
import { lasting } from "./emergency-text";

const EVERY_MS = 10_000;

const Numbers = ({ title, of, big = false }: { title: string; of: number[]; big?: boolean }) => (
  <section className="min-w-0 rounded-xl border border-line bg-surface p-4">
    <h2 className="text-xl font-medium">{title}</h2>
    {of.length ? (
      <ul className="mt-3 flex flex-wrap gap-3">
        {of.map((number) => (
          <li
            key={number}
            className={`rounded-lg bg-elevated px-4 py-2 font-medium tabular-nums ${big ? "text-6xl" : "text-3xl"}`}
          >
            {number}
          </li>
        ))}
      </ul>
    ) : (
      <p className="mt-3 text-lg text-muted">{t("Nadie por ahora.")}</p>
    )}
  </section>
);

/**
 * What hangs in the waiting room: numbers, and how long each colour waits. Its key comes after the
 * `#` of the address, which a browser sends to nobody.
 */
export function WaitingRoom() {
  const [read, setRead] = useState<Shown | null>(null);
  const [problem, setProblem] = useState<"" | "shut" | "away">("");
  const [now, setNow] = useState(0);
  useEffect(() => {
    let on = true;
    const load = async () => {
      const key = window.location.hash.slice(1);
      const answer = await fetch("/api/sala", {
        headers: { authorization: `Bearer ${key}` },
        credentials: "omit",
      }).catch(() => null);
      const body = answer?.ok ? ((await answer.json().catch(() => null)) as Shown | null) : null;
      if (!on) return;
      setNow(Date.now());
      if (body) setRead(body);
      // What is no longer allowed is not left in sight; what failed for a moment is, and is said.
      if (answer?.status === 401) setRead(null);
      setProblem(body ? "" : answer?.status === 401 ? "shut" : "away");
    };
    void load();
    const again = () => void load();
    const timer = window.setInterval(again, EVERY_MS);
    window.addEventListener("hashchange", again);
    return () => {
      on = false;
      window.clearInterval(timer);
      window.removeEventListener("hashchange", again);
    };
  }, []);
  return (
    <main data-ui="waiting-room" className="min-h-dvh space-y-4 bg-bg p-4 text-fg">
      {read ? (
        <>
          <header className="flex flex-wrap items-baseline justify-between gap-x-6">
            <h1 className="font-serif text-3xl [overflow-wrap:anywhere]">
              {read.centre} · {t("Emergencia")}
            </h1>
            <p className="text-2xl tabular-nums">
              {new Date(now).toLocaleTimeString(intl(), { hour: "2-digit", minute: "2-digit" })}
            </p>
          </header>
          <Numbers title={t("Pasan a atención")} of={read.called} big />
          <div className="grid gap-4 md:grid-cols-2">
            <Numbers title={t("Esperan triaje")} of={read.toTriage} />
            <Numbers title={t("Esperan atención")} of={read.toCare} />
          </div>
          <section className="rounded-xl border border-line bg-surface p-4">
            <h2 className="text-xl font-medium">
              {t("Primero se atiende a quien está más grave")}
            </h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              {LEVELS.map((level) => (
                <li key={level} className="space-y-1">
                  <LevelTag level={level} />
                  <p>
                    {read.minutes[level - 1]
                      ? t("Hasta {0}", { 0: lasting(read.minutes[level - 1]! * 60_000) })
                      : t("De inmediato")}
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-lg">
              {t("Si te sientes peor mientras esperas, avisa enseguida.")}
            </p>
          </section>
        </>
      ) : null}
      {problem ? (
        <p role="status" className="text-xl">
          {problem === "shut"
            ? t("Esta pantalla no está abierta. Pide otra dirección a la dirección del centro.")
            : t("Sin conexión: lo que se ve puede no ser lo último.")}
        </p>
      ) : !read ? (
        <p className="text-xl text-muted">{t("Cargando…")}</p>
      ) : null}
    </main>
  );
}
