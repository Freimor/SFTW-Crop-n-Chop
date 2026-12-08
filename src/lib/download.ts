import JSZip from "jszip";
import { sheetDxf } from "@/lib/export-dxf";
import { layoutPdf } from "@/lib/export-pdf";
import { sheetSvg } from "@/lib/export-svg";
import { sanitizeProjectName, sheetExportName } from "@/lib/filenames";
import { serializeProject, type ProjectFile } from "@/lib/project";
import type { NestResult, Part, SheetSettings } from "@/lib/model";

export type ExportFormat = "svg" | "pdf" | "dxf";

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

async function sheetBlob(
  format: ExportFormat,
  parts: Part[],
  result: NestResult,
  settings: SheetSettings,
  sheetIndex: number,
): Promise<Blob> {
  if (format === "svg") return new Blob([sheetSvg(parts, result, settings, sheetIndex)], { type: "image/svg+xml" });
  if (format === "dxf") return new Blob([sheetDxf(parts, result, settings, sheetIndex)], { type: "application/dxf" });
  const bytes = await layoutPdf(parts, result, settings, sheetIndex);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: "application/pdf" });
}

export async function downloadSheets(
  format: ExportFormat,
  projectName: string,
  parts: Part[],
  result: NestResult,
  settings: SheetSettings,
  date = new Date(),
) {
  const count = Math.max(result.sheetCount, 1);
  if (count === 1) {
    const blob = await sheetBlob(format, parts, result, settings, 0);
    downloadBlob(blob, sheetExportName(projectName, 0, format, date));
    return;
  }
  const zip = new JSZip();
  for (let sheet = 0; sheet < count; sheet++) {
    const blob = await sheetBlob(format, parts, result, settings, sheet);
    zip.file(sheetExportName(projectName, sheet, format, date), blob);
  }
  const archive = await zip.generateAsync({ type: "blob" });
  const stamp = sheetExportName(projectName, 0, format, date).replace(/_01\.[^.]+$/, "");
  downloadBlob(archive, `${stamp}.zip`);
}

export function downloadProject(project: ProjectFile) {
  const blob = new Blob([serializeProject(project)], { type: "application/json" });
  downloadBlob(blob, `${sanitizeProjectName(project.name)}.raskroy.json`);
}
