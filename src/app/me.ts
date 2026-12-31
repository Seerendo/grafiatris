import { useEffect } from "react";
import { create } from "zustand";
import { mailOf, type Me } from "@/domain/accounts";
import { SESSION_OVER } from "@/lib/auth/middleware";
import { whoAmI } from "@/server/accounts.functions";

/** Who is in: null for nobody, and undefined until it is known. */
const useStore = create<{ me: Me | null | undefined }>(() => ({ me: undefined }));
export const useMe = () => useStore((state) => state.me);

const EVERY_MS = 60_000;
/** Without the server, whoever was in stays: it only tells of an answer. */
export async function readMe(): Promise<void> {
  const answer = await whoAmI().catch(() => null);
  if (answer) useStore.setState({ me: answer.me });
}
export function useReadMe(): void {
  useEffect(() => {
    void readMe();
    const again = () => {
      if (document.visibilityState === "visible") void readMe();
    };
    const timer = setInterval(again, EVERY_MS);
    window.addEventListener("focus", again);
    window.addEventListener(SESSION_OVER, again);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", again);
      window.removeEventListener(SESSION_OVER, again);
    };
  }, []);
}

const post = (path: string, body: object) =>
  fetch(`/api/auth${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

/** What went wrong, or "" when it is right. */
export async function signIn(login: string, password: string): Promise<string> {
  const answer = await post("/sign-in/email", { email: mailOf(login), password }).catch(() => null);
  if (!answer) return "El servidor no responde.";
  if (answer.status === 429) return "Demasiados intentos. Espera un momento.";
  if (!answer.ok) return "El usuario o la contraseña no son correctos.";
  await readMe();
  return "";
}

/** The page begins again: nothing of what was in sight stays in it. */
export async function signOut(): Promise<boolean> {
  const answer = await post("/sign-out", {}).catch(() => null);
  if (!answer?.ok) return false;
  window.location.replace("/");
  return true;
}
