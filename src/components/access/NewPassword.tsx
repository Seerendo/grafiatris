import { useState } from "react";
import { t } from "@/app/i18n";
import { readMe } from "@/app/me";
import { INPUT } from "@/components/modules/fields";
import { Field, Problem } from "@/components/modules/parts";
import { useSending } from "@/components/modules/sending";
import { PRIMARY } from "@/components/modules/text";
import { LONGEST_PASSWORD, SHORTEST_PASSWORD } from "@/domain/accounts";
import { changePassword } from "@/server/accounts.functions";

/** One of their own, which nobody else knows. */
export function NewPassword({ onDone }: { onDone?: () => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const { busy, error, send } = useSending(() => {
    void readMe();
    onDone?.();
  });
  const field = (
    name: string,
    complete: string,
    value: string,
    onChange: (value: string) => void,
    first = false,
  ) => (
    <Field label={name}>
      <input
        required
        autoFocus={first}
        type="password"
        autoComplete={complete}
        minLength={first ? undefined : SHORTEST_PASSWORD}
        maxLength={LONGEST_PASSWORD}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={INPUT}
      />
    </Field>
  );
  return (
    <form
      className="space-y-3"
      onSubmit={(event) =>
        void send(event, async () =>
          next === again
            ? changePassword({ data: { current, next } })
            : { ok: false, error: "Las dos contraseñas no son iguales." },
        )
      }
    >
      {field(t("Contraseña actual"), "current-password", current, setCurrent, true)}
      {field(
        t("Contraseña nueva ({0} caracteres o más)", { 0: SHORTEST_PASSWORD }),
        "new-password",
        next,
        setNext,
      )}
      {field(t("Otra vez la nueva"), "new-password", again, setAgain)}
      <Problem>{error}</Problem>
      <button type="submit" disabled={busy} className={`${PRIMARY} w-full`}>
        {t("Guardar")}
      </button>
    </form>
  );
}
