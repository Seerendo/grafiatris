import { Check } from "lucide-react";
import { t } from "@/app/i18n";
import { MODULES, modulesOf } from "@/domain/permissions";
import { Tag } from "./parts";

/** What is opened by some keys, in few words. */
export const Modules = ({ keys }: { keys: readonly string[] }) => (
  <span className="flex flex-wrap gap-1 whitespace-normal">
    {modulesOf(keys).map((name) => (
      <Tag key={name}>{t(name)}</Tag>
    ))}
  </span>
);

/** All that some roles let do together, by module. */
export function Abilities({ keys }: { keys: readonly string[] }) {
  return (
    <ul className="grid gap-x-6 gap-y-4 @3xl:grid-cols-2 @6xl:grid-cols-3">
      {MODULES.map(({ id, name, abilities }) => {
        const held = abilities.filter(({ key }) => keys.includes(key));
        return held.length ? (
          <li key={id} className="text-sm">
            <p className="font-medium">{t(name)}</p>
            <ul className="mt-1 space-y-1 text-muted">
              {held.map((one) => (
                <li key={one.key} className="flex gap-2">
                  <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-accent" />
                  {t(one.name)}
                </li>
              ))}
            </ul>
          </li>
        ) : null;
      })}
    </ul>
  );
}
