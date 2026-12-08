import { rotateRings, type Ring } from "@/lib/geom";
import { formatMm } from "@/lib/format";
import {
  ANGLE_STEPS,
  partSize,
  settingsError,
  usableField,
  type NestResult,
  type Part,
  type Placement,
  type RotationMode,
  type SheetSettings,
  type SheetStats,
  type Unplaced,
} from "@/lib/model";
import { buildIntegral, dilate, maskHits, maskSize, rasterize, rectOccupied, type Mask } from "@/lib/raster";

export class NestCancelled extends Error {
  constructor() {
    super("Раскладка остановлена");
    this.name = "NestCancelled";
  }
}

export type NestProgress = {
  placed: number;
  total: number;
  sheet: number;
};

export type NestControl = {
  onProgress?: (progress: NestProgress) => void;
  shouldCancel?: () => boolean;
};

type Variant = {
  rotation: number;
  outers: Ring[];
  width: number;
  height: number;
  rectangular: boolean;
  slop: number;
  mask: Mask;
};

type WorkingSheet = {
  index: number;
  count: number;
  area: number;
  usedRight: number;
  usedBottom: number;
  cols: number;
  rows: number;
  solid: Uint8Array;
  slop: Float32Array;
};

type Spot = {
  variant: Variant;
  ix: number;
  iy: number;
  x: number;
  y: number;
  maxRight: number;
  maxBottom: number;
};

function rotationAngles(part: Part, mode: RotationMode, angleStep: number): number[] {
  if (mode === "none" || !part.allowRotate) return [0];
  if (mode === "quarter") {
    if (!part.rectangular) return [0, 90, 180, 270];
    const size = partSize(part);
    return Math.abs(size.width - size.height) < 0.05 ? [0] : [0, 90];
  }
  const step = ANGLE_STEPS.includes(angleStep as (typeof ANGLE_STEPS)[number]) ? angleStep : 15;
  const angles: number[] = [];
  for (let angle = 0; angle < 360; angle += step) angles.push(angle);
  return angles;
}

function prepareVariants(part: Part, settings: SheetSettings): Variant[] {
  const scale = part.scale;
  const scaled = part.baseOuters.map((ring) => ring.map((p) => ({ x: p.x * scale, y: p.y * scale })));
  const size = partSize(part);
  const slop = part.slop * scale;
  return rotationAngles(part, settings.rotationMode, settings.angleStep).map((rotation) => {
    const turned = rotateRings(scaled, rotation, size.width, size.height);
    const { cols, rows } = maskSize(turned.width, turned.height, settings.step);
    return {
      rotation,
      outers: turned.rings,
      width: turned.width,
      height: turned.height,
      rectangular: part.rectangular && rotation % 90 === 0,
      slop,
      mask: { cells: rasterize(turned.rings, cols, rows, settings.step), cols, rows },
    };
  });
}

function fitsField(variant: Variant, usableW: number, usableH: number): boolean {
  return variant.width <= usableW + 1e-3 && variant.height <= usableH + 1e-3;
}

function packArea(spot: Spot): number {
  return spot.maxRight * spot.maxBottom;
}

function packSide(spot: Spot): number {
  return Math.max(spot.maxRight, spot.maxBottom);
}

function better(a: Spot, b: Spot): boolean {
  const sideA = packSide(a);
  const sideB = packSide(b);
  if (Math.abs(sideA - sideB) > 0.5) return sideA < sideB;
  const areaA = packArea(a);
  const areaB = packArea(b);
  if (Math.abs(areaA - areaB) > 1) return areaA < areaB;
  if (Math.abs(a.y - b.y) > 0.01) return a.y < b.y;
  return a.x < b.x;
}

function emptySheet(index: number, settings: SheetSettings): WorkingSheet {
  const usableW = settings.width - 2 * settings.margin;
  const usableH = settings.height - 2 * settings.margin;
  const cols = Math.max(1, Math.ceil(usableW / settings.step - 1e-9));
  const rows = Math.max(1, Math.ceil(usableH / settings.step - 1e-9));
  return {
    index,
    count: 0,
    area: 0,
    usedRight: settings.margin,
    usedBottom: settings.margin,
    cols,
    rows,
    solid: new Uint8Array(cols * rows),
    slop: new Float32Array(cols * rows),
  };
}

async function findBest(
  variants: Variant[],
  sheet: WorkingSheet,
  settings: SheetSettings,
  control: NestControl | undefined,
  placed: number,
  total: number,
): Promise<Spot | null> {
  const step = settings.step;
  const margin = settings.margin;
  const usableW = settings.width - 2 * margin;
  const usableH = settings.height - 2 * margin;
  const slop = variants[0]?.slop ?? 0;
  const blocked = dilate(sheet.solid, sheet.slop, sheet.cols, sheet.rows, settings.gap, slop, step);
  const integral = buildIntegral(blocked, sheet.cols, sheet.rows);
  let best: Spot | null = null;
  const cooperative = Boolean(control?.onProgress || control?.shouldCancel);
  let lastYield = performance.now();

  for (const variant of variants) {
    if (!fitsField(variant, usableW, usableH)) continue;
    const maxIx = Math.max(0, Math.floor((usableW - variant.width) / step + 1e-6));
    const maxIy = Math.max(0, Math.floor((usableH - variant.height) / step + 1e-6));

    for (let iy = 0; iy <= maxIy; iy++) {
      if (cooperative && iy % 8 === 0 && performance.now() - lastYield > 28) {
        control?.onProgress?.({ placed, total, sheet: sheet.index + 1 });
        await new Promise((resolve) => setTimeout(resolve, 0));
        lastYield = performance.now();
        if (control?.shouldCancel?.()) throw new NestCancelled();
      }

      const y = margin + iy * step;
      const maxBottom = Math.max(sheet.usedBottom, y + variant.height);
      if (best) {
        const minRight = Math.max(sheet.usedRight, margin + variant.width);
        if (Math.max(maxBottom, minRight) > packSide(best) + 0.5) break;
      }

      for (let ix = 0; ix <= maxIx; ix++) {
        const x = margin + ix * step;
        if (x + variant.width > settings.width - margin + 1e-3) break;
        const maxRight = Math.max(sheet.usedRight, x + variant.width);
        const side = Math.max(maxRight, maxBottom);
        if (best && side > packSide(best) + 0.5) break;
        if (best && Math.abs(side - packSide(best)) <= 0.5) {
          const area = maxRight * maxBottom;
          if (area > packArea(best) + 1) break;
          if (
            Math.abs(area - packArea(best)) <= 1 &&
            (y > best.y + 0.01 || (Math.abs(y - best.y) <= 0.01 && x >= best.x - 0.01))
          ) {
            continue;
          }
        }

        if (ix + variant.mask.cols > sheet.cols || iy + variant.mask.rows > sheet.rows) continue;
        const bboxBlocked = rectOccupied(integral, sheet.cols, ix, iy, variant.mask.cols, variant.mask.rows);
        if (bboxBlocked && variant.rectangular) continue;
        if (bboxBlocked && maskHits(variant.mask.cells, variant.mask.cols, variant.mask.rows, ix, iy, blocked, sheet.cols, sheet.rows)) {
          continue;
        }

        const spot: Spot = { variant, ix, iy, x, y, maxRight, maxBottom };
        if (!best || better(spot, best)) best = spot;
      }
    }
  }

  return best;
}

function stamp(sheet: WorkingSheet, variant: Variant, ix: number, iy: number, step: number) {
  const painted = rasterize(variant.outers, sheet.cols, sheet.rows, step, ix * step, iy * step);
  for (let i = 0; i < painted.length; i++) {
    if (!painted[i]) continue;
    sheet.solid[i] = 1;
    sheet.slop[i] = variant.slop;
  }
}

export async function nestLayout(parts: Part[], settings: SheetSettings, control?: NestControl): Promise<NestResult> {
  const error = settingsError(settings);
  if (error) throw new Error(error);
  const cells = (settings.width / settings.step) * (settings.height / settings.step);
  if (cells > 20_000_000) {
    throw new Error("Для такого листа шаг слишком мелкий. Выберите 2 или 5 мм.");
  }

  const jobs: Array<{ part: Part; instance: number; area: number }> = [];
  for (const part of parts) {
    const quantity = Math.floor(part.quantity);
    if (quantity < 1) continue;
    if (quantity > 500) throw new Error(`У «${part.name}» не больше 500 штук за один расчёт.`);
    const area = partSize(part).area;
    for (let instance = 1; instance <= quantity; instance++) jobs.push({ part, instance, area });
  }
  if (jobs.length > 2000) throw new Error("За один расчёт можно разложить не больше 2000 экземпляров.");

  jobs.sort((a, b) => {
    if (Math.abs(b.area - a.area) > 0.01) return b.area - a.area;
    const am = Math.max(a.part.baseWidth, a.part.baseHeight) * a.part.scale;
    const bm = Math.max(b.part.baseWidth, b.part.baseHeight) * b.part.scale;
    if (Math.abs(bm - am) > 0.01) return bm - am;
    if (a.part.id !== b.part.id) return a.part.id < b.part.id ? -1 : 1;
    return a.instance - b.instance;
  });

  const sheets: WorkingSheet[] = [];
  const placements: Placement[] = [];
  const unplaced = new Map<string, Unplaced>();
  const field = usableField(settings);
  let placed = 0;

  const remember = (part: Part, reason: string) => {
    const current = unplaced.get(part.id);
    if (current) current.count += 1;
    else unplaced.set(part.id, { partId: part.id, count: 1, reason });
  };

  for (const job of jobs) {
    if (control?.shouldCancel?.()) throw new NestCancelled();
    const variants = prepareVariants(job.part, settings);
    if (!variants.some((variant) => fitsField(variant, field.width, field.height))) {
      remember(job.part, `Больше свободного поля ${formatMm(field.width, 0)}×${formatMm(field.height, 0)} мм.`);
      continue;
    }

    let spot: Spot | null = null;
    let sheet: WorkingSheet | null = null;
    for (const existing of sheets) {
      spot = await findBest(variants, existing, settings, control, placed, jobs.length);
      if (spot) {
        sheet = existing;
        break;
      }
    }

    if (!spot || !sheet) {
      if (sheets.length >= 300) {
        remember(job.part, "Достигнут предел в 300 листов.");
        continue;
      }
      const fresh = emptySheet(sheets.length, settings);
      spot = await findBest(variants, fresh, settings, control, placed, jobs.length);
      if (!spot) {
        remember(job.part, "Не удалось найти место даже на пустом листе.");
        continue;
      }
      sheets.push(fresh);
      sheet = fresh;
    }

    const variant = spot.variant;
    stamp(sheet, variant, spot.ix, spot.iy, settings.step);
    sheet.count += 1;
    sheet.area += job.area;
    sheet.usedRight = Math.max(sheet.usedRight, spot.x + variant.width);
    sheet.usedBottom = Math.max(sheet.usedBottom, spot.y + variant.height);
    placements.push({
      partId: job.part.id,
      instance: job.instance,
      sheet: sheet.index,
      x: spot.x,
      y: spot.y,
      rotation: variant.rotation,
      width: variant.width,
      height: variant.height,
    });
    placed += 1;
    control?.onProgress?.({ placed, total: jobs.length, sheet: sheet.index + 1 });
  }

  const sheetArea = settings.width * settings.height;
  const stats: SheetStats[] = sheets.map((sheet) => ({
    index: sheet.index,
    count: sheet.count,
    area: sheet.area,
    utilization: sheetArea > 0 ? sheet.area / sheetArea : 0,
    usedRight: sheet.count ? sheet.usedRight : 0,
    usedBottom: sheet.count ? sheet.usedBottom : 0,
  }));
  const totalArea = stats.reduce((sum, sheet) => sum + sheet.area, 0);
  const sheetCount = stats.length;

  return {
    placements,
    unplaced: [...unplaced.values()],
    sheetCount,
    sheets: stats,
    utilization: sheetCount > 0 && sheetArea > 0 ? totalArea / (sheetArea * sheetCount) : 0,
    step: settings.step,
  };
}
