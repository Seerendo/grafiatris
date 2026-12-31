import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { useEffect, useSyncExternalStore } from "react";
import { installBlankClickGuard } from "@/app/blank-click";
import { applyLocale, getLocale, LOCALE_COOKIE, localeFromCookie, useLocale } from "@/app/i18n";
import { installInputModality } from "@/app/input-modality";
import { installSelectEscape } from "@/app/select-escape";
import { TONE_BOOT } from "@/app/tone";
import type { Locale } from "@/domain/i18n";
import appCss from "../styles.css?url";

/** The language, by its cookie on the server and in the browser. */
const requestLocale = createIsomorphicFn()
  .server(async (): Promise<Locale> => {
    const { getCookie } = await import("@tanstack/react-start/server");
    return localeFromCookie(`${LOCALE_COOKIE}=${getCookie(LOCALE_COOKIE) ?? ""}`) ?? "es";
  })
  .client(async (): Promise<Locale> => localeFromCookie(document.cookie) ?? getLocale());

export const Route = createRootRoute({
  beforeLoad: async () => ({ locale: await requestLocale() }),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Grafiatris" },
      { name: "robots", content: "noindex, nofollow" },
    ],
    links: [
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "stylesheet", href: appCss },
    ],
  }),
  component: RootDocument,
});

const noop = () => () => undefined;

function RootDocument() {
  const { locale: initial } = Route.useRouteContext();
  // The same words on the server and at the first drawing.
  const hydrated = useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
  if (!hydrated) applyLocale(initial);
  const locale = useLocale();
  useEffect(() => installBlankClickGuard(), []);
  useEffect(() => installInputModality(), []);
  useEffect(() => installSelectEscape(), []);
  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <HeadContent />
        <script dangerouslySetInnerHTML={{ __html: TONE_BOOT }} />
      </head>
      <body>
        <Outlet key={locale} />
        <Scripts />
      </body>
    </html>
  );
}
