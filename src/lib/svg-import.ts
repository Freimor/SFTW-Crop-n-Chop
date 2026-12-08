import SVGPath from "svgpath";
import {
  circleCurves,
  ellipseCurves,
  parseSvgTransform,
  polygonCurves,
  rectCurves,
  scaleCurves,
  transformCurves,
  IDENTITY,
  mul,
  type CurveSeg,
  type Mat,
} from "@/lib/geom";
import { formatMm } from "@/lib/format";
import { createPart, type Part, type SplitMode, type UnitMode } from "@/lib/model";

const SKIP = new Set([
  "defs",
  "clippath",
  "mask",
  "marker",
  "symbol",
  "style",
  "script",
  "title",
  "desc",
  "metadata",
  "filter",
  "lineargradient",
  "radialgradient",
  "pattern",
  "foreignobject",
  "text",
  "tspan",
  "textpath",
  "image",
  "use",
]);

const SHAPES = new Set(["path", "rect", "circle", "ellipse", "polygon", "polyline", "line"]);

const UNIT_TO_MM: Record<string, number> = {
  mm: 1,
  cm: 10,
  in: 25.4,
  pt: 25.4 / 72,
  pc: 25.4 / 6,
  px: 25.4 / 96,
  q: 0.25,
};

export type ImportResult = {
  parts: Part[];
  warnings: string[];
  note: string;
};

type LengthValue = { value: number; unit: string | null };

function parseLength(raw: string | null): LengthValue | null {
  if (!raw) return null;
  const match = raw.trim().match(/^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*(mm|cm|in|pt|pc|px|q|%)?$/i);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  return { value, unit: match[2] ? match[2].toLowerCase() : null };
}

function parseViewBox(raw: string | null): { x: number; y: number; w: number; h: number } | null {
  if (!raw) return null;
  const nums = raw
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (nums.length !== 4 || nums.some((n) => !Number.isFinite(n)) || nums[2] === 0 || nums[3] === 0) return null;
  return { x: nums[0], y: nums[1], w: nums[2], h: nums[3] };
}

function numAttr(el: Element, name: string, fallback = 0): number {
  const parsed = parseLength(el.getAttribute(name));
  if (!parsed || parsed.unit === "%") return fallback;
  return parsed.value;
}

export function detectScale(svg: Element, mode: UnitMode): { mmPerUnit: number; note: string } {
  if (mode === "mm") return { mmPerUnit: 1, note: "Единицы заданы вручную: миллиметры." };
  if (mode === "cm") return { mmPerUnit: 10, note: "Единицы заданы вручную: сантиметры." };
  if (mode === "in") return { mmPerUnit: 25.4, note: "Единицы заданы вручную: дюймы." };
  if (mode === "pt") return { mmPerUnit: 25.4 / 72, note: "Единицы заданы вручную: пункты." };
  if (mode === "px") return { mmPerUnit: 25.4 / 96, note: "Единицы заданы вручную: пиксели CSS, 96 dpi." };

  const viewBox = parseViewBox(svg.getAttribute("viewBox"));
  const width = parseLength(svg.getAttribute("width"));
  if (width?.unit === "%") {
    return {
      mmPerUnit: 1,
      note: "Ширина SVG в процентах — контуры приняты за миллиметры. Сверьте размер детали.",
    };
  }
  if (width && width.unit && width.unit !== "px" && viewBox) {
    const mm = width.value * UNIT_TO_MM[width.unit];
    const scale = mm / viewBox.w;
    return { mmPerUnit: scale, note: `Из ширины ${width.value} ${width.unit}: 1 ед. = ${formatMm(scale, 3)} мм.` };
  }
  if (width && width.unit === "px" && viewBox) {
    const scale = (width.value * UNIT_TO_MM.px) / viewBox.w;
    return { mmPerUnit: scale, note: `Ширина в пикселях: 1 ед. = ${formatMm(scale, 3)} мм.` };
  }
  if (width && !width.unit && viewBox) {
    const scale = (width.value * UNIT_TO_MM.px) / viewBox.w;
    return {
      mmPerUnit: scale,
      note: `Ширина без единиц принята за пиксели: 1 ед. = ${formatMm(scale, 3)} мм. Для чертежа в миллиметрах переключите единицы.`,
    };
  }
  if (width && width.unit && width.unit !== "px" && !viewBox) {
    return {
      mmPerUnit: UNIT_TO_MM.px,
      note: "Нет viewBox — координаты приняты за пиксели. Если чертёж в миллиметрах, выберите «мм».",
    };
  }
  return { mmPerUnit: 1, note: "Физический размер не указан — координаты приняты за миллиметры." };
}

export function parsePathData(d: string): CurveSeg[] {
  const curves: CurveSeg[] = [];
  SVGPath(d)
    .abs()
    .unshort()
    .unarc()
    .iterate((segment, _index, x, y) => {
      const cmd = segment[0];
      if (cmd === "M") curves.push({ t: "M", x: Number(segment[1]), y: Number(segment[2]) });
      else if (cmd === "L") curves.push({ t: "L", x: Number(segment[1]), y: Number(segment[2]) });
      else if (cmd === "H") curves.push({ t: "L", x: Number(segment[1]), y });
      else if (cmd === "V") curves.push({ t: "L", x, y: Number(segment[1]) });
      else if (cmd === "C") {
        curves.push({
          t: "C",
          x1: Number(segment[1]),
          y1: Number(segment[2]),
          x2: Number(segment[3]),
          y2: Number(segment[4]),
          x: Number(segment[5]),
          y: Number(segment[6]),
        });
      } else if (cmd === "Q") {
        const x1 = Number(segment[1]);
        const y1 = Number(segment[2]);
        const endX = Number(segment[3]);
        const endY = Number(segment[4]);
        curves.push({
          t: "C",
          x1: x + (2 / 3) * (x1 - x),
          y1: y + (2 / 3) * (y1 - y),
          x2: endX + (2 / 3) * (x1 - endX),
          y2: endY + (2 / 3) * (y1 - endY),
          x: endX,
          y: endY,
        });
      } else if (cmd === "Z" || cmd === "z") curves.push({ t: "Z" });
    });
  return curves;
}

function hidden(el: Element): boolean {
  if (el.getAttribute("display") === "none") return true;
  if (el.getAttribute("visibility") === "hidden") return true;
  const style = el.getAttribute("style") ?? "";
  return /display\s*:\s*none/i.test(style) || /visibility\s*:\s*hidden/i.test(style);
}

function elementName(el: Element, fallback: string): string {
  const inkscape = el.getAttribute("inkscape:label") || el.getAttributeNS("http://www.inkscape.org/namespaces/inkscape", "label");
  const raw = inkscape || el.getAttribute("data-name") || el.getAttribute("aria-label") || el.getAttribute("id");
  if (!raw) return fallback;
  const name = decodeURIComponentSafe(raw).replace(/[_]+/g, " ").trim();
  if (!name || /^layer\s*\d*$/i.test(name) || name === "svg") return fallback;
  return name.slice(0, 80);
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function fileStem(fileName: string): string {
  const base = fileName.replace(/^.*[\\/]/, "").replace(/\.svg$/i, "").trim();
  return base.replace(/[_-]+/g, " ") || "Деталь";
}

function shapeCurves(el: Element): CurveSeg[] {
  const tag = el.localName;
  if (tag === "path") {
    const d = el.getAttribute("d");
    return d ? parsePathData(d) : [];
  }
  if (tag === "rect") {
    return rectCurves(
      numAttr(el, "x"),
      numAttr(el, "y"),
      numAttr(el, "width"),
      numAttr(el, "height"),
      numAttr(el, "rx"),
      numAttr(el, "ry") || numAttr(el, "rx"),
    );
  }
  if (tag === "circle") {
    return circleCurves(numAttr(el, "cx"), numAttr(el, "cy"), numAttr(el, "r"));
  }
  if (tag === "ellipse") {
    return ellipseCurves(numAttr(el, "cx"), numAttr(el, "cy"), numAttr(el, "rx"), numAttr(el, "ry"));
  }
  if (tag === "line") {
    return polygonCurves(
      [
        { x: numAttr(el, "x1"), y: numAttr(el, "y1") },
        { x: numAttr(el, "x2"), y: numAttr(el, "y2") },
      ],
      false,
    );
  }
  if (tag === "polygon" || tag === "polyline") {
    const raw = el.getAttribute("points") ?? "";
    const nums = raw
      .trim()
      .split(/[\s,]+/)
      .map(Number)
      .filter((n) => Number.isFinite(n));
    const points = [];
    for (let i = 0; i + 1 < nums.length; i += 2) points.push({ x: nums[i], y: nums[i + 1] });
    return polygonCurves(points, tag === "polygon");
  }
  return [];
}

function nestedSvgMatrix(el: Element): Mat {
  const viewBox = parseViewBox(el.getAttribute("viewBox"));
  const x = numAttr(el, "x");
  const y = numAttr(el, "y");
  const width = parseLength(el.getAttribute("width"));
  const height = parseLength(el.getAttribute("height"));
  let m = parseSvgTransform(`translate(${x} ${y})`);
  if (viewBox && width && height && width.unit !== "%" && height.unit !== "%" && width.value > 0 && height.value > 0) {
    m = mul(m, parseSvgTransform(`scale(${width.value / viewBox.w} ${height.value / viewBox.h})`));
    m = mul(m, parseSvgTransform(`translate(${-viewBox.x} ${-viewBox.y})`));
  }
  return m;
}

function localMatrix(el: Element, outermost: boolean): Mat {
  if (outermost && el.localName === "svg") return IDENTITY;
  if (el.localName === "svg") return nestedSvgMatrix(el);
  return parseSvgTransform(el.getAttribute("transform"));
}

function collectCurves(el: Element, parent: Mat, into: CurveSeg[], outermost: boolean) {
  if (hidden(el)) return;
  const tag = el.localName;
  if (SKIP.has(tag)) return;
  const next = mul(parent, localMatrix(el, outermost));
  if (SHAPES.has(tag)) {
    const local = shapeCurves(el);
    if (local.length) into.push(...transformCurves(local, next));
    return;
  }
  for (const child of el.children) collectCurves(child, next, into, false);
}

function graphicalChildren(el: Element): Element[] {
  return [...el.children].filter((child) => {
    const tag = child.localName;
    if (hidden(child) || SKIP.has(tag)) return false;
    return tag === "g" || tag === "a" || tag === "svg" || SHAPES.has(tag);
  });
}

function unwrap(el: Element): Element {
  let current = el;
  for (let i = 0; i < 5; i++) {
    const kids = graphicalChildren(current);
    if (kids.length === 1 && (kids[0].localName === "g" || kids[0].localName === "a")) {
      current = kids[0];
      continue;
    }
    break;
  }
  return current;
}

function partFromElement(
  el: Element,
  parent: Mat,
  name: string,
  mmPerUnit: number,
  warnings: string[],
  outermost: boolean,
): Part | null {
  const curves: CurveSeg[] = [];
  collectCurves(el, parent, curves, outermost);
  if (!curves.length) return null;
  if (curves.length > 80000) {
    throw new Error(`«${name}» слишком подробный. Упростите чертёж перед загрузкой.`);
  }
  return createPart({ name, curves: scaleCurves(curves, mmPerUnit), warnings });
}

export function importSvgText(text: string, fileName: string, options: { unitMode: UnitMode; split: SplitMode }): ImportResult {
  if (text.length > 6_000_000) throw new Error("Файл больше 6 МБ. Упростите чертёж или разбейте его.");
  if (typeof DOMParser === "undefined") throw new Error("Браузер не смог разобрать SVG.");
  const doc = new DOMParser().parseFromString(text, "image/svg+xml");
  const parserError = doc.querySelector("parsererror");
  const svg = doc.querySelector("svg");
  if (!svg || parserError) throw new Error(`«${fileName}» не похож на корректный SVG.`);

  const warnings: string[] = [];
  if (svg.querySelector("text")) warnings.push("Текст в SVG пропущен. Переведите надписи в кривые, если их нужно резать.");
  if (svg.querySelector("use")) warnings.push("Ссылки <use> пропущены. Разверните объекты в редакторе и загрузите файл снова.");
  if (svg.querySelector("image")) warnings.push("Растровые картинки внутри SVG пропущены.");

  const { mmPerUnit, note } = detectScale(svg, options.unitMode);
  const stem = fileStem(fileName);
  const nodes = nodesForSplit(svg, options.split);
  const parts: Part[] = [];

  nodes.forEach((node, index) => {
    const fallback = nodes.length === 1 ? stem : `${stem} ${index + 1}`;
    const part = partFromElement(
      node.element,
      node.parent,
      elementName(node.element, fallback),
      mmPerUnit,
      warnings,
      node.outermost,
    );
    if (part) parts.push(part);
  });

  if (parts.length > 400) {
    throw new Error("В файле больше 400 отдельных контуров. Выберите режим «весь файл» или объедините объекты.");
  }
  if (!parts.length) throw new Error(`В «${fileName}» нет контуров, которые можно разложить.`);

  const unique = new Map<string, number>();
  for (const part of parts) {
    const seen = unique.get(part.name) ?? 0;
    unique.set(part.name, seen + 1);
    if (seen > 0) part.name = `${part.name} ${seen + 1}`;
  }

  return { parts, warnings: [...new Set(warnings)], note };
}

function nodesForSplit(svg: Element, split: SplitMode): Array<{ element: Element; parent: Mat; outermost: boolean }> {
  if (split === "shapes") {
    const nodes: Array<{ element: Element; parent: Mat; outermost: boolean }> = [];
    const walk = (el: Element, parent: Mat, outermost: boolean) => {
      if (hidden(el)) return;
      const tag = el.localName;
      if (SKIP.has(tag)) return;
      const next = mul(parent, localMatrix(el, outermost));
      if (SHAPES.has(tag)) {
        nodes.push({ element: el, parent, outermost: false });
        return;
      }
      for (const child of el.children) walk(child, next, false);
    };
    walk(svg, IDENTITY, true);
    return nodes;
  }

  if (split === "file") return [{ element: svg, parent: IDENTITY, outermost: true }];

  const root = split === "auto" ? unwrap(svg) : svg;
  const kids = graphicalChildren(root);
  if ((split === "auto" && kids.length <= 1) || kids.length === 0) {
    return [{ element: svg, parent: IDENTITY, outermost: true }];
  }

  const parent = mul(matrixAbove(svg, root), localMatrix(root, root === svg));
  return kids.map((child) => ({ element: child, parent, outermost: false }));
}

function matrixAbove(svg: Element, target: Element): Mat {
  if (target === svg) return IDENTITY;
  const chain: Element[] = [];
  let current: Element | null = target.parentElement;
  while (current && current !== svg) {
    chain.push(current);
    current = current.parentElement;
  }
  chain.reverse();
  let matrix = IDENTITY;
  for (const el of chain) {
    matrix = mul(matrix, localMatrix(el, false));
  }
  return matrix;
}
