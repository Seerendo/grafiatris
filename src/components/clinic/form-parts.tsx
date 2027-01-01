import { Fragment, type ReactNode } from "react";
import { mark } from "@/domain/clinic-form";

/** What the sheets of the official forms are drawn with. */

export const Block = ({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) => (
  <section className="block">
    <div className="title">
      <b>{title}</b>
      <small>{aside}</small>
    </div>
    {children}
  </section>
);
export const Lines = ({ least, of }: { least: number; of: readonly string[] }) => (
  <div className="lines" style={{ "--n": least } as React.CSSProperties}>
    {of.map((line, at) => (
      <p key={at}>{line}</p>
    ))}
  </div>
);
export const Widths = ({ of }: { of: readonly number[] }) => (
  <colgroup>
    {of.map((width, at) => (
      <col key={at} style={{ width: `${width}%` }} />
    ))}
  </colgroup>
);
/** One row of what each cell is, and one of what it says. */
export const Said = ({
  widths,
  of,
  sign = false,
}: {
  widths: readonly number[];
  of: readonly (readonly [string, string])[];
  sign?: boolean;
}) => (
  <table>
    <Widths of={widths} />
    <tbody>
      <tr>
        {of.map(([name]) => (
          <th key={name}>{name}</th>
        ))}
      </tr>
      <tr className={sign ? "sign" : "in"}>
        {of.map(([name, text]) => (
          <td key={name}>{text}</td>
        ))}
      </tr>
    </tbody>
  </table>
);

/** Numbered boxes that go down and then across, as the form has them. */
export function Numbered({
  names,
  rows,
  widths,
  marked,
}: {
  names: readonly (readonly [id: string, name: string])[];
  rows: number;
  widths: readonly number[];
  marked: (id: string) => boolean;
}) {
  return (
    <table className="boxes">
      <Widths of={widths} />
      <tbody>
        {Array.from({ length: rows }, (_, row) => (
          <tr key={row}>
            {names
              .filter((_, at) => at % rows === row)
              .map(([id, name]) => (
                <Fragment key={id}>
                  <th>
                    <b>{id}</b>
                  </th>
                  <th>{name}</th>
                  <td>{mark(marked(id))}</td>
                </Fragment>
              ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
