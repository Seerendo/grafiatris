import { create } from "zustand";
import { t } from "@/app/i18n";

/**
 * Printing. Whatever is printed is laid out in a hidden frame of its own, so the paper has the
 * document and nothing of Grafiatris around it, and the browser's print dialog does the rest. The
 * frame runs no scripts: what it holds may come from someone else's note or email.
 */

type Printer = () => void | Promise<void>;

/** What printing is doing, or why it could not; `stop` gives up a long one. */
export const usePrintNotice = create<{ text: string; failed: boolean; stop: (() => void) | null }>(
  () => ({ text: "", failed: false, stop: null }),
);

let busy = false;

/** One at a time, with its notice and its failure told. */
export async function run(print: Printer): Promise<void> {
  if (busy) return;
  busy = true;
  usePrintNotice.setState({ text: "", failed: false, stop: null });
  try {
    await print();
    usePrintNotice.setState({ text: "", stop: null });
  } catch (failure) {
    if (failure instanceof Stopped) usePrintNotice.setState({ text: "", stop: null });
    else {
      console.warn("[print] could not print", failure);
      usePrintNotice.setState({ text: t("No se pudo imprimir."), failed: true, stop: null });
    }
  } finally {
    busy = false;
  }
}

class Stopped extends Error {}

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

/** The frame of the last print: some browsers still read it while their dialog is open. */
let last: { frame: HTMLIFrameElement; free: () => void } | null = null;

async function printHtml(
  body: string,
  { title, css = "", head = "", free = () => {} }: PrintPage,
): Promise<void> {
  last?.frame.remove();
  last?.free();
  const frame = document.createElement("iframe");
  last = { frame, free };
  frame.setAttribute("sandbox", "allow-same-origin allow-modals");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.dataset.ui = "print-frame";
  // As wide as a sheet, so what measures itself does it for paper.
  frame.style.cssText =
    "position:fixed;left:-10000px;top:0;width:720px;height:1000px;border:0;visibility:hidden";
  const loaded = new Promise<void>((resolve) =>
    frame.addEventListener("load", () => resolve(), { once: true }),
  );
  frame.srcdoc = `<!doctype html><html lang="${document.documentElement.lang}"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>${head}<style>
html,body{margin:0;padding:0;background:#fff;height:auto;overflow:visible}
*{print-color-adjust:exact;-webkit-print-color-adjust:exact}
${css}</style></head><body>${body}</body></html>`;
  document.body.append(frame);
  await loaded;
  const page = frame.contentWindow;
  if (!page) throw new Error("no frame");
  await page.document.fonts?.ready;
  // The name of the document is the one «Save as PDF» proposes: some browsers take the page's.
  const before = document.title;
  document.title = title;
  try {
    page.focus();
    page.print();
  } finally {
    document.title = before;
  }
}

type PrintPage = { title: string; css?: string; head?: string; free?: () => void };

/** A document with a look of its own, such as an official form. */
export const printSheet = (html: string, title: string, css: string): void =>
  void run(() => printHtml(html, { title, css }));

const SHEET_CSS = "@page{margin:14mm}";

/** The body of a message in its own frame, unfolded in the page and kept apart from its styles. */
function unframe(frame: HTMLIFrameElement): string {
  const inside = frame.contentDocument;
  if (!inside) return "";
  const styles = [...inside.querySelectorAll("style")].map((style) => style.outerHTML).join("");
  return `<div><template shadowrootmode="open">${styles}<div style="padding:16px">${inside.body.innerHTML}</div></template></div>`;
}

/**
 * Something on the screen as a document: its text stays text, on white paper whatever the theme.
 * `.pdf-sheet` gives the colors of paper; see styles.css.
 */
export function printElement(element: HTMLElement, title: string): Promise<void> {
  const copy = element.cloneNode(true) as HTMLElement;
  // What a copy does not carry: what was drawn, what was typed and what is in a frame.
  const pairs = <T extends HTMLElement>(selector: string) => {
    const copies = copy.querySelectorAll<T>(selector);
    return [...element.querySelectorAll<T>(selector)].map(
      (from, at) => [from, copies[at]!] as const,
    );
  };
  const frames: string[] = [];
  for (const [from, to] of pairs<HTMLIFrameElement>("iframe")) {
    const place = document.createElement("div");
    place.dataset.printFrame = String(frames.push(unframe(from)) - 1);
    to.replaceWith(place);
  }
  for (const [from, to] of pairs<HTMLCanvasElement>("canvas")) {
    const image = document.createElement("img");
    try {
      image.src = from.toDataURL("image/png");
    } catch {
      continue;
    }
    image.style.cssText = `width:${from.clientWidth}px;max-width:100%`;
    to.replaceWith(image);
  }
  for (const [from, to] of pairs<HTMLInputElement>("input"))
    to.toggleAttribute("checked", from.checked);
  for (const image of copy.querySelectorAll("img")) image.removeAttribute("loading");
  for (const extra of copy.querySelectorAll("button, [data-no-print]"))
    if (!extra.textContent?.trim() || extra.hasAttribute("data-no-print")) extra.remove();
  for (const folded of copy.querySelectorAll("details:not([open])")) folded.remove();
  const html = copy.outerHTML.replace(
    /<div data-print-frame="(\d+)"><\/div>/g,
    (_, at) => frames[Number(at)] ?? "",
  );
  const head = [...document.querySelectorAll('link[rel="stylesheet"], style')]
    .map((style) => style.outerHTML)
    .join("");
  return printHtml(
    // The sheet of a note is one already.
    element.classList.contains("pdf-sheet") ? html : `<div class="pdf-sheet">${html}</div>`,
    {
      title,
      head,
      css: `${SHEET_CSS}
html,body{background:#fff!important;color-scheme:light}
.pdf-sheet{width:auto;padding:0}
.pdf-sheet>*{padding-left:0!important;padding-right:0!important;height:auto!important;max-height:none!important;max-width:none!important;overflow:visible!important}
img,svg,tr,[data-card]{break-inside:avoid}
h1,h2,h3,h4{break-after:avoid}
img,svg{max-width:100%}
pre{white-space:pre-wrap;overflow-wrap:anywhere}`,
    },
  );
}
