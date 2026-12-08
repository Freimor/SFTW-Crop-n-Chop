export type Pt = { x: number; y: number };
export type Ring = Pt[];

export type CurveSeg =
  | { t: "M"; x: number; y: number }
  | { t: "L"; x: number; y: number }
  | { t: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { t: "Z" };

export type Rotation = number;

export type Mat = { a: number; b: number; c: number; d: number; e: number; f: number };

export const IDENTITY: Mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

const KAPPA = 0.5522847498307936;

export function mul(m1: Mat, m2: Mat): Mat {
  return {
    a: m1.a * m2.a + m1.c * m2.b,
    b: m1.b * m2.a + m1.d * m2.b,
    c: m1.a * m2.c + m1.c * m2.d,
    d: m1.b * m2.c + m1.d * m2.d,
    e: m1.a * m2.e + m1.c * m2.f + m1.e,
    f: m1.b * m2.e + m1.d * m2.f + m1.f,
  };
}

export function applyMat(m: Mat, x: number, y: number): Pt {
  return { x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f };
}

export function translate(x: number, y: number): Mat {
  return { a: 1, b: 0, c: 0, d: 1, e: x, f: y };
}

export function scaleMat(sx: number, sy = sx): Mat {
  return { a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 };
}

function rotateMat(degrees: number): Mat {
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return { a: cos, b: sin, c: -sin, d: cos, e: 0, f: 0 };
}

export function parseSvgTransform(value: string | null): Mat {
  if (!value) return IDENTITY;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/gi;
  let m = IDENTITY;
  for (const match of value.matchAll(re)) {
    const name = match[1].toLowerCase();
    const args = match[2]
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    let op = IDENTITY;
    if (name === "matrix" && args.length >= 6) {
      op = { a: args[0], b: args[1], c: args[2], d: args[3], e: args[4], f: args[5] };
    } else if (name === "translate") {
      op = translate(args[0] ?? 0, args[1] ?? 0);
    } else if (name === "scale") {
      op = scaleMat(args[0] ?? 1, args[1] ?? args[0] ?? 1);
    } else if (name === "rotate") {
      op = rotateMat(args[0] ?? 0);
      if (args.length >= 3) {
        op = mul(mul(translate(args[1], args[2]), op), translate(-args[1], -args[2]));
      }
    } else if (name === "skewx") {
      const t = Math.tan(((args[0] ?? 0) * Math.PI) / 180);
      op = { a: 1, b: 0, c: t, d: 1, e: 0, f: 0 };
    } else if (name === "skewy") {
      const t = Math.tan(((args[0] ?? 0) * Math.PI) / 180);
      op = { a: 1, b: t, c: 0, d: 1, e: 0, f: 0 };
    }
    m = mul(m, op);
  }
  return m;
}

export function boundsOf(points: Pt[]): { minX: number; minY: number; maxX: number; maxY: number; width: number; height: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

export function ringArea(ring: Ring): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    area += p.x * q.y - q.x * p.y;
  }
  return area / 2;
}

export function rotatePoint(x: number, y: number, rotation: number, width: number, height: number): Pt {
  const turns = ((rotation % 360) + 360) % 360;
  if (turns === 0) return { x, y };
  const cx = width / 2;
  const cy = height / 2;
  const x1 = x - cx;
  const y1 = y - cy;
  let xr = x1;
  let yr = y1;
  if (turns === 90) {
    xr = -y1;
    yr = x1;
  } else if (turns === 180) {
    xr = -x1;
    yr = -y1;
  } else if (turns === 270) {
    xr = y1;
    yr = -x1;
  } else {
    const rad = (turns * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    xr = x1 * cos - y1 * sin;
    yr = x1 * sin + y1 * cos;
  }
  return { x: xr + cx, y: yr + cy };
}

export function rotationFrame(rings: Ring[], rotation: number, width: number, height: number): Pt {
  if (((rotation % 360) + 360) % 360 === 0) return { x: 0, y: 0 };
  let minX = Infinity;
  let minY = Infinity;
  for (const ring of rings) {
    for (const point of ring) {
      const rotated = rotatePoint(point.x, point.y, rotation, width, height);
      if (rotated.x < minX) minX = rotated.x;
      if (rotated.y < minY) minY = rotated.y;
    }
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0 };
  return { x: minX, y: minY };
}

export function rotationShift(rotation: Rotation, width: number, height: number): Pt {
  const corners = [
    rotatePoint(0, 0, rotation, width, height),
    rotatePoint(width, 0, rotation, width, height),
    rotatePoint(width, height, rotation, width, height),
    rotatePoint(0, height, rotation, width, height),
  ];
  return {
    x: Math.min(...corners.map((p) => p.x)),
    y: Math.min(...corners.map((p) => p.y)),
  };
}

export function mapLocalPoint(
  x: number,
  y: number,
  rotation: Rotation,
  baseWidth: number,
  baseHeight: number,
  scale: number,
  placeX: number,
  placeY: number,
): Pt {
  const sw = baseWidth * scale;
  const sh = baseHeight * scale;
  const rotated = rotatePoint(x * scale, y * scale, rotation, sw, sh);
  const shift = rotationShift(rotation, sw, sh);
  return { x: rotated.x - shift.x + placeX, y: rotated.y - shift.y + placeY };
}

export function rotateRings(rings: Ring[], rotation: number, width: number, height: number): { rings: Ring[]; width: number; height: number } {
  if (((rotation % 360) + 360) % 360 === 0) return { rings, width, height };
  const frame = rotationFrame(rings, rotation, width, height);
  const turned = rings.map((ring) =>
    ring.map((point) => {
      const rotated = rotatePoint(point.x, point.y, rotation, width, height);
      return { x: rotated.x - frame.x, y: rotated.y - frame.y };
    }),
  );
  const bb = boundsOf(turned.flat());
  return { rings: turned, width: bb.width, height: bb.height };
}

export function translateCurves(curves: CurveSeg[], dx: number, dy: number): CurveSeg[] {
  if (dx === 0 && dy === 0) return curves;
  return curves.map((seg) => {
    if (seg.t === "Z") return seg;
    if (seg.t === "C") {
      return {
        t: "C",
        x1: seg.x1 + dx,
        y1: seg.y1 + dy,
        x2: seg.x2 + dx,
        y2: seg.y2 + dy,
        x: seg.x + dx,
        y: seg.y + dy,
      };
    }
    return { t: seg.t, x: seg.x + dx, y: seg.y + dy };
  });
}

export function transformCurves(curves: CurveSeg[], matrix: Mat): CurveSeg[] {
  return curves.map((seg) => {
    if (seg.t === "Z") return seg;
    if (seg.t === "C") {
      const p1 = applyMat(matrix, seg.x1, seg.y1);
      const p2 = applyMat(matrix, seg.x2, seg.y2);
      const p = applyMat(matrix, seg.x, seg.y);
      return { t: "C", x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, x: p.x, y: p.y };
    }
    const p = applyMat(matrix, seg.x, seg.y);
    return { t: seg.t, x: p.x, y: p.y };
  });
}

export function scaleCurves(curves: CurveSeg[], scale: number): CurveSeg[] {
  if (scale === 1) return curves;
  return curves.map((seg) => {
    if (seg.t === "Z") return seg;
    if (seg.t === "C") {
      return {
        t: "C",
        x1: seg.x1 * scale,
        y1: seg.y1 * scale,
        x2: seg.x2 * scale,
        y2: seg.y2 * scale,
        x: seg.x * scale,
        y: seg.y * scale,
      };
    }
    return { t: seg.t, x: seg.x * scale, y: seg.y * scale };
  });
}

export function curvesToD(curves: CurveSeg[]): string {
  let d = "";
  for (const seg of curves) {
    if (seg.t === "M") d += `M${num(seg.x)} ${num(seg.y)}`;
    else if (seg.t === "L") d += `L${num(seg.x)} ${num(seg.y)}`;
    else if (seg.t === "C") {
      d += `C${num(seg.x1)} ${num(seg.y1)} ${num(seg.x2)} ${num(seg.y2)} ${num(seg.x)} ${num(seg.y)}`;
    } else d += "Z";
  }
  return d;
}

function num(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  if (Object.is(rounded, -0) || rounded === 0) return "0";
  return String(rounded);
}

export function placeCurves(
  curves: CurveSeg[],
  rings: Ring[],
  rotation: number,
  baseWidth: number,
  baseHeight: number,
  scale: number,
  placeX: number,
  placeY: number,
): CurveSeg[] {
  const sw = baseWidth * scale;
  const sh = baseHeight * scale;
  const scaled = scale === 1 ? rings : rings.map((ring) => ring.map((point) => ({ x: point.x * scale, y: point.y * scale })));
  const frame = rotationFrame(scaled, rotation, sw, sh);
  const mapPoint = (x: number, y: number) => {
    const rotated = rotatePoint(x * scale, y * scale, rotation, sw, sh);
    return { x: rotated.x - frame.x + placeX, y: rotated.y - frame.y + placeY };
  };
  return curves.map((seg) => {
    if (seg.t === "Z") return seg;
    if (seg.t === "C") {
      const p1 = mapPoint(seg.x1, seg.y1);
      const p2 = mapPoint(seg.x2, seg.y2);
      const p = mapPoint(seg.x, seg.y);
      return { t: "C", x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, x: p.x, y: p.y };
    }
    const p = mapPoint(seg.x, seg.y);
    return { t: seg.t, x: p.x, y: p.y };
  });
}

function mid(a: Pt, b: Pt): Pt {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function flattenCubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, tol: number, out: Pt[], depth = 0) {
  if (depth > 18) {
    out.push(p3);
    return;
  }
  const dx = p3.x - p0.x;
  const dy = p3.y - p0.y;
  const d1 = Math.abs((p1.x - p3.x) * dy - (p1.y - p3.y) * dx);
  const d2 = Math.abs((p2.x - p3.x) * dy - (p2.y - p3.y) * dx);
  const len2 = dx * dx + dy * dy;
  if ((d1 + d2) * (d1 + d2) <= tol * tol * Math.max(len2, 1e-12)) {
    out.push(p3);
    return;
  }
  const p01 = mid(p0, p1);
  const p12 = mid(p1, p2);
  const p23 = mid(p2, p3);
  const p012 = mid(p01, p12);
  const p123 = mid(p12, p23);
  const p0123 = mid(p012, p123);
  flattenCubic(p0, p01, p012, p0123, tol, out, depth + 1);
  flattenCubic(p0123, p123, p23, p3, tol, out, depth + 1);
}

function dedupe(points: Pt[], tol = 0.02): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > tol) out.push(p);
  }
  if (out.length >= 2) {
    const a = out[0];
    const b = out[out.length - 1];
    if (Math.hypot(a.x - b.x, a.y - b.y) <= tol) out.pop();
  }
  return out;
}

export function curvesToRings(curves: CurveSeg[], tol = 0.15): { closed: Ring[]; open: Ring[] } {
  const closed: Ring[] = [];
  const open: Ring[] = [];
  let cur: Pt[] = [];

  const flush = (forceClose: boolean) => {
    let ring = dedupe(cur);
    cur = [];
    if (ring.length < 2) return;
    const a = ring[0];
    const b = ring[ring.length - 1];
    const near = Math.hypot(a.x - b.x, a.y - b.y) <= Math.max(tol, 0.05);
    if ((forceClose || near) && ring.length >= 3) {
      if (near) ring = ring.slice(0, -1);
      if (ring.length >= 3) closed.push(ring);
      return;
    }
    if (ring.length >= 2) open.push(ring);
  };

  for (const seg of curves) {
    if (seg.t === "M") {
      if (cur.length) flush(false);
      cur.push({ x: seg.x, y: seg.y });
    } else if (seg.t === "L") {
      if (!cur.length) cur.push({ x: seg.x, y: seg.y });
      else cur.push({ x: seg.x, y: seg.y });
    } else if (seg.t === "C") {
      if (!cur.length) cur.push({ x: seg.x1, y: seg.y1 });
      const start = cur[cur.length - 1];
      flattenCubic(start, { x: seg.x1, y: seg.y1 }, { x: seg.x2, y: seg.y2 }, { x: seg.x, y: seg.y }, tol, cur);
    } else if (cur.length) {
      flush(true);
    }
  }
  if (cur.length) flush(false);
  return { closed, open };
}

function distPointSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 <= 1e-12) return Math.hypot(px - ax, py - ay);
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function pointInRing(x: number, y: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x;
    const yi = ring[i].y;
    const xj = ring[j].x;
    const yj = ring[j].y;
    if (yi === yj) continue;
    const crosses = yi > y !== yj > y;
    if (!crosses) continue;
    const xHit = ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (x < xHit) inside = !inside;
  }
  return inside;
}

function distanceToRing(x: number, y: number, ring: Ring): number {
  let min = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    min = Math.min(min, distPointSeg(x, y, a.x, a.y, b.x, b.y));
  }
  return min;
}

export function strictlyInside(x: number, y: number, ring: Ring): boolean {
  if (!pointInRing(x, y, ring)) return false;
  return distanceToRing(x, y, ring) > 0.02;
}

function interiorPoint(ring: Ring): Pt {
  const bb = boundsOf(ring);
  const y = (bb.minY + bb.maxY) / 2;
  const xs: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) {
      const t = (y - a.y) / (b.y - a.y);
      xs.push(a.x + t * (b.x - a.x));
    }
  }
  xs.sort((p, q) => p - q);
  let best = 0;
  let x = (bb.minX + bb.maxX) / 2;
  for (let i = 0; i + 1 < xs.length; i += 2) {
    const width = xs[i + 1] - xs[i];
    if (width > best) {
      best = width;
      x = (xs[i] + xs[i + 1]) / 2;
    }
  }
  return { x, y };
}

export function classifyRings(rings: Ring[]): { outers: Ring[]; holes: Ring[] } {
  const ranked = rings.map((ring, index) => ({ ring, index, area: Math.abs(ringArea(ring)) }));
  ranked.sort((a, b) => b.area - a.area || a.index - b.index);
  const outers: Ring[] = [];
  const holes: Ring[] = [];
  const known: Ring[] = [];
  for (const item of ranked) {
    const sample = interiorPoint(item.ring);
    let depth = 0;
    for (const other of known) {
      if (strictlyInside(sample.x, sample.y, other)) depth += 1;
    }
    if (depth % 2 === 1) holes.push(item.ring);
    else outers.push(item.ring);
    known.push(item.ring);
  }
  return { outers, holes };
}

function segDist2(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 <= 1e-12) return (p.x - a.x) ** 2 + (p.y - a.y) ** 2;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  const px = a.x + t * dx;
  const py = a.y + t * dy;
  return (p.x - px) ** 2 + (p.y - py) ** 2;
}

export function simplifyClosed(points: Ring, tol: number): Ring {
  if (points.length <= 8) return points;
  const open = [...points, points[0]];
  const keep = new Uint8Array(open.length);
  keep[0] = 1;
  keep[open.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, open.length - 1]];
  const tol2 = tol * tol;
  while (stack.length) {
    const [start, end] = stack.pop()!;
    let maxD = 0;
    let idx = -1;
    for (let i = start + 1; i < end; i++) {
      const d = segDist2(open[i], open[start], open[end]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx !== -1 && maxD > tol2) {
      keep[idx] = 1;
      stack.push([start, idx], [idx, end]);
    }
  }
  const out: Pt[] = [];
  for (let i = 0; i < open.length - 1; i++) if (keep[i]) out.push(open[i]);
  return out.length >= 3 ? out : points;
}

export function bufferPolyline(line: Ring, radius: number): Ring[] {
  const rects: Ring[] = [];
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i];
    const b = line[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) continue;
    const ux = dx / len;
    const uy = dy / len;
    const px = -uy * radius;
    const py = ux * radius;
    const a2 = { x: a.x - ux * radius, y: a.y - uy * radius };
    const b2 = { x: b.x + ux * radius, y: b.y + uy * radius };
    rects.push([
      { x: a2.x + px, y: a2.y + py },
      { x: b2.x + px, y: b2.y + py },
      { x: b2.x - px, y: b2.y - py },
      { x: a2.x - px, y: a2.y - py },
    ]);
  }
  return rects;
}

export function isAabbRect(ring: Ring): boolean {
  if (ring.length !== 4) return false;
  for (let i = 0; i < 4; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % 4];
    const dx = Math.abs(a.x - b.x);
    const dy = Math.abs(a.y - b.y);
    if (dx > 0.05 && dy > 0.05) return false;
    if (dx <= 0.05 && dy <= 0.05) return false;
  }
  return true;
}

export function bboxGap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): number {
  const gx = intervalSep(ax, ax + aw, bx, bx + bw);
  const gy = intervalSep(ay, ay + ah, by, by + bh);
  if (gx > 0 && gy > 0) return Math.hypot(gx, gy);
  if (gx > 0) return gx;
  if (gy > 0) return gy;
  if (gx < 0 && gy < 0) return Math.max(gx, gy);
  return 0;
}

function intervalSep(a0: number, a1: number, b0: number, b1: number): number {
  if (a1 <= b0) return b0 - a1;
  if (b1 <= a0) return a0 - b1;
  const overlap = Math.min(a1, b1) - Math.max(a0, b0);
  return overlap <= 0.001 ? 0 : -overlap;
}

function orient(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function edgesCross(a1: Pt, a2: Pt, b1: Pt, b2: Pt): boolean {
  const o1 = orient(a1.x, a1.y, a2.x, a2.y, b1.x, b1.y);
  const o2 = orient(a1.x, a1.y, a2.x, a2.y, b2.x, b2.y);
  const o3 = orient(b1.x, b1.y, b2.x, b2.y, a1.x, a1.y);
  const o4 = orient(b1.x, b1.y, b2.x, b2.y, a2.x, a2.y);
  const eps = 1e-7;
  if (Math.abs(o1) <= eps || Math.abs(o2) <= eps || Math.abs(o3) <= eps || Math.abs(o4) <= eps) return false;
  return o1 > 0 !== o2 > 0 && o3 > 0 !== o4 > 0;
}

function pointInOffsetRing(x: number, y: number, ring: Ring, ox: number, oy: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i].y + oy;
    const yj = ring[j].y + oy;
    if (yi === yj) continue;
    const crosses = yi > y !== yj > y;
    if (!crosses) continue;
    const xi = ring[i].x + ox;
    const xj = ring[j].x + ox;
    const xHit = ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (x < xHit) inside = !inside;
  }
  return inside;
}

function distanceToOffsetRing(x: number, y: number, ring: Ring, ox: number, oy: number): number {
  let min = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    min = Math.min(min, distPointSeg(x, y, a.x + ox, a.y + oy, b.x + ox, b.y + oy));
  }
  return min;
}

function vertexInside(x: number, y: number, ring: Ring, ox: number, oy: number): boolean {
  if (!pointInOffsetRing(x, y, ring, ox, oy)) return false;
  return distanceToOffsetRing(x, y, ring, ox, oy) > 0.02;
}

function ringsOverlap(a: Ring, ax: number, ay: number, b: Ring, bx: number, by: number): boolean {
  for (let i = 0; i < a.length; i++) {
    const a1x = a[i].x + ax;
    const a1y = a[i].y + ay;
    const a2 = a[(i + 1) % a.length];
    const a2x = a2.x + ax;
    const a2y = a2.y + ay;
    for (let j = 0; j < b.length; j++) {
      const b1 = b[j];
      const b2 = b[(j + 1) % b.length];
      if (
        edgesCross(
          { x: a1x, y: a1y },
          { x: a2x, y: a2y },
          { x: b1.x + bx, y: b1.y + by },
          { x: b2.x + bx, y: b2.y + by },
        )
      ) {
        return true;
      }
    }
  }
  for (const p of a) {
    if (vertexInside(p.x + ax, p.y + ay, b, bx, by)) return true;
  }
  for (const p of b) {
    if (vertexInside(p.x + bx, p.y + by, a, ax, ay)) return true;
  }
  return false;
}

function ringDistance(a: Ring, ax: number, ay: number, b: Ring, bx: number, by: number, limit: number): number {
  let min = Infinity;
  for (const p of a) {
    const x = p.x + ax;
    const y = p.y + ay;
    for (let i = 0; i < b.length; i++) {
      const s = b[i];
      const e = b[(i + 1) % b.length];
      min = Math.min(min, distPointSeg(x, y, s.x + bx, s.y + by, e.x + bx, e.y + by));
      if (min < limit) return min;
    }
  }
  for (const p of b) {
    const x = p.x + bx;
    const y = p.y + by;
    for (let i = 0; i < a.length; i++) {
      const s = a[i];
      const e = a[(i + 1) % a.length];
      min = Math.min(min, distPointSeg(x, y, s.x + ax, s.y + ay, e.x + ax, e.y + ay));
      if (min < limit) return min;
    }
  }
  return min;
}

export function shapesTooClose(
  aRings: Ring[],
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  aRect: boolean,
  bRings: Ring[],
  bx: number,
  by: number,
  bw: number,
  bh: number,
  bRect: boolean,
  need: number,
): boolean {
  const gap = bboxGap(ax, ay, aw, ah, bx, by, bw, bh);
  if (gap >= need) return false;
  if (aRect && bRect) return true;
  for (const ra of aRings) {
    for (const rb of bRings) {
      const raBb = boundsOf(ra);
      const rbBb = boundsOf(rb);
      const pairGap = bboxGap(raBb.minX + ax, raBb.minY + ay, raBb.width, raBb.height, rbBb.minX + bx, rbBb.minY + by, rbBb.width, rbBb.height);
      if (pairGap >= need) continue;
      if (ringsOverlap(ra, ax, ay, rb, bx, by)) return true;
      if (ringDistance(ra, ax, ay, rb, bx, by, need) < need - 1e-3) return true;
    }
  }
  return false;
}

export function rectCurves(x: number, y: number, w: number, h: number, rx = 0, ry = 0): CurveSeg[] {
  if (!(w > 0) || !(h > 0)) return [];
  const radiusX = Math.min(Math.max(rx, 0), w / 2);
  const radiusY = Math.min(Math.max(ry || rx, 0), h / 2);
  if (radiusX <= 0.001 || radiusY <= 0.001) {
    return [
      { t: "M", x, y },
      { t: "L", x: x + w, y },
      { t: "L", x: x + w, y: y + h },
      { t: "L", x, y: y + h },
      { t: "Z" },
    ];
  }
  const kx = radiusX * KAPPA;
  const ky = radiusY * KAPPA;
  const r = x + w;
  const b = y + h;
  return [
    { t: "M", x: x + radiusX, y },
    { t: "L", x: r - radiusX, y },
    { t: "C", x1: r - radiusX + kx, y1: y, x2: r, y2: y + radiusY - ky, x: r, y: y + radiusY },
    { t: "L", x: r, y: b - radiusY },
    { t: "C", x1: r, y1: b - radiusY + ky, x2: r - radiusX + kx, y2: b, x: r - radiusX, y: b },
    { t: "L", x: x + radiusX, y: b },
    { t: "C", x1: x + radiusX - kx, y1: b, x2: x, y2: b - radiusY + ky, x: x, y: b - radiusY },
    { t: "L", x, y: y + radiusY },
    { t: "C", x1: x, y1: y + radiusY - ky, x2: x + radiusX - kx, y2: y, x: x + radiusX, y },
    { t: "Z" },
  ];
}

export function ellipseCurves(cx: number, cy: number, rx: number, ry: number): CurveSeg[] {
  if (!(rx > 0) || !(ry > 0)) return [];
  const kx = rx * KAPPA;
  const ky = ry * KAPPA;
  return [
    { t: "M", x: cx + rx, y: cy },
    { t: "C", x1: cx + rx, y1: cy + ky, x2: cx + kx, y2: cy + ry, x: cx, y: cy + ry },
    { t: "C", x1: cx - kx, y1: cy + ry, x2: cx - rx, y2: cy + ky, x: cx - rx, y: cy },
    { t: "C", x1: cx - rx, y1: cy - ky, x2: cx - kx, y2: cy - ry, x: cx, y: cy - ry },
    { t: "C", x1: cx + kx, y1: cy - ry, x2: cx + rx, y2: cy - ky, x: cx + rx, y: cy },
    { t: "Z" },
  ];
}

export function circleCurves(cx: number, cy: number, r: number): CurveSeg[] {
  return ellipseCurves(cx, cy, r, r);
}

export function polygonCurves(points: Pt[], closed: boolean): CurveSeg[] {
  if (points.length === 0) return [];
  const curves: CurveSeg[] = [{ t: "M", x: points[0].x, y: points[0].y }];
  for (let i = 1; i < points.length; i++) curves.push({ t: "L", x: points[i].x, y: points[i].y });
  if (closed) curves.push({ t: "Z" });
  return curves;
}
