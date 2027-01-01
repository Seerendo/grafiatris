import { Fragment, type ReactNode } from "react";
import { PREGNANCY_ANSWERS, type EventKind, type PregnancyNumber } from "@/domain/clinic-urgent";
import {
  CIVIL_008,
  HISTORY_008,
  INSURANCES_008,
  PAPERS_008,
  type Form008 as Filled,
  type Left,
} from "@/domain/clinic-form-008";
import { REGIONAL_002 } from "@/domain/clinic-form-002";
import { mark } from "@/domain/clinic-form";
import { BodyMap } from "./BodyMap";
import { Block, Lines, Numbered, Said, Widths } from "./form-parts";

/**
 * The two sheets of form 008, drawn as the official one of 2021; and another, which says that it is
 * not of it, with what that of 2008 asked besides (docs/EMERGENCY.md).
 */

/** A name and what it says, several in a row. A `true` is an X. */
type Cell = readonly [name: string, says: string | boolean | undefined];
function Marks({ rows, widths }: { rows: readonly (readonly Cell[])[]; widths: number[] }) {
  return (
    <table className="marks">
      <Widths of={widths} />
      <tbody>
        {rows.map((cells, row) => (
          <tr key={row}>
            {cells.map(([name, says], at) => (
              <Fragment key={at}>
                <th>{name}</th>
                <td className={typeof says === "string" ? "said" : ""}>
                  {typeof says === "string" ? says : mark(says === true)}
                </td>
              </Fragment>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
/** So many pairs of a name and its box, all alike. */
const even = (pairs: number, box: number) =>
  Array.from({ length: pairs }, () => [100 / pairs - box, box]).flat();
/** A name over several boxes, each with its own. */
function Choice({ names, chosen }: { names: readonly string[]; chosen: string }) {
  return (
    <>
      {names.map((name) => (
        <td key={name}>
          <b>{mark(name === chosen)}</b>
        </td>
      ))}
    </>
  );
}
/** A block whose title has a box at its end. */
const Titled = ({
  title,
  aside,
  box,
  on,
  children,
}: {
  title: string;
  aside?: string;
  box: string;
  on: boolean;
  children: ReactNode;
}) => (
  <Block
    title={title}
    aside={
      <>
        {aside}
        <span className="apply">
          {box} <i>{mark(on)}</i>
        </span>
      </>
    }
  >
    {children}
  </Block>
);

const EVENTS: readonly (readonly (readonly [EventKind, string])[])[] = [
  [
    ["traffic", "ACCIDENTE DE TRÁNSITO"],
    ["fall", "CAÍDA"],
    ["burn", "QUEMADURA"],
    ["bite", "MORDEDURA"],
    ["drowning", "AHOGAMIENTO"],
    ["object", "CUERPO EXTRAÑO"],
    ["crush", "APLASTAMIENTO"],
    ["accident", "OTRO ACCIDENTE"],
  ],
  [
    ["gun", "VIOLENCIA POR ARMA DE FUEGO"],
    ["blade", "VIOLENCIA POR ARMA C. PUNZANTE"],
    ["fight", "VIOLENCIA POR RIÑA"],
    ["family", "VIOLENCIA FAMILIAR"],
    ["physical", "PRESUNTA VIOLENCIA FÍSICA"],
    ["psychological", "PRESUNTA VIOLENCIA PSICOLÓGICA"],
    ["sexual", "PRESUNTA VIOLENCIA SEXUAL"],
  ],
  [
    ["alcohol", "INTOXICACIÓN ALCOHÓLICA"],
    ["food", "INTOXICACIÓN ALIMENTARIA"],
    ["drugs", "INTOXICACIÓN POR DROGAS"],
    ["gas", "INHALACIÓN DE GASES"],
    ["intoxication", "OTRA INTOXICACIÓN"],
    ["sting", "PICADURA"],
    ["poison", "ENVENENAMIENTO"],
    ["anaphylaxis", "ANAFILAXIA"],
  ],
];
const TESTS = [
  "BIOMETRÍA",
  "UROANÁLISIS",
  "QUÍMICA SANGUÍNEA",
  "ELECTROLITOS",
  "GASOMETRÍA",
  "ELECTRO CARDIOGRAMA",
  "ENDOSCOPÍA",
  "RX TÓRAX",
  "RX ABDOMEN",
  "RX ÓSEA",
  "ECOGRAFÍA ABDOMEN",
  "ECOGRAFÍA PÉLVICA",
  "TOMOGRAFÍA",
  "RESONANCIA",
  "INTERCONSULTA",
  "OTROS",
];
const count = <T,>(names: readonly T[]) => names.map((name, at) => [String(at + 1), name] as const);

const Admission = ({ of }: { of: Filled }) => {
  const { admission: one, names } = of;
  const heads = (cells: readonly (readonly [string, number?])[], row = true) => (
    <tr>
      {cells.map(([name, span = 1], at) => (
        <th key={at} colSpan={span} rowSpan={row && span === 1 ? 2 : 1}>
          {name}
        </th>
      ))}
    </tr>
  );
  const under = (all: readonly string[]) => (
    <tr>
      {all.map((name) => (
        <th key={name} style={{ fontSize: "5pt", padding: ".2mm" }}>
          {name}
        </th>
      ))}
    </tr>
  );
  return (
    <Block title="B. REGISTRO DE ADMISIÓN">
      <table>
        <Widths of={[40, 44, 8, 8]} />
        <tbody>
          {heads([
            ["FECHA DE ADMISIÓN (aaaa-mm-dd)"],
            ["NOMBRE Y APELLIDO DEL ADMISIONISTA"],
            ["HISTORIA CLÍNICA EN ESTABLECIMIENTO", 2],
          ])}
          {under(["SI", "NO"])}
          <tr className="in">
            <td>{one.day}</td>
            <td>{one.by}</td>
            <Choice names={["SI", "NO"]} chosen={one.had ? "SI" : "NO"} />
          </tr>
        </tbody>
      </table>
      <table>
        <Widths of={[20, 20, 20, 20, 5, 5, 5, 5]} />
        <tbody>
          {heads([
            ["PRIMER APELLIDO"],
            ["SEGUNDO APELLIDO"],
            ["PRIMER NOMBRE"],
            ["SEGUNDO NOMBRE"],
            ["TIPO DE DOCUMENTO DE IDENTIFICACIÓN", 4],
          ])}
          {under(PAPERS_008)}
          <tr className="in">
            {names.map((name, at) => (
              <td key={at}>{name}</td>
            ))}
            <Choice names={PAPERS_008} chosen={one.paper} />
          </tr>
        </tbody>
      </table>
      <table>
        <Widths of={[4, 4, 4, 4, 4, 4, 4, 12, 20, 20, 20]} />
        <tbody>
          {heads([
            ["ESTADO CIVIL", 7],
            ["SEXO"],
            ["N° TELÉFONO FIJO"],
            ["N° TELÉFONO CELULAR"],
            ["FECHA DE NACIMIENTO (aaaa-mm-dd)"],
          ])}
          {under(CIVIL_008)}
          <tr className="in">
            <Choice names={CIVIL_008} chosen={one.civil} />
            <td>{one.sex}</td>
            <td>{one.phoneHome}</td>
            <td>{one.phone}</td>
            <td>{one.born}</td>
          </tr>
        </tbody>
      </table>
      <table>
        <Widths of={[25, 18, 8, 4, 4, 4, 4, 5, 5, 23]} />
        <tbody>
          {heads([
            ["LUGAR DE NACIMIENTO"],
            ["NACIONALIDAD"],
            ["EDAD"],
            ["CONDICIÓN EDAD (MARCAR)", 4],
            ["GRUPO PRIORITARIO", 2],
            ["ESPECIFIQUE"],
          ])}
          {under(["H", "D", "M", "A", "SI", "NO"])}
          <tr className="in">
            <td>{one.birthPlace}</td>
            <td>{one.nationality}</td>
            <td>{one.age}</td>
            <Choice names={["H", "D", "M", "A"]} chosen={one.ageUnit} />
            <Choice
              names={["SI", "NO"]}
              chosen={one.priority === undefined ? "" : one.priority ? "SI" : "NO"}
            />
            <td>{one.groups}</td>
          </tr>
        </tbody>
      </table>
      <Said
        widths={[22, 28, 25, 25]}
        of={[
          ["AUTOIDENTIFICACIÓN ÉTNICA", one.ethnicity],
          ["NACIONALIDAD ÉTNICA", one.people],
          ["PUEBLOS", one.kichwa],
          ["NIVEL DE EDUCACIÓN", one.schooling],
        ]}
      />
      <table>
        <Widths of={[22, 22, 23, 5.5, 5.5, 5.5, 5.5, 5.5, 5.5]} />
        <tbody>
          {heads([
            ["ESTADO DEL NIVEL DE EDUCACIÓN"],
            ["TIPO DE EMPRESA DE TRABAJO"],
            ["OCUPACIÓN / PROFESIÓN"],
            ["SEGURO SALUD PRINCIPAL", 6],
          ])}
          {under(INSURANCES_008)}
          <tr className="in">
            <td>{one.schooled}</td>
            <td>{one.employer}</td>
            <td>{one.occupation}</td>
            <Choice names={INSURANCES_008} chosen={one.insurance} />
          </tr>
        </tbody>
      </table>
      <Said
        widths={[25, 22, 23, 30]}
        of={[
          ["RESIDENCIA: PROVINCIA", one.home.province],
          ["CANTÓN", one.home.canton],
          ["PARROQUIA", one.home.parish],
          ["BARRIO O SECTOR", one.home.district],
        ]}
      />
      <Said
        widths={[34, 33, 33]}
        of={[
          ["RESIDENCIA: CALLE PRINCIPAL", one.street.main],
          ["CALLE SECUNDARIA", one.street.side],
          ["REFERENCIA", one.street.landmark],
        ]}
      />
      <Said
        widths={[32, 14, 35, 19]}
        of={[
          ["EN CASO NECESARIO LLAMAR A:", one.contact.name],
          ["PARENTESCO", one.contact.relation],
          ["DIRECCIÓN", one.contact.address],
          ["N° TELÉFONO", one.contact.phone],
        ]}
      />
      <table>
        <Widths of={[12, 12, 12, 20, 27, 17]} />
        <tbody>
          {heads([
            ["FORMA DE LLEGADA", 3],
            ["FUENTE DE INFORMACIÓN"],
            ["INSTITUCIÓN O PERSONA QUE ENTREGA AL PACIENTE"],
            ["N° TELÉFONO"],
          ])}
          {under(["AMBULATORIO", "AMBULANCIA", "OTRO TRANSPORTE"])}
          <tr className="in">
            <Choice names={["walking", "ambulance", "other"]} chosen={one.way} />
            <td>{one.source}</td>
            <td>{one.broughtBy}</td>
            <td>{one.broughtPhone}</td>
          </tr>
        </tbody>
      </table>
    </Block>
  );
};

const Pregnancy = ({ of: { pregnancy } }: { of: Filled }) => {
  const number = (id: PregnancyNumber) => String(pregnancy?.numbers[id] ?? "");
  const answer = Object.fromEntries(
    PREGNANCY_ANSWERS.map(([id]) => {
      const one = pregnancy?.answers[id];
      return [id, one === undefined ? "" : one ? "SI" : "NO"];
    }),
  );
  const { since = "", presentation = "", station = "" } = pregnancy?.texts ?? {};
  return (
    <Titled title="J. EMBARAZO - PARTO" box="NO APLICA" on={pregnancy === null}>
      <div className="whole">
        <Marks
          widths={even(7, 5)}
          rows={[
            [
              ["NÚMERO GESTAS", number("pregnancies")],
              ["NÚMERO PARTOS", number("births")],
              ["NÚMERO ABORTOS", number("abortions")],
              ["NÚMERO CESÁREAS", number("caesareans")],
              ["SEMANAS GESTACIÓN", number("weeks")],
              ["MOVIMIENTO FETAL", answer.movement],
              ["CONTRAC- CIONES", answer.contractions],
            ],
          ]}
        />
        <Marks
          widths={[6, 12, 13, 8, 13, 7, 8, 12, 6, 15]}
          rows={[
            [
              ["FUM", pregnancy?.last ?? ""],
              ["FRECUENCIA CARDÍACA FETAL", number("heart")],
              ["RUPTURA DE MEMBRANAS", answer.membranes],
              ["TIEMPO", since],
              ["AFU", number("fundus")],
            ],
          ]}
        />
        <Marks
          widths={[11, 15, 9, 5, 11, 5, 7, 11, 8, 5, 8, 5]}
          rows={[
            [
              ["PRESENTACIÓN", presentation],
              ["DILATACIÓN", number("dilation")],
              ["BORRAMIENTO", number("effacement")],
              ["PLANO", station],
              ["PELVIS VIABLE", answer.pelvis],
              ["SANGRADO VAGINAL", answer.bleeding],
            ],
          ]}
        />
        <Marks widths={[11, 89]} rows={[[["SCORE MAMÁ", number("score")]]]} />
      </div>
      <Lines least={2} of={pregnancy?.note ? [pregnancy.note] : []} />
    </Titled>
  );
};

function Diagnoses({ title, of }: { title: string; of: Filled["presumptive"] }) {
  return (
    <section className="block">
      <table>
        <Widths of={[6, 78, 16]} />
        <tbody>
          <tr>
            <td colSpan={2} className="left" style={{ background: "#ccf", fontSize: "8.5pt" }}>
              <b>{title}</b>
            </td>
            <td style={{ background: "#ccf" }}>CIE</td>
          </tr>
          {Array.from({ length: Math.max(3, of.length) }, (_, at) => (
            <tr key={at} className="in">
              <th>{at + 1}.</th>
              <td className="left">{of[at]?.name}</td>
              <td>{of[at]?.code}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const Leaving = ({ of: { leaving } }: { of: Filled }) => {
  const on = (one: Left) => leaving.marked.includes(one);
  return (
    <section className="block whole">
      <div className="title">
        <b>O. CONDICIÓN AL EGRESO DE EMERGENCIA</b>
      </div>
      <Marks
        widths={even(7, 3)}
        rows={[
          [
            ["VIVO", on("alive")],
            ["ESTABLE", on("stable")],
            ["INESTABLE", on("unstable")],
            ["FALLECIDO", on("died")],
            ["ALTA DEFINITIVA", on("home")],
            ["CONSULTA EXTERNA", on("outpatient")],
            ["OBSERVACIÓN DE EMERGENCIA", on("observation")],
          ],
        ]}
      />
      <Marks
        widths={[...even(7, 3).slice(0, 8), 12, 100 - 12 - 400 / 7]}
        rows={[
          [
            ["HOSPITALIZACIÓN", on("ward")],
            ["REFERENCIA", on("referral")],
            ["REFERENCIA INVERSA", on("back")],
            ["DERIVACIÓN", on("derivation")],
            ["ESTABLECIMIENTO", leaving.place],
          ],
        ]}
      />
      <table>
        <Widths of={[88, 12]} />
        <tbody>
          <tr>
            <th style={{ textAlign: "left" }}>OBSERVACIONES</th>
            <th>DÍAS DE REPOSO</th>
          </tr>
          <tr className="in">
            <td className="left" style={{ whiteSpace: "pre-line" }}>
              {leaving.lines.join("\n")}
            </td>
            <td>{leaving.days}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
};

/** What the form of 2008 asked and the official one does not. */
const Besides = ({ of: { extra } }: { of: Filled }) => (
  <div className="side">
    <p className="note">
      <b>COMPLEMENTO. No es parte del formulario oficial SNS-MSP / HCU-form.008 / 2021.</b> Recoge
      lo que pedía el formulario 008 de 2008 y el triaje, que el de 2021 no incluye.
    </p>
    <Block title="ADMISIÓN Y CAUSA">
      <Said
        widths={[12, 22, 33, 33]}
        of={[
          ["ZONA", extra.zone],
          ["ÚLTIMO AÑO APROBADO", extra.schoolYear],
          ["EMPRESA DONDE TRABAJA", extra.workplace],
          ["REFERIDO DE", extra.sentBy],
        ]}
      />
      <Said
        widths={[24, 14, 18, 16, 28]}
        of={[
          ["CAUSA", extra.cause],
          ["GRUPO SANGUÍNEO", extra.blood],
          ["VALOR ALCOCHECK", extra.alcohol],
          ["VÍA AÉREA", extra.airway],
          ["SERVICIO DE REFERENCIA", extra.service],
        ]}
      />
    </Block>
    <Block title="ANTECEDENTES PSIQUIÁTRICOS">
      <Lines least={1} of={extra.mind ? [extra.mind] : []} />
    </Block>
    <Block title="TRIAJE">
      <Lines least={2} of={extra.triages} />
    </Block>
    <Block title="SIGNOS VITALES, TODAS LAS TOMAS">
      <table>
        <Widths of={[22, 20, 16, 14, 14, 14]} />
        <tbody>
          <tr>
            {[
              "FECHA Y HORA",
              "TEMPERATURA (°C)",
              "PRESIÓN (mmHg)",
              "PULSO / min",
              "RESPIRACIÓN / min",
              "PULSIOXIMETRÍA (%)",
            ].map((name) => (
              <th key={name}>{name}</th>
            ))}
          </tr>
          {(extra.takes.length ? extra.takes : [Array.from({ length: 6 }, () => "")]).map(
            (take, row) => (
              <tr key={row} className="in">
                {take.map((value, at) => (
                  <td key={at}>{value}</td>
                ))}
              </tr>
            ),
          )}
        </tbody>
      </table>
    </Block>
    <Block title="LOCALIZACIÓN DE LESIONES">
      <div className="whole">
        <div className="body">
          <figure>
            <BodyMap side="front" injuries={extra.injuries} name="Por delante" />
            <figcaption>POR DELANTE</figcaption>
          </figure>
          <figure>
            <BodyMap side="back" injuries={extra.injuries} name="Por detrás" />
            <figcaption>POR DETRÁS</figcaption>
          </figure>
        </div>
      </div>
      <Lines least={3} of={extra.injuryLines} />
    </Block>
    <Block title="CAUSA DE MUERTE EN EMERGENCIA">
      <Lines least={1} of={extra.death ? [extra.death] : []} />
    </Block>
  </div>
);

export function Sheets({ of }: { of: Filled }) {
  const { start, event, signs, professional } = of;
  const rows = Array.from(
    { length: Math.max(7, of.medicines.length) },
    (_, at) => of.medicines[at],
  );
  return (
    <>
      <div className="side tight">
        <Block title="A. DATOS DEL ESTABLECIMIENTO">
          <Said
            widths={[23, 10, 23, 28, 16]}
            of={[
              ["INSTITUCIÓN DEL SISTEMA", of.institution],
              ["UNICÓDIGO", of.healthCode],
              ["ESTABLECIMIENTO DE SALUD", of.centre],
              ["NÚMERO DE HISTORIA CLÍNICA ÚNICA", of.history],
              ["NÚMERO DE ARCHIVO", of.file],
            ]}
          />
        </Block>
        <Admission of={of} />
        <Block title="C. INICIO DE ATENCIÓN">
          <Marks
            widths={[13, 14, 10, 10, 20, 4, 11, 4, 10, 4]}
            rows={[
              [
                ["FECHA (aaaa-mm-dd)", start.day],
                ["HORA (hh:mm)", start.time],
                ["CONDICIÓN DE LLEGADA: ESTABLE", start.coming === "stable"],
                ["INESTABLE", start.coming === "unstable"],
                ["FALLECIDO", start.coming === "dead"],
              ],
            ]}
          />
          <Lines least={1} of={[`MOTIVO DE ATENCIÓN: ${start.reason}`]} />
        </Block>
        <Block title="D. ACCIDENTE, VIOLENCIA, INTOXICACIÓN">
          <div className="whole">
            <Said
              widths={[14, 10, 32, 44]}
              of={[
                ["FECHA (aaaa-mm-dd)", event.day],
                ["HORA (hh:mm)", event.time],
                ["LUGAR DEL EVENTO", event.place],
                ["DIRECCIÓN DEL EVENTO", event.address],
              ]}
            />
            <Marks
              widths={even(8, 2.5)}
              rows={EVENTS.map((row) => [
                ...row.map(([id, name]): Cell => [name, event.kinds.includes(id)]),
                ...(row.length < 8 ? ([["", ""]] as const) : []),
              ])}
            />
            <Marks
              widths={[19, 4, 7, 4, 14, 4, 7, 4, 31, 6]}
              rows={[
                [
                  ["CUSTODIA POLICIAL: SI", event.custody === true],
                  ["NO", event.custody === false],
                  ["NOTIFICACIÓN: SI", event.notified === true],
                  ["NO", event.notified === false],
                  ["SUGESTIVO DE ALIENTO ALCOHÓLICO", event.breath],
                ],
              ]}
            />
          </div>
          <Lines least={3} of={event.note ? [event.note] : []} />
        </Block>
        <Titled
          title="E. ANTECEDENTES PATOLÓGICOS PERSONALES Y FAMILIARES"
          aside="MARCAR CON X EL NÚMERO CORRESPONDIENTE Y DESCRIBIR"
          box="NO APLICA"
          on={of.background.none}
        >
          <Numbered
            names={count(HISTORY_008)}
            rows={2}
            widths={Array.from({ length: 5 }, () => [2.6, 14.4, 3]).flat()}
            marked={(id) => of.background.marked.includes(Number(id))}
          />
          <Lines least={4} of={of.background.lines} />
        </Titled>
        <Block title="F. ENFERMEDAD O PROBLEMA ACTUAL">
          <Lines least={8} of={of.illness ? [of.illness] : []} />
        </Block>
        <footer>
          <span>SNS-MSP / HCU-form.008 / 2021</span>
          <b>EMERGENCIA (1)</b>
        </footer>
      </div>
      <div className="side tight">
        <Block title="G. CONSTANTES VITALES Y ANTROPOMETRÍA">
          <div className="whole">
            <Marks
              widths={[16, 4, 15, 12, 9, 8, 14, 8, 8, 6]}
              rows={[
                [
                  ["SIN CONSTANTES VITALES", signs.none],
                  ["PRESIÓN ARTERIAL (mmHg)", signs.pressure],
                  ["PULSO / min", signs.pulse],
                  ["FRECUENCIA RESPIRATORIA / min", signs.breaths],
                  ["TALLA (cm)", signs.height],
                ],
              ]}
            />
            <Marks
              widths={[14, 8, 17, 9, 9, 9, 18, 16]}
              rows={[
                [
                  ["PULSIOXIMETRÍA (%)", signs.oxygen],
                  ["PERÍMETRO CEFÁLICO (cm)", signs.head],
                  ["PESO (kg)", signs.weight],
                  ["GLICEMIA CAPILAR (mg/dl)", signs.glucose],
                ],
              ]}
            />
            <Marks
              widths={[15, 4, 9, 4, 9, 4, 10, 10, 10, 10, 10, 5]}
              rows={[
                [
                  ["GLASGOW INICIAL: OCULAR (4)", signs.eyes],
                  ["VERBAL (5)", signs.verbal],
                  ["MOTORA (6)", signs.motor],
                  ["REACCIÓN PUPILA DER.", signs.right],
                  ["REACCIÓN PUPILA IZQ.", signs.left],
                  ["T. LLENADO CAPILAR", signs.refill],
                ],
              ]}
            />
          </div>
        </Block>
        <Block title="H. EXAMEN FÍSICO" aside="MARCAR “X” CUANDO PRESENTE PATOLOGÍA Y DESCRIBA">
          <Numbered
            names={count(REGIONAL_002.map(([name]) => name))}
            rows={3}
            widths={Array.from({ length: 5 }, () => [2.6, 14.4, 3]).flat()}
            marked={(id) => of.exam.marked.includes(id)}
          />
          <Lines least={6} of={of.exam.lines} />
        </Block>
        <Block title="I. EXAMEN FÍSICO DE TRAUMA / CRÍTICO">
          <Lines least={3} of={of.trauma ? [of.trauma] : []} />
        </Block>
        <Pregnancy of={of} />
        <Titled title="K. EXÁMENES COMPLEMENTARIOS" box="NO APLICA" on={of.tests.none}>
          <div className="ten">
            <Numbered
              names={count(TESTS)}
              rows={2}
              widths={Array.from({ length: 8 }, () => [1.9, 8.8, 1.8]).flat()}
              marked={(id) => of.tests.marked.includes(Number(id))}
            />
          </div>
          <Lines least={2} of={of.tests.lines} />
        </Titled>
        <div className="pair">
          <Diagnoses title="L. DIAGNÓSTICOS PRESUNTIVOS" of={of.presumptive} />
          <Diagnoses title="M. DIAGNÓSTICOS DEFINITIVOS" of={of.definitive} />
        </div>
        <Block title="N. PLAN DE TRATAMIENTO">
          <table>
            <Widths of={[3, 44, 12, 12, 22, 7]} />
            <tbody>
              <tr>
                <th colSpan={2}>MEDICAMENTOS</th>
                <th>VÍA</th>
                <th>DOSIS</th>
                <th>POSOLOGÍA</th>
                <th>DÍAS</th>
              </tr>
              {rows.map((one, at) => (
                <tr key={at}>
                  <th>{at + 1}.</th>
                  <td className="left">{one?.name}</td>
                  <td>{one?.route}</td>
                  <td>{one?.dose}</td>
                  <td>{one?.every}</td>
                  <td>{one?.days}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Lines least={3} of={of.plan} />
        </Block>
        <Leaving of={of} />
        <section className="block whole">
          <div className="title">
            <b>P. DATOS DEL PROFESIONAL RESPONSABLE</b>
          </div>
          <Said
            widths={[15, 10, 27, 25, 23]}
            of={[
              ["FECHA (aaaa-mm-dd)", of.day],
              ["HORA (hh:mm)", of.time],
              ["PRIMER NOMBRE", professional.given],
              ["PRIMER APELLIDO", professional.family],
              ["SEGUNDO APELLIDO", professional.family2],
            ]}
          />
          <Said
            sign
            widths={[22, 36, 42]}
            of={[
              ["NÚMERO DE DOCUMENTO DE IDENTIFICACIÓN", professional.card],
              ["FIRMA", professional.signs],
              ["SELLO", ""],
            ]}
          />
        </section>
        <footer>
          <span>SNS-MSP / HCU-form.008 / 2021</span>
          <b>EMERGENCIA (2)</b>
        </footer>
      </div>
      <Besides of={of} />
    </>
  );
}
