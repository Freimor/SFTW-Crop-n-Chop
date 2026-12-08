import { curvesToD, placeCurves } from "@/lib/geom";
import { xmlEscape } from "@/lib/format";
import type { NestResult, Part, SheetSettings } from "@/lib/model";

export function sheetSvg(parts: Part[], result: NestResult, settings: SheetSettings, sheetIndex: number): string {
  const byId = new Map(parts.map((part) => [part.id, part]));
  const placed = result.placements.filter((placement) => placement.sheet === sheetIndex);
  const body = placed
    .map((placement, index) => {
      const part = byId.get(placement.partId);
      if (!part) return "";
      const curves = placeCurves(
        part.curves,
        part.baseOuters,
        placement.rotation,
        part.baseWidth,
        part.baseHeight,
        part.scale,
        placement.x,
        placement.y,
      );
      const d = curvesToD(curves);
      if (!d) return "";
      const title = xmlEscape(`${part.name} ${placement.instance}`);
      return `  <g id="part-${index + 1}" data-name="${title}">\n    <title>${title}</title>\n    <path d="${d}" fill="none" stroke="#111111" stroke-width="0.2" stroke-linejoin="round" stroke-linecap="round"/>\n  </g>`;
    })
    .filter(Boolean)
    .join("\n");

  const outline = settings.includeOutline
    ? `  <g id="sheet-outline">\n    <rect x="0" y="0" width="${settings.width}" height="${settings.height}" fill="none" stroke="#777777" stroke-width="0.2"/>\n  </g>\n`
    : "";

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${settings.width}mm" height="${settings.height}mm" viewBox="0 0 ${settings.width} ${settings.height}">
  <!-- Контуры для резки. Линия — это траектория, обводка не добавляет припуск. -->
${outline}${body}
</svg>
`;
}

export function sheetFileName(sheetIndex: number): string {
  return `kroy-list-${String(sheetIndex + 1).padStart(2, "0")}.svg`;
}
