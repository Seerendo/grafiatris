import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import type { ReactNode } from "react";
import { printSheet } from "@/app/print";
import type { FormHead } from "@/domain/clinic-form";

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
:is(.block,.whole)>table>tbody>tr>*:first-child{border-left:0}:is(.block,.whole)>table>tbody>tr>*:last-child{border-right:0}
th{background:#cfc;font-weight:bold;font-size:6.2pt}
.blue th{background:#9cf}
tr{break-inside:avoid}
.in td{height:6mm}
.boxes th{font-size:5.3pt;overflow-wrap:normal;font-weight:normal;text-align:left;height:4mm}
.boxes{break-inside:avoid;break-after:avoid}
.ten th{font-size:4.6pt;padding:.3mm .4mm}
.boxes td{font-weight:bold;font-size:8pt;padding:0}
.lines{border-top:.25mm solid #555;min-height:calc(var(--n)*var(--h,5.6mm));line-height:var(--h,5.6mm);padding:0 1mm;font-size:8pt;overflow-wrap:anywhere;white-space:pre-line;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='56' preserveAspectRatio='none' viewBox='0 0 200 56'%3E%3Cpath d='M0 55h200' stroke='%23999' stroke-width='2'/%3E%3C/svg%3E") 0 0/20mm var(--h,5.6mm)}
.lines p{margin:0}
.up th{height:17mm;padding:0}.up span{writing-mode:vertical-rl;transform:rotate(180deg);max-height:16mm}
.left{text-align:left}
.marks th{font-weight:normal;font-size:5.4pt;background:none;padding:.3mm .4mm;overflow-wrap:normal}.marks td{font-weight:bold;font-size:8pt;padding:0;height:4.6mm}
.marks .row th{background:#cfc;font-weight:bold}
.marks .said{font-weight:normal;font-size:7pt;padding:.3mm .7mm}
.whole{break-inside:avoid}
.pair{display:flex;gap:3mm}.pair>*{flex:1;min-width:0}
.body{display:flex;justify-content:center;gap:14mm;padding:2mm}.body figure{margin:0;width:38mm;text-align:center}.body svg{width:100%}
.note{margin:0 0 2.4mm;font-size:8pt}
.apply{display:inline-flex;align-items:center;gap:1mm;margin-left:3mm;white-space:nowrap}.apply i{width:4mm;height:3.2mm;border:.25mm solid #555;background:#fff;font:bold 7.5pt/3.2mm Arial,sans-serif;text-align:center}
.tight{--h:4.3mm}.tight .block{margin-bottom:1.3mm}.tight .title{padding:0 .8mm}.tight .title b{font-size:9pt}.tight .in td{height:4mm;padding:.1mm .7mm}.tight th{padding:.2mm .5mm;font-size:5.8pt}.tight .marks th{font-size:5.2pt;padding:.1mm .4mm}.tight .marks td,.tight .boxes th{height:3.9mm}.tight .boxes th{font-size:5.2pt;padding:.1mm .4mm}.tight .ten th{font-size:4.5pt}.tight .lines{font-size:7.5pt}.tight .sign td{height:11mm}
.sign td{height:15mm;vertical-align:bottom}
footer{display:flex;justify-content:space-between;font-weight:bold;font-size:6.5pt}footer b{font-size:10pt}
`;

/** As CSS says it, and closing neither its string nor the style it is in. */
const quoted = (text: string) =>
  `"${text.replace(/[^\p{L}\p{N} .,:·-]/gu, (one) => `\\${one.codePointAt(0)!.toString(16)} `)}"`;
/** Whose each sheet is, for one that gets loose. */
const foot = ({ names: [family, family2, ...given], history }: FormHead) =>
  `@page{@bottom-left{font:6.5pt Arial,sans-serif;content:${quoted(
    [[family, family2, ...given].filter(Boolean).join(" "), history].filter(Boolean).join(" · "),
  )}}@bottom-right{font:6.5pt Arial,sans-serif;content:counter(page) " / " counter(pages)}}`;

/** An official form, already filled in, on paper. */
export function printForm(number: string, filled: FormHead, sheets: ReactNode): void {
  const box = document.createElement("div");
  const root = createRoot(box);
  flushSync(() => root.render(sheets));
  printSheet(box.innerHTML, `Formulario ${number} ${filled.file}`.trim(), CSS + foot(filled));
  root.unmount();
}
