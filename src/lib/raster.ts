import { bboxGap, type Ring } from "@/lib/geom";

export type Mask = {
  cells: Uint8Array;
  cols: number;
  rows: number;
};

export function rasterize(rings: Ring[], cols: number, rows: number, step: number, offsetX = 0, offsetY = 0): Uint8Array {
  const cells = new Uint8Array(cols * rows);
  for (const ring of rings) fillRing(cells, ring, cols, rows, step, offsetX, offsetY);
  return cells;
}

export function maskSize(width: number, height: number, step: number): { cols: number; rows: number } {
  return {
    cols: Math.max(1, Math.ceil(width / step - 1e-9)),
    rows: Math.max(1, Math.ceil(height / step - 1e-9)),
  };
}

function markInside(cells: Uint8Array, x: number, y: number, cols: number, rows: number, step: number) {
  const ix = Math.floor((x - 1e-7) / step);
  const iy = Math.floor((y - 1e-7) / step);
  if (ix >= 0 && iy >= 0 && ix < cols && iy < rows) cells[iy * cols + ix] = 1;
}

function fillRing(cells: Uint8Array, ring: Ring, cols: number, rows: number, step: number, offsetX: number, offsetY: number) {
  if (ring.length < 3) return;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const x0 = a.x + offsetX;
    const y0 = a.y + offsetY;
    const x1 = b.x + offsetX;
    const y1 = b.y + offsetY;
    const length = Math.hypot(x1 - x0, y1 - y0);
    const samples = Math.max(1, Math.ceil(length / (step * 0.34)));
    for (let s = 0; s <= samples; s++) {
      const t = s / samples;
      markInside(cells, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, cols, rows, step);
    }
  }

  for (let iy = 0; iy < rows; iy++) {
    const y = (iy + 0.5) * step;
    const hits: number[] = [];
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const y1 = a.y + offsetY;
      const y2 = b.y + offsetY;
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        const t = (y - y1) / (y2 - y1);
        hits.push(a.x + offsetX + t * (b.x - a.x));
      }
    }
    hits.sort((p, q) => p - q);
    for (let k = 0; k + 1 < hits.length; k += 2) {
      let ix0 = Math.ceil(hits[k] / step - 0.5 - 1e-8);
      let ix1 = Math.floor(hits[k + 1] / step - 0.5 + 1e-8);
      if (ix0 < 0) ix0 = 0;
      if (ix1 >= cols) ix1 = cols - 1;
      for (let ix = ix0; ix <= ix1; ix++) cells[iy * cols + ix] = 1;
    }
  }
}

export function buildIntegral(grid: Uint8Array, cols: number, rows: number): Uint32Array {
  const stride = cols + 1;
  const integral = new Uint32Array(stride * (rows + 1));
  for (let y = 0; y < rows; y++) {
    let row = 0;
    for (let x = 0; x < cols; x++) {
      row += grid[y * cols + x];
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + row;
    }
  }
  return integral;
}

export function rectOccupied(integral: Uint32Array, cols: number, x: number, y: number, w: number, h: number): number {
  if (w <= 0 || h <= 0) return 0;
  const stride = cols + 1;
  const x2 = x + w;
  const y2 = y + h;
  return integral[y2 * stride + x2] - integral[y * stride + x2] - integral[y2 * stride + x] + integral[y * stride + x];
}

export function dilate(solid: Uint8Array, slop: Float32Array, cols: number, rows: number, gap: number, extra: number, step: number): Uint8Array {
  const forbidden = new Uint8Array(cols * rows);
  let maxSlop = 0;
  for (let i = 0; i < solid.length; i++) if (solid[i] && slop[i] > maxSlop) maxSlop = slop[i];
  if (maxSlop === 0 && gap <= 0 && extra <= 0) return solid.slice();

  const maxNeed = gap + maxSlop + extra;
  const maxReach = Math.max(0, Math.ceil(maxNeed / step));
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const index = y * cols + x;
      if (!solid[index]) continue;
      const need = gap + slop[index] + extra;
      if (need <= 0) {
        forbidden[index] = 1;
        continue;
      }
      const reach = Math.min(maxReach, Math.ceil(need / step));
      const x0 = Math.max(0, x - reach);
      const x1 = Math.min(cols - 1, x + reach);
      const y0 = Math.max(0, y - reach);
      const y1 = Math.min(rows - 1, y + reach);
      for (let yy = y0; yy <= y1; yy++) {
        for (let xx = x0; xx <= x1; xx++) {
          const apart = bboxGap(x * step, y * step, step, step, xx * step, yy * step, step, step);
          if (apart < need - 1e-4) forbidden[yy * cols + xx] = 1;
        }
      }
    }
  }
  return forbidden;
}

export function maskHits(mask: Uint8Array, maskCols: number, maskRows: number, ix: number, iy: number, blocked: Uint8Array, cols: number, rows: number): boolean {
  for (let dy = 0; dy < maskRows; dy++) {
    const sy = iy + dy;
    if (sy < 0 || sy >= rows) return true;
    const maskRow = dy * maskCols;
    const sheetRow = sy * cols;
    for (let dx = 0; dx < maskCols; dx++) {
      if (!mask[maskRow + dx]) continue;
      const sx = ix + dx;
      if (sx < 0 || sx >= cols || blocked[sheetRow + sx]) return true;
    }
  }
  return false;
}
