import { Fragment, type ReactNode } from "react";
import { BOXES } from "@/domain/clinic-care";
import {
  REGIONAL_002,
  SYSTEMIC_002,
  SYSTEMS_002,
  type Form002 as Filled,
} from "@/domain/clinic-form-002";

/**
 * The two sheets of form 002, drawn as the official one: the same blocks, words, numbers and
 * colours. A block that is written beyond its lines grows, and what follows goes on another sheet.
 */

const BOX_LABELS = [
  "CARDIOPATÍA",
  "HIPERTENSIÓN",
  "ENF. C. VASCULAR",
  "ENDÓCRINO METABÓLICO",
  "CÁNCER",
  "TUBERCULOSIS",
  "ENF. MENTAL",
  "ENF. INFECCIOSA",
  "MAL FORMACIÓN",
  "OTRO",
];
const SIGNS = [
  "Temperatura (°C)",
  "Presión Arterial (mmHg)",
  "Pulso / min",
  "Frecuencia Respiratoria /min",
  "Peso (Kg)",
  "Talla (cm)",
  "IMC (Kg / m²)",
  "Perímetro Abdominal (cm)",
  "Hemoglobina capilar (g/dl)",
  "Glucosa capilar (mg/ dl)",
  "Pulsioximetría (%)",
];
const mark = (on: boolean) => (on ? "X" : "");

const Block = ({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: string;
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
const Lines = ({ least, of }: { least: number; of: readonly string[] }) => (
  <div className="lines" style={{ "--n": least } as React.CSSProperties}>
    {of.map((line, at) => (
      <p key={at}>{line}</p>
    ))}
  </div>
);
const Widths = ({ of }: { of: readonly number[] }) => (
  <colgroup>
    {of.map((width, at) => (
      <col key={at} style={{ width: `${width}%` }} />
    ))}
  </colgroup>
);
/** One row of what each cell is, and one of what it says. */
const Said = ({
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

const Background = ({ of }: { of: Filled["personal"] }) => (
  <table className="boxes ten">
    <Widths of={BOXES.flatMap(() => [7.9, 2.1])} />
    <tbody>
      <tr>
        {BOXES.map((box, at) => (
          <Fragment key={box}>
            <th>
              <b>{at + 1}.</b> {BOX_LABELS[at]}
            </th>
            <td>{mark(of.boxes.includes(box))}</td>
          </Fragment>
        ))}
      </tr>
    </tbody>
  </table>
);
/** Numbered boxes that go down and then across, as the form has them. */
function Numbered({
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

export function Sheets({ of }: { of: Filled }) {
  const [family, family2, given, given2] = of.names;
  const empty = { day: "", time: "", values: SIGNS.map(() => "") };
  const signs = [...of.signs, empty, empty].slice(0, Math.max(2, of.signs.length));
  const half = Math.max(3, Math.ceil(of.diagnoses.length / 2));
  const diagnosis = (at: number) => {
    const one = of.diagnoses[at];
    return (
      <>
        <th>{at + 1}.</th>
        <td className="left">{one?.name}</td>
        <td>{one?.code}</td>
        <td>{mark(one?.definitive === false)}</td>
        <td>{mark(one?.definitive === true)}</td>
      </>
    );
  };
  return (
    <>
      <div className="side">
        <Block title="A. DATOS DEL ESTABLECIMIENTO Y USUARIO / PACIENTE">
          <Said
            widths={[20, 10, 22, 27, 16, 5]}
            of={[
              ["INSTITUCIÓN DEL SISTEMA", of.institution],
              ["UNICÓDIGO", of.healthCode],
              ["ESTABLECIMIENTO DE SALUD", of.centre],
              ["NÚMERO DE HISTORIA CLÍNICA ÚNICA", of.history],
              ["NÚMERO DE ARCHIVO", of.file],
              ["No. HOJA", ""],
            ]}
          />
          <Said
            widths={[21, 21, 21, 21, 10, 6]}
            of={[
              ["PRIMER APELLIDO", family],
              ["SEGUNDO APELLIDO", family2],
              ["PRIMER NOMBRE", given],
              ["SEGUNDO NOMBRE", given2],
              ["SEXO", of.sex],
              ["EDAD (Años)", of.age],
            ]}
          />
        </Block>
        <section className="block">
          <table>
            <Widths of={[56, 12, 6, 20, 6]} />
            <tbody>
              <tr className="title-row">
                <td className="left" style={{ background: "#ccf", fontSize: "10.5pt" }}>
                  <b>B. MOTIVO DE CONSULTA</b>
                </td>
                <td style={{ background: "#ccf" }}>
                  <b>PRIMERA</b>
                </td>
                <td>
                  <b>{mark(of.first)}</b>
                </td>
                <td style={{ background: "#ccf" }}>
                  <b>SUBSECUENTE</b>
                </td>
                <td>
                  <b>{mark(!of.first)}</b>
                </td>
              </tr>
            </tbody>
          </table>
          <Lines least={1} of={[of.reason]} />
        </section>
        <Block
          title="C. ANTECEDENTES PATOLÓGICOS PERSONALES"
          aside="DATOS CLÍNICO - QUIRÚRGICOS, OBSTÉTRICOS, ALÉRGICOS RELEVANTES"
        >
          <Background of={of.personal} />
          <Lines least={4} of={of.personal.lines} />
        </Block>
        <Block title="D. ANTECEDENTES PATOLÓGICOS FAMILIARES">
          <Background of={of.family} />
          <Lines least={3} of={of.family.lines} />
        </Block>
        <Block
          title="E. ENFERMEDAD O PROBLEMA ACTUAL"
          aside="CRONOLOGÍA - LOCALIZACIÓN - CARACTERÍSTICAS - INTENSIDAD - FRECUENCIA - FACTORES AGRAVANTES"
        >
          <Lines least={5} of={[of.illness]} />
        </Block>
        <Block title="F. CONSTANTES VITALES Y ANTROPOMETRÍA">
          <table>
            <tbody>
              <tr className="up">
                <th>FECHA</th>
                <th>HORA</th>
                {SIGNS.map((name) => (
                  <th key={name}>
                    <span>{name}</span>
                  </th>
                ))}
              </tr>
              {signs.map((one, at) => (
                <tr key={at} className="in">
                  <td>{one.day}</td>
                  <td>{one.time}</td>
                  {one.values.map((value, index) => (
                    <td key={index}>{value || (index === 1 ? "/" : "")}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
        <Block
          title="G. REVISIÓN ACTUAL DE ÓRGANOS Y SISTEMAS"
          aside="MARCAR “X” CUANDO PRESENTE PATOLOGÍA Y DESCRIBA"
        >
          <Numbered
            names={SYSTEMS_002.map(([name], at) => [String(at + 1), name])}
            rows={2}
            widths={Array.from({ length: 5 }, () => [2.2, 14.8, 3]).flat()}
            marked={(id) => of.organs.marked.includes(Number(id))}
          />
          <Lines least={3} of={of.organs.lines} />
        </Block>
        <footer>
          <span>SNS-MSP / HCU-form.002 / 2021</span>
          <b>CONSULTA EXTERNA - ANAMNESIS (1)</b>
        </footer>
      </div>
      <div className="side">
        <Block title="H. EXAMEN FÍSICO" aside="MARCAR “X” CUANDO PRESENTE PATOLOGÍA Y DESCRIBA">
          <table className="blue">
            <Widths of={[60, 40]} />
            <tbody>
              <tr>
                <th>REGIONAL</th>
                <th>SISTÉMICO</th>
              </tr>
            </tbody>
          </table>
          <Numbered
            names={[
              ...REGIONAL_002.map(([name], at) => [`${at + 1}R`, name] as const),
              ...SYSTEMIC_002.map(([name], at) => [`${at + 1}S`, name] as const),
            ]}
            rows={5}
            widths={Array.from({ length: 5 }, () => [3.6, 13.4, 3]).flat()}
            marked={(id) => of.exam.marked.includes(id)}
          />
          <Lines least={6} of={of.exam.lines} />
        </Block>
        <Block title="I. DIAGNÓSTICO" aside="PRE= PRESUNTIVO   DEF= DEFINITIVO">
          <table>
            <Widths of={[2.5, 34.5, 6, 3.5, 3.5, 2.5, 34.5, 6, 3.5, 3.5]} />
            <tbody>
              <tr>
                {[0, 1].map((side) => (
                  <Fragment key={side}>
                    <th />
                    <th />
                    <th>CIE</th>
                    <th>PRE</th>
                    <th>DEF</th>
                  </Fragment>
                ))}
              </tr>
              {Array.from({ length: half }, (_, at) => (
                <tr key={at} className="in">
                  {diagnosis(at)}
                  {diagnosis(at + half)}
                </tr>
              ))}
            </tbody>
          </table>
        </Block>
        <Block title="J. PLAN DE TRATAMIENTO" aside="DIAGNÓSTICO, TERAPÉUTICO Y EDUCACIONAL">
          <Lines least={14} of={of.plan} />
        </Block>
        <section className="block" style={{ breakInside: "avoid" }}>
          <div className="title">
            <b>K. DATOS DEL PROFESIONAL RESPONSABLE</b>
          </div>
          <Said
            widths={[15, 10, 27, 25, 23]}
            of={[
              ["FECHA (aaaa-mm-dd)", of.day],
              ["HORA (hh:mm)", of.time],
              ["PRIMER NOMBRE", of.professional.given],
              ["PRIMER APELLIDO", of.professional.family],
              ["SEGUNDO APELLIDO", of.professional.family2],
            ]}
          />
          <Said
            sign
            widths={[22, 36, 42]}
            of={[
              ["NÚMERO DE DOCUMENTO DE IDENTIFICACIÓN", of.professional.card],
              ["FIRMA", of.professional.signs],
              ["SELLO", ""],
            ]}
          />
        </section>
        <footer>
          <span>SNS-MSP / HCU-form.002 / 2021</span>
          <b>CONSULTA EXTERNA - EXAMEN FÍSICO Y PRESCRIPCIONES (2)</b>
        </footer>
      </div>
    </>
  );
}
