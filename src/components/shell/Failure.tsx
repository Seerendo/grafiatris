import { Link, type ErrorComponentProps } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { useEffect } from "react";
import { t } from "@/app/i18n";
import { PLAIN, PRIMARY } from "@/components/modules/text";

/** What nothing contained. The detail goes to the console, and not to the person. */
export function AppError({ error, reset }: ErrorComponentProps) {
  useEffect(() => console.error(error), [error]);
  return (
    <main
      role="alert"
      className="grid h-dvh place-content-center gap-4 bg-bg p-6 text-center text-fg"
    >
      <TriangleAlert className="size-9 justify-self-center text-danger" aria-hidden="true" />
      <h1 className="text-lg font-semibold">{t("Algo ha fallado")}</h1>
      <div className="flex justify-center gap-2">
        <button type="button" onClick={reset} className={PLAIN}>
          {t("Reintentar")}
        </button>
        <button type="button" onClick={() => window.location.reload()} className={PRIMARY}>
          {t("Recargar la página")}
        </button>
      </div>
    </main>
  );
}

export function NotFound() {
  return (
    <main className="grid h-dvh place-content-center gap-4 bg-bg p-6 text-center text-fg">
      <h1 className="font-serif text-2xl">{t("Esta página no existe")}</h1>
      <Link to="/" className={PRIMARY}>
        {t("Volver al inicio")}
      </Link>
    </main>
  );
}
