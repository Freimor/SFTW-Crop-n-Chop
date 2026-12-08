import { curvesToRings, placeCurves, type Pt } from "@/lib/geom";
import type { NestResult, Part, SheetSettings } from "@/lib/model";

function num(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

function polyline(points: Pt[], sheetHeight: number, closed: boolean): string {
  const body = [
    "0",
    "LWPOLYLINE",
    "8",
    "CUT",
    "90",
    String(points.length),
    "70",
    closed ? "1" : "0",
  ];
  for (const point of points) {
    body.push("10", num(point.x), "20", num(sheetHeight - point.y));
  }
  return body.join("\n");
}

export function sheetDxf(parts: Part[], result: NestResult, settings: SheetSettings, sheetIndex: number): string {
  const byId = new Map(parts.map((part) => [part.id, part]));
  const entities: string[] = [];
  if (settings.includeOutline) {
    entities.push(
      polyline(
        [
          { x: 0, y: 0 },
          { x: settings.width, y: 0 },
          { x: settings.width, y: settings.height },
          { x: 0, y: settings.height },
        ],
        settings.height,
        true,
      ),
    );
  }
  for (const placement of result.placements) {
    if (placement.sheet !== sheetIndex) continue;
    const part = byId.get(placement.partId);
    if (!part) continue;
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
    const geometry = curvesToRings(curves, 0.05);
    for (const ring of geometry.closed) entities.push(polyline(ring, settings.height, true));
    for (const ring of geometry.open) entities.push(polyline(ring, settings.height, false));
  }

  return [
    "0",
    "SECTION",
    "2",
    "HEADER",
    "9",
    "$INSUNITS",
    "70",
    "4",
    "9",
    "$MEASUREMENT",
    "70",
    "1",
    "0",
    "ENDSEC",
    "0",
    "SECTION",
    "2",
    "ENTITIES",
    ...entities.flatMap((entity) => entity.split("\n")),
    "0",
    "ENDSEC",
    "0",
    "EOF",
    "",
  ].join("\n");
}
