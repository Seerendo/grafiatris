import { useState, type FormEvent } from "react";
import { t } from "@/app/i18n";
import { signIn } from "@/app/me";
import { INPUT } from "@/components/modules/fields";
import { Field, Problem } from "@/components/modules/parts";
import { PRIMARY } from "@/components/modules/text";

export function Login() {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(await signIn(login, password));
    setBusy(false);
  };
  return (
    <form onSubmit={(event) => void send(event)} className="space-y-3">
      <Field label={t("Usuario")}>
        <input
          autoFocus
          required
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          value={login}
          onChange={(event) => setLogin(event.target.value)}
          className={INPUT}
        />
      </Field>
      <Field label={t("Contraseña")}>
        <input
          required
          type="password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={INPUT}
        />
      </Field>
      <Problem>{error ? t(error) : ""}</Problem>
      <button type="submit" disabled={busy} className={`${PRIMARY} w-full`}>
        {t("Entrar")}
      </button>
    </form>
  );
}
