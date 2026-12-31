/** Light or dark: that of the system, until one is chosen. */
export const TONES = ["system", "light", "dark"] as const;
export type Tone = (typeof TONES)[number];
const STORE = "grafiatris-tone";

const APPLY = `function(t){document.documentElement.dataset.tone=t==="light"||t==="dark"?t:matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}`;
/** Before the page is drawn. */
export const TONE_BOOT = `try{(${APPLY})(localStorage.getItem("${STORE}"))}catch(e){document.documentElement.dataset.tone="dark"}`;

export function readTone(): Tone {
  try {
    const saved = localStorage.getItem(STORE);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}
export function chooseTone(tone: Tone): void {
  try {
    if (tone === "system") localStorage.removeItem(STORE);
    else localStorage.setItem(STORE, tone);
  } catch {
    // It stays for as long as the page.
  }
  document.documentElement.dataset.tone =
    tone === "system"
      ? matchMedia("(prefers-color-scheme: light)").matches
        ? "light"
        : "dark"
      : tone;
}
