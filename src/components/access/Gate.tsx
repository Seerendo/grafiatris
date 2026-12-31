import type { ReactNode } from "react";
import { useMe, useReadMe } from "@/app/me";
import { t } from "@/app/i18n";
import { Mark } from "@/components/brand/Mark";
import { Shell } from "@/components/shell/Shell";
import { Login } from "./Login";
import { NewPassword } from "./NewPassword";
import { useKeptMe } from "./use-kept-me";

/** The door: who is in, and what they are let into. */
export function Gate() {
  useReadMe();
  const me = useMe();
  const kept = useKeptMe(me);
  if (me === undefined)
    return <main aria-busy="true" aria-label={t("Cargando…")} className="h-dvh bg-bg" />;
  if (me?.mustChange)
    return (
      <Card title={t("Elige tu contraseña")}>
        <NewPassword />
      </Card>
    );
  return (
    <>
      {/* The session ended with something being written: it waits, out of sight, for its owner. */}
      {kept ? (
        <div key={kept.id} hidden={!me} className="h-dvh">
          <Shell me={me ?? kept} />
        </div>
      ) : null}
      {me ? null : (
        <Card title={t("Entrar")}>
          <Login />
        </Card>
      )}
    </>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main
      data-ui="auth"
      className="grid h-dvh place-items-center overflow-y-auto bg-bg p-4 text-fg"
    >
      <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-6">
        <p className="flex items-center gap-2 font-semibold">
          <Mark />
          Grafiatris
        </p>
        <h1 className="mt-4 font-serif text-2xl">{title}</h1>
        <div className="mt-4">{children}</div>
      </div>
    </main>
  );
}
