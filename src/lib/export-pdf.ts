import { PDFDocument, rgb } from "pdf-lib";
import { curvesToD, placeCurves } from "@/lib/geom";
import type { NestResult, Part, SheetSettings } from "@/lib/model";

const MM = 72 / 25.4;

export async function layoutPdf(
  parts: Part[],
  result: NestResult,
  settings: SheetSettings,
  sheetIndex?: number,
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle("Crop 'n' Chop");
  doc.setSubject(`${settings.width}×${settings.height} мм`);
  const byId = new Map(parts.map((part) => [part.id, part]));
  const pageWidth = settings.width * MM;
  const pageHeight = settings.height * MM;
  const sheets =
    sheetIndex === undefined
      ? Array.from({ length: Math.max(result.sheetCount, 1) }, (_, index) => index)
      : [sheetIndex];

  for (const sheet of sheets) {
    const page = doc.addPage([pageWidth, pageHeight]);
    if (settings.includeOutline) {
      page.drawRectangle({
        x: 0,
        y: 0,
        width: pageWidth,
        height: pageHeight,
        borderColor: rgb(0.45, 0.45, 0.45),
        borderWidth: 0.15 * MM,
      });
    }
    const placed = result.placements.filter((placement) => placement.sheet === sheet);
    for (const placement of placed) {
      const part = byId.get(placement.partId);
      if (!part) continue;
      const d = curvesToD(
        placeCurves(part.curves, part.baseOuters, placement.rotation, part.baseWidth, part.baseHeight, part.scale, placement.x, placement.y),
      );
      if (!d) continue;
      page.drawSvgPath(d, {
        x: 0,
        y: pageHeight,
        scale: MM,
        borderColor: rgb(0.07, 0.07, 0.07),
        borderWidth: 0.15,
      });
    }
  }

  return doc.save();
}
