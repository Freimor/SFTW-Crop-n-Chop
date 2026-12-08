import JSZip from "jszip";
import { layoutPdf } from "@/lib/export-pdf";
import { sheetFileName, sheetSvg } from "@/lib/export-svg";
import type { NestResult, Part, SheetSettings } from "@/lib/model";

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadSheetSvg(parts: Part[], result: NestResult, settings: SheetSettings, sheetIndex: number) {
  const svg = sheetSvg(parts, result, settings, sheetIndex);
  downloadBlob(new Blob([svg], { type: "image/svg+xml" }), sheetFileName(sheetIndex));
}

export async function downloadAllSvg(parts: Part[], result: NestResult, settings: SheetSettings) {
  const zip = new JSZip();
  const count = Math.max(result.sheetCount, 1);
  for (let sheet = 0; sheet < count; sheet++) {
    zip.file(sheetFileName(sheet), sheetSvg(parts, result, settings, sheet));
  }
  const blob = await zip.generateAsync({ type: "blob" });
  downloadBlob(blob, "kroy-listy.zip");
}

export async function downloadPdf(parts: Part[], result: NestResult, settings: SheetSettings) {
  const bytes = await layoutPdf(parts, result, settings);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  downloadBlob(new Blob([copy], { type: "application/pdf" }), "kroy.pdf");
}
