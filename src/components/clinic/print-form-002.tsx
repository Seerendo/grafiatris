import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { printSheet } from "@/app/print";
import { form002, type Form002, type Form002Source } from "@/domain/clinic-form-002";
import { Sheets } from "./Form002";
import { timeOf } from "./nursing-draft";
import { dayAt } from "./when";

/** A block that is written beyond its lines grows, and what follows goes on another sheet. */
const CSS = `
@page{size:A4 portrait;margin:9mm 11mm}
body{font:7.5pt/1.15 Arial,Helvetica,sans-serif;color:#000}
.side+.side{break-before:page}
.block{border:.5mm solid #555;margin-bottom:2.4mm}
.title{display:flex;align-items:center;justify-content:space-between;gap:3mm;background:#ccf;padding:.4mm .8mm;break-after:avoid}
.title b{font-size:10.5pt}.title small{font-size:5.5pt;text-align:right}
table{width:100%;border-collapse:collapse;table-layout:fixed}
td,th{border:.25mm solid #555;padding:.4mm .7mm;text-align:center;overflow-wrap:anywhere}
.block>table>tbody>tr>*:first-child{border-left:0}.block>table>tbody>tr>*:last-child{border-right:0}
th{background:#cfc;font-weight:bold;font-size:6.2pt}
.blue th{background:#9cf}
tr{break-inside:avoid}
.in td{height:6mm}
.boxes th{font-size:5.3pt;overflow-wrap:normal;font-weight:normal;text-align:left;height:4mm}
.boxes{break-inside:avoid;break-after:avoid}
.ten th{font-size:4.6pt;padding:.3mm .4mm}
.boxes td{font-weight:bold;font-size:8pt;padding:0}
.lines{border-top:.25mm solid #555;min-height:calc(var(--n)*5.6mm);line-height:5.6mm;padding:0 1mm;font-size:8pt;overflow-wrap:anywhere;white-space:pre-line;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='56' preserveAspectRatio='none' viewBox='0 0 200 56'%3E%3Cpath d='M0 55h200' stroke='%23999' stroke-width='2'/%3E%3C/svg%3E") 0 0/20mm 5.6mm}
.lines p{margin:0}
.up th{height:17mm;padding:0}.up span{writing-mode:vertical-rl;transform:rotate(180deg);max-height:16mm}
.left{text-align:left}
.sign td{height:15mm;vertical-align:bottom}
footer{display:flex;justify-content:space-between;font-weight:bold;font-size:6.5pt}footer b{font-size:10pt}
`;

/** As CSS says it, and closing neither its string nor the style it is in. */
const quoted = (text: string) =>
  `"${text.replace(/[^\p{L}\p{N} .,:·-]/gu, (one) => `\\${one.codePointAt(0)!.toString(16)} `)}"`;
/** Whose each sheet is, for one that gets loose. */
const foot = ({ names: [family, family2, ...given], history }: Form002) =>
  `@page{@bottom-left{font:6.5pt Arial,sans-serif;content:${quoted(
    [[family, family2, ...given].filter(Boolean).join(" "), history].filter(Boolean).join(" · "),
  )}}@bottom-right{font:6.5pt Arial,sans-serif;content:counter(page) " / " counter(pages)}}`;

/** Printed, and what it went without. */
export function printForm002(source: Form002Source): Form002["gaps"] {
  const filled = form002(source, { day: dayAt, time: timeOf });
  const box = document.createElement("div");
  const root = createRoot(box);
  flushSync(() => root.render(<Sheets of={filled} />));
  printSheet(box.innerHTML, `Formulario 002 ${filled.file}`.trim(), CSS + foot(filled));
  root.unmount();
  return filled.gaps;
}
