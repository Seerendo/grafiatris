import { t } from "@/app/i18n";
import { DIFFERENCES, WHYS, type Difference, type Why } from "@/domain/pairs";

/** What is alike in two, and what is not: they are read together before it is decided. */
export function Alike({
  whys,
  differences,
}: {
  whys: readonly Why[];
  differences: readonly Difference[];
}) {
  return (
    <ul className="space-y-1 text-sm">
      {whys.map((one) => (
        <li key={one}>{t(WHYS[one])}</li>
      ))}
      {differences.map((one) => (
        <li key={one} className="text-danger">
          {t(DIFFERENCES[one])}
        </li>
      ))}
    </ul>
  );
}
