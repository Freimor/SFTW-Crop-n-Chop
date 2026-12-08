import {
  boundsOf,
  bufferPolyline,
  classifyRings,
  curvesToRings,
  isAabbRect,
  ringArea,
  simplifyClosed,
  translateCurves,
  type CurveSeg,
  type Ring,
  type Rotation,
} from "@/lib/geom";

export type { CurveSeg, Ring, Rotation };

export const PALETTE = [
  "#c2410c",
  "#0f766e",
  "#1d4ed8",
  "#a16207",
  "#7c3aed",
  "#3f6212",
  "#be123c",
  "#0369a1",
];

export type Part = {
  id: string;
  name: string;
  quantity: number;
  allowRotate: boolean;
  baseOuters: Ring[];
  baseWidth: number;
  baseHeight: number;
  baseArea: number;
  curves: CurveSeg[];
  /** Extra millimeters kept around approximated curves. */
  slop: number;
  rectangular: boolean;
  scale: number;
  color: string;
  warnings: string[];
};

export type RotationMode = "none" | "quarter" | "free";

export type SheetSettings = {
  width: number;
  height: number;
  margin: number;
  gap: number;
  rotationMode: RotationMode;
  angleStep: number;
  step: number;
  includeOutline: boolean;
  showLabels: boolean;
  showMargin: boolean;
  showGrid: boolean;
};

export const DEFAULT_SETTINGS: SheetSettings = {
  width: 1220,
  height: 2440,
  margin: 10,
  gap: 5,
  rotationMode: "quarter",
  angleStep: 5,
  step: 2,
  includeOutline: false,
  showLabels: true,
  showMargin: true,
  showGrid: true,
};

export type Placement = {
  partId: string;
  instance: number;
  sheet: number;
  x: number;
  y: number;
  rotation: Rotation;
  width: number;
  height: number;
};

export type Unplaced = {
  partId: string;
  count: number;
  reason: string;
};

export type SheetStats = {
  index: number;
  count: number;
  area: number;
  utilization: number;
  usedRight: number;
  usedBottom: number;
};

export type NestResult = {
  placements: Placement[];
  unplaced: Unplaced[];
  sheetCount: number;
  sheets: SheetStats[];
  utilization: number;
  step: number;
};

export type SheetPreset = {
  id: string;
  name: string;
  width: number;
  height: number;
};

export const SHEET_PRESETS: SheetPreset[] = [
  { id: "h2d-cut", name: "Bambu H2D Cutting", width: 300, height: 285 },
  { id: "h2d-laser-10", name: "Bambu H2D Laser 10 Вт", width: 310, height: 270 },
  { id: "h2d-laser-40", name: "Bambu H2D Laser 40 Вт", width: 310, height: 250 },
  { id: "ply-1220", name: "Фанера 1220×2440", width: 1220, height: 2440 },
  { id: "ply-1525", name: "Фанера 1525×1525", width: 1525, height: 1525 },
  { id: "ply-1500", name: "Фанера 1500×3000", width: 1500, height: 3000 },
  { id: "ldsp", name: "ЛДСП 1830×2750", width: 1830, height: 2750 },
  { id: "acrylic", name: "Акрил 2050×3050", width: 2050, height: 3050 },
  { id: "a3", name: "А3 297×420", width: 297, height: 420 },
  { id: "a4", name: "А4 210×297", width: 210, height: 297 },
];

export type UnitMode = "auto" | "mm" | "cm" | "in" | "pt" | "px";
export type SplitMode = "auto" | "file" | "groups" | "shapes";

let colorCursor = 0;
let idCursor = 0;

export function takeColor(): string {
  const color = PALETTE[colorCursor % PALETTE.length];
  colorCursor += 1;
  return color;
}

export function nextPartId(): string {
  idCursor += 1;
  return `p${Date.now().toString(36)}-${idCursor.toString(36)}`;
}

export function partSize(part: Part): { width: number; height: number; area: number } {
  return {
    width: part.baseWidth * part.scale,
    height: part.baseHeight * part.scale,
    area: part.baseArea * part.scale * part.scale,
  };
}

export function settingsError(settings: SheetSettings): string | null {
  if (!(settings.width > 0) || !(settings.height > 0)) return "Укажите размер листа.";
  if (settings.width > 20000 || settings.height > 20000) return "Лист больше 20 метров — уменьшите размер.";
  if (settings.margin < 0 || settings.gap < 0) return "Отступ и зазор не могут быть отрицательными.";
  if (settings.margin * 2 >= settings.width || settings.margin * 2 >= settings.height) {
    return "Отступ от края больше половины листа.";
  }
  if (settings.step !== 1 && settings.step !== 2 && settings.step !== 5) return "Шаг укладки: 1, 2 или 5 мм.";
  return null;
}

export function usableField(settings: SheetSettings): { width: number; height: number } {
  return {
    width: settings.width - 2 * settings.margin,
    height: settings.height - 2 * settings.margin,
  };
}

export function createPart(input: {
  name: string;
  curves: CurveSeg[];
  id?: string;
  color?: string;
  quantity?: number;
  allowRotate?: boolean;
  warnings?: string[];
}): Part | null {
  const { closed, open } = curvesToRings(input.curves, 0.12);
  const buffers = open.flatMap((line) => bufferPolyline(line, 0.4));
  const { outers, holes } = classifyRings(closed);
  const collision = [...outers, ...buffers];
  if (collision.length === 0) return null;

  const box = boundsOf(collision.flat());
  if (box.width < 0.05 || box.height < 0.05) return null;

  const shift = (ring: Ring): Ring => ring.map((p) => ({ x: p.x - box.minX, y: p.y - box.minY }));
  let slop = input.curves.some((seg) => seg.t === "C") ? 0.3 : 0;
  const simplified = collision.map(shift).map((ring) => {
    if (ring.length > 28) {
      slop = Math.max(slop, 0.45);
      return simplifyClosed(ring, 0.22);
    }
    return ring;
  });

  const solidArea = outers.reduce((sum, ring) => sum + Math.abs(ringArea(ring)), 0);
  const holeArea = holes.reduce((sum, ring) => sum + Math.abs(ringArea(ring)), 0);
  const rectangular = simplified.length === 1 && slop === 0 && isAabbRect(simplified[0]);

  return {
    id: input.id ?? nextPartId(),
    name: input.name.trim().slice(0, 80) || "Деталь",
    quantity: input.quantity && input.quantity > 0 ? Math.min(500, Math.floor(input.quantity)) : 1,
    allowRotate: input.allowRotate ?? true,
    baseOuters: simplified,
    baseWidth: box.width,
    baseHeight: box.height,
    baseArea: Math.max(0, solidArea - holeArea),
    curves: translateCurves(input.curves, -box.minX, -box.minY),
    slop,
    rectangular,
    scale: 1,
    color: input.color ?? takeColor(),
    warnings: input.warnings ?? [],
  };
}

export function withScale(part: Part, scale: number): Part {
  if (!(scale > 0) || !Number.isFinite(scale)) return part;
  return { ...part, scale };
}

export function withWidth(part: Part, width: number): Part {
  if (!(width > 0) || part.baseWidth <= 0) return part;
  return withScale(part, width / part.baseWidth);
}

export function layoutSignature(parts: Part[], settings: SheetSettings): string {
  const pieces = parts.map(
    (part) =>
      `${part.id}:${part.quantity}:${part.scale.toFixed(5)}:${part.allowRotate ? 1 : 0}:${part.baseWidth.toFixed(3)}:${part.baseOuters.length}`,
  );
  return [
    settings.width,
    settings.height,
    settings.margin,
    settings.gap,
    settings.rotationMode,
    settings.angleStep,
    settings.step,
    pieces.join("|"),
  ].join(";");
}
