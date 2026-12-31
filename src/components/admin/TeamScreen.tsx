import { Plus, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { t } from "@/app/i18n";
import { INPUT } from "@/components/modules/fields";
import { Field } from "@/components/modules/parts";
import { BAR, PLAIN, PRIMARY } from "@/components/modules/text";
import { Select } from "@/components/ui/Select";
import { ROLE_IDS, ROLES, type RoleId } from "@/domain/permissions";
import {
  centreActivity,
  centreBranch,
  staffFind,
  staffList,
  staffRoles,
} from "@/server/accounts.functions";
import { Activity, Block, Row, Rows, Screen, Tag, useDoing, useRead } from "./parts";

type Member = {
  id: string;
  name: string;
  login: string;
  active: boolean;
  held: boolean;
  roles: RoleId[];
};

/** Who works in a centre and as what, said by its direction, and what was done with it. */
export function TeamScreen({
  directs,
  me,
}: {
  directs: readonly { id: string; name: string }[];
  me: string;
}) {
  const [wanted, setWanted] = useState("");
  const orgId = directs.some((one) => one.id === wanted) ? wanted : directs[0]!.id;
  return (
    <Screen>
      {directs.length > 1 ? (
        <Select label={t("Centro")} value={orgId} onChange={setWanted} className="max-w-md text-sm">
          {directs.map((one) => (
            <option key={one.id} value={one.id}>
              {one.name}
            </option>
          ))}
        </Select>
      ) : (
        <h1 className="font-serif text-2xl">{directs[0]!.name}</h1>
      )}
      <Staff key={orgId} orgId={orgId} me={me} />
      <Branch key={`branch-${orgId}`} orgId={orgId} />
      <Activity
        key={`log-${orgId}`}
        about={orgId}
        read={(before) => centreActivity({ data: { orgId, before } })}
      />
    </Screen>
  );
}

function Staff({ orgId, me }: { orgId: string; me: string }) {
  const { said, error, again } = useRead(() => staffList({ data: { orgId } }), orgId);
  const doing = useDoing(again);
  const [login, setLogin] = useState("");
  /** Found, and with no role yet. */
  const [fresh, setFresh] = useState<Member | null>(null);
  const staff: Member[] = said?.staff ?? [];
  const find = async (event: FormEvent) => {
    event.preventDefault();
    const found = await doing.run(() => staffFind({ data: { orgId, login } }));
    if (!found) return;
    setLogin("");
    setFresh({ ...found.account, active: true, held: false, roles: [] });
  };
  const save = async (one: Member, roles: RoleId[]) => {
    const saved = await doing.run(() => staffRoles({ data: { orgId, userId: one.id, roles } }));
    if (saved) setFresh(null);
  };
  const shown = fresh && !staff.some((one) => one.id === fresh.id) ? [fresh, ...staff] : staff;
  return (
    <Block title={t("Equipo")} error={doing.error || error}>
      <form onSubmit={(event) => void find(event)} className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 max-w-md flex-1">
          <Field label={t("Usuario")}>
            <input
              required
              maxLength={40}
              autoCapitalize="none"
              spellCheck={false}
              value={login}
              onChange={(event) => setLogin(event.target.value)}
              className={INPUT}
            />
          </Field>
        </div>
        <button type="submit" disabled={doing.busy} className={PRIMARY}>
          <UserPlus className="size-4" aria-hidden="true" />
          {t("Agregar al equipo")}
        </button>
      </form>
      <Rows name="staff">
        {shown.map((one) => (
          <Row key={one.id}>
            <span className="min-w-48 flex-1">
              <span className="font-medium">{one.name}</span>{" "}
              <span className="text-muted">{one.login}</span>
            </span>
            {one.active ? null : <Tag bad>{t("Desactivada")}</Tag>}
            {one.held ? (
              <>
                <Tag bad>{t("Espera confirmación")}</Tag>
                {one.id === me ? null : (
                  <button
                    type="button"
                    disabled={doing.busy}
                    onClick={() => void save(one, one.roles)}
                    className={BAR}
                  >
                    {t("Confirmar")}
                  </button>
                )}
              </>
            ) : null}
            <span
              role="group"
              aria-label={t("Roles de {0}", { 0: one.login })}
              className="flex flex-wrap gap-x-4"
            >
              {ROLE_IDS.map((id) => (
                <label key={id} className="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={one.roles.includes(id)}
                    // Nobody gives roles to themselves.
                    disabled={doing.busy || one.id === me}
                    onChange={(event) =>
                      void save(
                        one,
                        event.target.checked
                          ? [...one.roles, id]
                          : one.roles.filter((had) => had !== id),
                      )
                    }
                  />
                  {t(ROLES[id].name)}
                </label>
              ))}
            </span>
          </Row>
        ))}
      </Rows>
    </Block>
  );
}

/** A centre under this one, with the same patients. */
function Branch({ orgId }: { orgId: string }) {
  const [name, setName] = useState("");
  const doing = useDoing(async () => undefined);
  const open = async (event: FormEvent) => {
    event.preventDefault();
    if (await doing.run(() => centreBranch({ data: { orgId, name } }))) setName("");
  };
  return (
    <Block title={t("Abrir otro centro con los mismos pacientes")} error={doing.error}>
      <form onSubmit={(event) => void open(event)} className="flex flex-wrap items-end gap-3">
        <div className="min-w-56 max-w-md flex-1">
          <Field label={t("Nombre del centro")}>
            <input
              required
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={INPUT}
            />
          </Field>
        </div>
        <button type="submit" disabled={doing.busy} className={PLAIN}>
          <Plus className="size-4" aria-hidden="true" />
          {t("Abrir centro")}
        </button>
      </form>
    </Block>
  );
}
