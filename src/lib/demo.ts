import { circleCurves, polygonCurves, rectCurves, type CurveSeg } from "@/lib/geom";
import { createPart, type Part } from "@/lib/model";

function must(part: Part | null, name: string): Part {
  if (!part) throw new Error(`Не удалось собрать демо «${name}»`);
  return part;
}

function uShape(): CurveSeg[] {
  return polygonCurves(
    [
      { x: 0, y: 0 },
      { x: 120, y: 0 },
      { x: 120, y: 18 },
      { x: 18, y: 18 },
      { x: 18, y: 62 },
      { x: 120, y: 62 },
      { x: 120, y: 80 },
      { x: 0, y: 80 },
    ],
    true,
  );
}

function bracket(): CurveSeg[] {
  return polygonCurves(
    [
      { x: 0, y: 0 },
      { x: 140, y: 0 },
      { x: 140, y: 36 },
      { x: 36, y: 36 },
      { x: 36, y: 140 },
      { x: 0, y: 140 },
    ],
    true,
  );
}

export function demoParts(): Part[] {
  const specs: Array<{ name: string; quantity: number; color: string; curves: CurveSeg[] }> = [
    { name: "Планка", quantity: 8, color: "#c2410c", curves: rectCurves(0, 0, 220, 48) },
    { name: "Полоса", quantity: 4, color: "#a16207", curves: rectCurves(0, 0, 420, 28) },
    {
      name: "Шайба",
      quantity: 8,
      color: "#0f766e",
      curves: [...circleCurves(0, 0, 46), ...circleCurves(0, 0, 14)],
    },
    { name: "Уголок", quantity: 6, color: "#1d4ed8", curves: bracket() },
    { name: "Овал", quantity: 6, color: "#7c3aed", curves: rectCurves(0, 0, 168, 64, 32, 32) },
    { name: "Скоба", quantity: 5, color: "#be123c", curves: uShape() },
  ];

  return specs.map((spec) =>
    must(
      createPart({
        id: `demo-${spec.name}`,
        name: spec.name,
        quantity: spec.quantity,
        color: spec.color,
        curves: spec.curves,
      }),
      spec.name,
    ),
  );
}
