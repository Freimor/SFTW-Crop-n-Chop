import assert from "node:assert/strict";
import { test } from "node:test";
import { DOMParser } from "linkedom";
import { rotateRings, shapesTooClose, mapLocalPoint, type Ring } from "../src/lib/geom.ts";
import { demoParts } from "../src/lib/demo.ts";
import { sheetSvg } from "../src/lib/export-svg.ts";
import { layoutPdf } from "../src/lib/export-pdf.ts";
import { nestLayout } from "../src/lib/nest.ts";
import { createPart, partSize, type Part, type Placement, type SheetSettings } from "../src/lib/model.ts";
import { sheetDxf } from "../src/lib/export-dxf.ts";
import { sheetExportName } from "../src/lib/filenames.ts";
import { parseProject, serializeProject } from "../src/lib/project.ts";
import { importSvgText } from "../src/lib/svg-import.ts";
import { polygonCurves, rectCurves } from "../src/lib/geom.ts";

globalThis.DOMParser = DOMParser as unknown as typeof DOMParser;

function settings(patch: Partial<SheetSettings> = {}): SheetSettings {
  return {
    width: 300,
    height: 200,
    margin: 0,
    gap: 0,
    rotationMode: "quarter",
    angleStep: 15,
    step: 1,
    includeOutline: false,
    showLabels: true,
    showMargin: true,
    showGrid: true,
    ...patch,
  };
}

function rectPart(name: string, w: number, h: number, quantity = 1): Part {
  const part = createPart({ name, quantity, curves: rectCurves(0, 0, w, h) });
  assert.ok(part);
  return part;
}

function placedRings(part: Part, placement: Placement): Ring[] {
  const size = partSize(part);
  const scaled = part.baseOuters.map((ring) => ring.map((p) => ({ x: p.x * part.scale, y: p.y * part.scale })));
  return rotateRings(scaled, placement.rotation, size.width, size.height).rings;
}

function assertClear(parts: Part[], placements: Placement[], gap: number, sheet: SheetSettings) {
  const byId = new Map(parts.map((part) => [part.id, part]));
  for (const placement of placements) {
    assert.ok(placement.x >= sheet.margin - 0.05, "left margin");
    assert.ok(placement.y >= sheet.margin - 0.05, "top margin");
    assert.ok(placement.x + placement.width <= sheet.width - sheet.margin + 0.05, "right margin");
    assert.ok(placement.y + placement.height <= sheet.height - sheet.margin + 0.05, "bottom margin");
  }
  for (let i = 0; i < placements.length; i++) {
    for (let j = i + 1; j < placements.length; j++) {
      const a = placements[i];
      const b = placements[j];
      if (a.sheet !== b.sheet) continue;
      const partA = byId.get(a.partId)!;
      const partB = byId.get(b.partId)!;
      const need = gap + partA.slop * partA.scale + partB.slop * partB.scale;
      const tooClose = shapesTooClose(
        placedRings(partA, a),
        a.x,
        a.y,
        a.width,
        a.height,
        partA.rectangular,
        placedRings(partB, b),
        b.x,
        b.y,
        b.width,
        b.height,
        partB.rectangular,
        need,
      );
      assert.equal(tooClose, false, `${partA.name} и ${partB.name} ближе допуска ${need}`);
    }
  }
}

test("rectangles keep the gap and stay inside the sheet", async () => {
  const parts = [rectPart("A", 40, 20, 8)];
  const sheet = settings({ width: 100, height: 80, gap: 4, margin: 5, step: 1 });
  const result = await nestLayout(parts, sheet);
  assert.equal(result.unplaced.length, 0);
  assert.equal(result.placements.length, 8);
  assert.equal(result.sheetCount, 2);
  assert.ok(result.sheets[0].count >= 5);
  assertClear(parts, result.placements, 4, sheet);
});

test("a long part rotates onto a narrow sheet", async () => {
  const part = rectPart("рейка", 80, 18, 1);
  const blocked = await nestLayout([part], settings({ width: 40, height: 100, rotationMode: "none" }));
  assert.equal(blocked.placements.length, 0);
  assert.equal(blocked.unplaced[0]?.count, 1);

  const fitted = await nestLayout([part], settings({ width: 40, height: 100, rotationMode: "quarter" }));
  assert.equal(fitted.placements.length, 1);
  assert.equal(fitted.placements[0].rotation, 90);
  assert.ok(fitted.placements[0].width < fitted.placements[0].height);
});

test("a long part fits only when arbitrary angles are allowed", async () => {
  const part = rectPart("рейка", 100, 10, 1);
  const upright = await nestLayout([part], settings({ width: 80, height: 80, rotationMode: "quarter" }));
  assert.equal(upright.placements.length, 0);

  const sheet = settings({ width: 80, height: 80, rotationMode: "free", angleStep: 15, step: 1 });
  const angled = await nestLayout([part], sheet);
  assert.equal(angled.placements.length, 1);
  assert.ok(angled.placements[0].rotation % 90 !== 0);
  assertClear([part], angled.placements, 0, sheet);
});

test("quantity spills onto the next sheet", async () => {
  const part = rectPart("квадрат", 50, 50, 5);
  const result = await nestLayout([part], settings({ width: 100, height: 100, step: 1 }));
  assert.equal(result.placements.length, 5);
  assert.equal(result.sheetCount, 2);
  assert.equal(result.sheets[0].count, 4);
});

test("an L-shape and a square share a bounding box", async () => {
  const corner = createPart({
    name: "уголок",
    curves: polygonCurves(
      [
        { x: 0, y: 0 },
        { x: 140, y: 0 },
        { x: 140, y: 36 },
        { x: 36, y: 36 },
        { x: 36, y: 140 },
        { x: 0, y: 140 },
      ],
      true,
    ),
  });
  const square = rectPart("вставка", 30, 30);
  assert.ok(corner);
  const sheet = settings({ width: 160, height: 160, step: 2 });
  const result = await nestLayout([corner, square], sheet);
  assert.equal(result.unplaced.length, 0);
  assert.equal(result.sheetCount, 1);
  const placedSquare = result.placements.find((item) => item.partId === square.id)!;
  assert.ok(placedSquare.x + placedSquare.width > 36);
  assert.ok(placedSquare.x < 140);
  assert.ok(placedSquare.y < 140);
  assertClear([corner, square], result.placements, 0, sheet);
});

test("rotation math matches the exported placement", () => {
  const ring = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 40 },
    { x: 0, y: 40 },
  ];
  const turned = rotateRings([ring], 90, 100, 40);
  assert.ok(Math.abs(turned.width - 40) < 0.01);
  assert.ok(Math.abs(turned.height - 100) < 0.01);
  for (const point of ring) {
    const mapped = mapLocalPoint(point.x, point.y, 90, 100, 40, 1, 12, 7);
    const hit = turned.rings[0].some((p) => Math.hypot(p.x + 12 - mapped.x, p.y + 7 - mapped.y) < 0.01);
    assert.equal(hit, true);
  }
});

test("svg units, grouping and transforms", () => {
  const mm = importSvgText(
    `<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="40mm" viewBox="0 0 100 40"><rect width="100" height="40"/></svg>`,
    "planka.svg",
    { unitMode: "auto", split: "auto" },
  );
  assert.equal(mm.parts.length, 1);
  assert.ok(Math.abs(mm.parts[0].baseWidth - 100) < 0.05);
  assert.ok(Math.abs(mm.parts[0].baseHeight - 40) < 0.05);

  const inch = importSvgText(
    `<svg xmlns="http://www.w3.org/2000/svg" width="72pt" height="72pt" viewBox="0 0 72 72"><rect width="72" height="72"/></svg>`,
    "inch.svg",
    { unitMode: "auto", split: "file" },
  );
  assert.ok(Math.abs(inch.parts[0].baseWidth - 25.4) < 0.05, String(inch.parts[0].baseWidth));

  const split = importSvgText(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 10">
      <rect id="a" width="10" height="10"/>
      <circle id="b" cx="25" cy="5" r="5"/>
    </svg>`,
    "dve.svg",
    { unitMode: "mm", split: "auto" },
  );
  assert.equal(split.parts.length, 2);
  assert.ok(Math.abs(split.parts[1].baseWidth - 10) < 0.2);

  const scaled = importSvgText(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 20">
      <g transform="translate(5 1) scale(2)"><rect width="10" height="4"/></g>
    </svg>`,
    "scale.svg",
    { unitMode: "mm", split: "file" },
  );
  assert.ok(Math.abs(scaled.parts[0].baseWidth - 20) < 0.05);
  assert.ok(Math.abs(scaled.parts[0].baseHeight - 8) < 0.05);

  const warned = importSvgText(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><text x="0" y="8">A</text><rect width="10" height="10"/></svg>`,
    "text.svg",
    { unitMode: "mm", split: "file" },
  );
  assert.match(warned.warnings.join(" "), /Текст/);

  const grouped = importSvgText(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 20">
      <g id="блок">
        <g id="a11"><rect width="10" height="10"/></g>
        <g id="a12"><rect x="30" width="10" height="10"/></g>
      </g>
    </svg>`,
    "gruppa.svg",
    { unitMode: "mm", split: "auto" },
  );
  assert.equal(grouped.parts.length, 1);
  assert.equal(grouped.parts[0].name, "блок");

  const illustrator = importSvgText(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><g id="Layer_x0020_1"><rect width="10" height="10"/></g></svg>`,
    "Буква А.svg",
    { unitMode: "mm", split: "groups" },
  );
  assert.equal(illustrator.parts[0].name, "Буква А");
  assert.ok(Math.abs(grouped.parts[0].baseWidth - 40) < 0.05, String(grouped.parts[0].baseWidth));

  const siblings = importSvgText(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 10">
      <g id="левая"><rect width="10" height="8"/></g>
      <g id="правая" transform="translate(20 0)"><rect width="12" height="6"/></g>
    </svg>`,
    "dve-gruppy.svg",
    { unitMode: "mm", split: "groups" },
  );
  assert.equal(siblings.parts.length, 2);
  assert.ok(Math.abs(siblings.parts[0].baseWidth - 10) < 0.05);
  assert.ok(Math.abs(siblings.parts[1].baseWidth - 12) < 0.05);

  const exploded = importSvgText(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 10">
      <g id="блок"><rect width="10" height="10"/><rect x="20" width="8" height="6"/></g>
    </svg>`,
    "kontury.svg",
    { unitMode: "mm", split: "shapes" },
  );
  assert.equal(exploded.parts.length, 2);
});

test("svg and pdf exports use sheet millimeters", async () => {
  const part = rectPart("планка", 30, 10, 1);
  const sheet = settings({ width: 80, height: 50, margin: 4, includeOutline: true });
  const result = await nestLayout([part], sheet);
  const svg = sheetSvg([part], result, sheet, 0);
  assert.match(svg, /width="80mm"/);
  assert.match(svg, /viewBox="0 0 80 50"/);
  assert.match(svg, /<path /);
  assert.match(svg, /sheet-outline/);

  const bytes = await layoutPdf([part], result, sheet);
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 1);
  const page = doc.getPage(0);
  const size = page.getSize();
  assert.ok(Math.abs(size.width - (80 * 72) / 25.4) < 0.2);
  assert.ok(Math.abs(size.height - (50 * 72) / 25.4) < 0.2);
});

test("copies cluster in a corner so the offcut stays intact", async () => {
  const part = rectPart("квадрат", 20, 20, 9);
  const sheet = settings({ width: 400, height: 400, margin: 0, gap: 0, step: 1, rotationMode: "none" });
  const result = await nestLayout([part], sheet);
  assert.equal(result.unplaced.length, 0);
  assert.equal(result.sheetCount, 1);
  const boxW = Math.max(...result.placements.map((item) => item.x + item.width));
  const boxH = Math.max(...result.placements.map((item) => item.y + item.height));
  assert.ok(boxW <= 70, `ширина блока ${boxW}`);
  assert.ok(boxH <= 70, `высота блока ${boxH}`);
  assertClear([part], result.placements, 0, sheet);
});

test("sheet files are named with the project, moscow time and sheet number", () => {
  const date = new Date("2026-12-08T14:56:00Z");
  assert.equal(sheetExportName("Мой проект", 0, "dxf", date), "Мой_проект_2026-12-08_17-56_01.dxf");
  assert.equal(sheetExportName("Мой проект", 2, "pdf", date), "Мой_проект_2026-12-08_17-56_03.pdf");
});

test("dxf export is a single sheet in millimeters", async () => {
  const part = rectPart("планка", 30, 10, 1);
  const sheet = settings({ width: 80, height: 50, margin: 0 });
  const result = await nestLayout([part], sheet);
  const dxf = sheetDxf([part], result, sheet, 0);
  assert.match(dxf, /\$INSUNITS/);
  assert.match(dxf, /\n70\n4\n/);
  assert.equal((dxf.match(/LWPOLYLINE/g) ?? []).length, 1);
});

test("a saved project opens with its parts", () => {
  const part = rectPart("кронштейн", 12, 8);
  const project = parseProject(
    serializeProject({
      version: 1,
      name: "Лаба",
      unitMode: "mm",
      split: "groups",
      settings: settings(),
      parts: [part],
      result: null,
    }),
  );
  assert.equal(project.name, "Лаба");
  assert.equal(project.parts[0]?.name, "кронштейн");
  assert.equal(project.parts[0]?.baseWidth, part.baseWidth);
});

test("demo set nests without overlaps", async () => {
  const parts = demoParts();
  const sheet = settings({
    width: 1220,
    height: 2440,
    margin: 10,
    gap: 5,
    step: 2,
    rotationMode: "quarter",
  });
  const started = performance.now();
  const result = await nestLayout(parts, sheet);
  const seconds = (performance.now() - started) / 1000;
  assert.equal(result.unplaced.length, 0);
  assert.ok(result.sheetCount >= 1);
  assert.ok(result.sheetCount <= 3, `too many sheets: ${result.sheetCount}`);
  assertClear(parts, result.placements, 5, sheet);
  assert.ok(seconds < 20, `nest took ${seconds.toFixed(1)}s`);
  const washer = parts.find((part) => part.name === "Шайба")!;
  assert.ok(washer.baseArea > 5000 && washer.baseArea < 7000, String(washer.baseArea));
  assert.ok(washer.curves.some((seg) => seg.t === "C"));
});
