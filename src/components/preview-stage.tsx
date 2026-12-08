"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Expand, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { curvesToD, placeCurves } from "@/lib/geom";
import { formatMm, formatPercent } from "@/lib/format";
import type { NestResult, Part, SheetSettings } from "@/lib/model";
import { cn } from "@/lib/utils";

type View = { x: number; y: number; w: number; h: number };

function framed(sheetW: number, sheetH: number, aspect: number): View {
  const span = Math.max(sheetW, sheetH, 1);
  const padX = span * 0.06 + 18;
  const padTop = span * 0.11 + 28;
  const padBottom = span * 0.05 + 16;
  let x = -padX;
  let y = -padTop;
  let w = sheetW + padX * 2;
  let h = sheetH + padTop + padBottom;
  const safeAspect = aspect > 0.2 ? aspect : 1;
  if (w / h > safeAspect) {
    const nextH = w / safeAspect;
    y -= (nextH - h) / 2;
    h = nextH;
  } else {
    const nextW = h * safeAspect;
    x -= (nextW - w) / 2;
    w = nextW;
  }
  return { x, y, w, h };
}

export function PreviewStage({
  parts,
  settings,
  layoutSettings,
  result,
  stale,
  activeSheet,
  hoveredId,
  dragging,
  onSheet,
  onHover,
}: {
  parts: Part[];
  settings: SheetSettings;
  layoutSettings: SheetSettings | null;
  result: NestResult | null;
  stale: boolean;
  activeSheet: number;
  hoveredId: string | null;
  dragging: boolean;
  onSheet: (index: number) => void;
  onHover: (id: string | null) => void;
}) {
  const sheet = layoutSettings ?? settings;
  const stageRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>(() => framed(sheet.width, sheet.height, 1));
  const viewRef = useRef(view);
  const touched = useRef(false);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  const fit = () => {
    const rect = stageRef.current?.getBoundingClientRect();
    const aspect = rect && rect.height > 0 ? rect.width / rect.height : 1;
    const next = framed(sheet.width, sheet.height, aspect);
    viewRef.current = next;
    setView(next);
  };

  useEffect(() => {
    touched.current = false;
    fit();
    const node = stageRef.current;
    if (!node) return;
    const observer = new ResizeObserver(() => {
      if (!touched.current) fit();
    });
    observer.observe(node);
    return () => observer.disconnect();
    // fit reads the latest sheet size from this render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sheet.width, sheet.height]);

  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = node.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      touched.current = true;
      const current = viewRef.current;
      const px = (event.clientX - rect.left) / rect.width;
      const py = (event.clientY - rect.top) / rect.height;
      const factor = event.deltaY > 0 ? 1.12 : 1 / 1.12;
      const w = Math.min(Math.max(current.w * factor, Math.min(sheet.width, sheet.height) * 0.08), Math.max(sheet.width, sheet.height) * 8);
      const h = w * (current.h / current.w);
      const cx = current.x + current.w * px;
      const cy = current.y + current.h * py;
      const next = { x: cx - w * px, y: cy - h * py, w, h };
      viewRef.current = next;
      setView(next);
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    return () => node.removeEventListener("wheel", onWheel);
  }, [sheet.height, sheet.width]);

  const pan = useRef<{ px: number; py: number; vx: number; vy: number } | null>(null);
  const byId = useMemo(() => new Map(parts.map((part) => [part.id, part])), [parts]);
  const shapes = useMemo(() => {
    const placements = result?.placements.filter((placement) => placement.sheet === activeSheet) ?? [];
    return placements.flatMap((placement) => {
      const part = byId.get(placement.partId);
      if (!part) return [];
      return [
        {
          key: `${placement.partId}-${placement.instance}`,
          part,
          placement,
          d: curvesToD(
            placeCurves(part.curves, part.baseOuters, placement.rotation, part.baseWidth, part.baseHeight, part.scale, placement.x, placement.y),
          ),
        },
      ];
    });
  }, [activeSheet, byId, result]);

  const grid = gridStep(Math.max(sheet.width, sheet.height));
  const sheetStats = result?.sheets[activeSheet];
  const ruler = Math.max(sheet.width, sheet.height) * 0.011;

  return (
    <div className="flex min-h-[420px] flex-1 flex-col bg-transparent">
      <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
        <div className="font-mono text-[11px] text-foreground/80">
          {formatMm(sheet.width, 0)}×{formatMm(sheet.height, 0)} мм
          {sheetStats ? ` · край раскладки ${formatMm(sheetStats.usedRight, 0)}×${formatMm(sheetStats.usedBottom, 0)}` : ""}
        </div>
        <div className="flex items-center gap-1">
          <Button type="button" variant="outline" size="icon-sm" aria-label="Уменьшить" onClick={() => zoomBy(1.15)}>
            <ZoomOut />
          </Button>
          <Button type="button" variant="outline" size="icon-sm" aria-label="Увеличить" onClick={() => zoomBy(1 / 1.15)}>
            <ZoomIn />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              touched.current = false;
              fit();
            }}
          >
            <Expand />
            Вписать
          </Button>
        </div>
      </div>

      <div
        ref={stageRef}
        className={cn("relative min-h-0 flex-1 touch-none", dragging && "outline outline-2 outline-primary")}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          pan.current = { px: event.clientX, py: event.clientY, vx: view.x, vy: view.y };
        }}
        onPointerMove={(event) => {
          if (!pan.current || !stageRef.current) return;
          const rect = stageRef.current.getBoundingClientRect();
          const dx = event.clientX - pan.current.px;
          const dy = event.clientY - pan.current.py;
          if (Math.hypot(dx, dy) > 3) touched.current = true;
          const next = {
            ...viewRef.current,
            x: pan.current.vx - dx * (viewRef.current.w / rect.width),
            y: pan.current.vy - dy * (viewRef.current.h / rect.height),
          };
          viewRef.current = next;
          setView(next);
        }}
        onPointerUp={() => {
          pan.current = null;
        }}
      >
        {stale && result ? (
          <div className="pointer-events-none absolute inset-x-3 top-3 z-10 rounded-lg bg-foreground px-3 py-2 text-center text-xs text-background">
            Параметры изменились. Разложите заново — текущий чертёж уже не совпадает с настройками.
          </div>
        ) : null}
        {!parts.length ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="max-w-sm rounded-xl border border-border bg-card/95 px-5 py-4 text-center shadow-sm">
              <p className="font-mono text-sm tracking-[0.12em] uppercase">Перетащите SVG сюда</p>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Каждый файл — деталь или набор контуров. Потом укажите, сколько штук положить на листы.
              </p>
            </div>
          </div>
        ) : null}
        <svg viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} className="h-full w-full font-sans" role="img" aria-label="Предпросмотр раскладки">
          <rect x={0} y={0} width={sheet.width} height={sheet.height} fill="#f8fafc" stroke="#243044" strokeWidth={1.2} vectorEffect="non-scaling-stroke" />
          {settings.showGrid
            ? Array.from({ length: Math.floor(sheet.width / grid) }, (_, index) => {
                const x = (index + 1) * grid;
                return <line key={`vx${x}`} x1={x} y1={0} x2={x} y2={sheet.height} stroke="#e4e9f1" strokeWidth={1} vectorEffect="non-scaling-stroke" />;
              })
            : null}
          {settings.showGrid
            ? Array.from({ length: Math.floor(sheet.height / grid) }, (_, index) => {
                const y = (index + 1) * grid;
                return <line key={`hy${y}`} x1={0} y1={y} x2={sheet.width} y2={y} stroke="#e4e9f1" strokeWidth={1} vectorEffect="non-scaling-stroke" />;
              })
            : null}
          {settings.showMargin && sheet.margin > 0 ? (
            <rect
              x={sheet.margin}
              y={sheet.margin}
              width={Math.max(0, sheet.width - sheet.margin * 2)}
              height={Math.max(0, sheet.height - sheet.margin * 2)}
              fill="none"
              stroke="#8aa0b8"
              strokeDasharray="5 4"
              strokeWidth={1.2}
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
          <Ruler width={sheet.width} height={sheet.height} step={grid} font={ruler} />
          {shapes.map((shape) => {
            const hot = hoveredId === shape.part.id;
            return (
              <g key={shape.key}>
                <path
                  d={shape.d}
                  fill={shape.part.color}
                  fillOpacity={hot ? 0.95 : 0.8}
                  stroke={hot ? "#1c1915" : shape.part.color}
                  strokeWidth={hot ? 2.2 : 1.2}
                  vectorEffect="non-scaling-stroke"
                  fillRule="evenodd"
                  onPointerEnter={() => onHover(shape.part.id)}
                  onPointerLeave={() => onHover(null)}
                >
                  <title>
                    {shape.part.name} {shape.placement.instance}
                  </title>
                </path>
                {settings.showLabels && shape.placement.width > 28 && shape.placement.height > 14 ? (
                  <text
                    x={shape.placement.x + shape.placement.width / 2}
                    y={shape.placement.y + shape.placement.height / 2}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#1c1915"
                    fontSize={Math.min(16, Math.max(4, Math.min(shape.placement.width, shape.placement.height) * 0.2))}
                    style={{ fontFamily: "inherit" }}
                    pointerEvents="none"
                  >
                    {shape.part.quantity > 1 ? `${shape.part.name} ${shape.placement.instance}` : shape.part.name}
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
        {parts.length && !result ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
            <p className="chamfer-brand bg-[#2a2a2a] px-3 py-1.5 text-xs text-[#f5f5f5]">Нажмите «Разложить», чтобы увидеть раскладку</p>
          </div>
        ) : null}
      </div>

      {result && result.sheetCount > 0 ? (
        <div className="flex gap-2 overflow-x-auto border-t border-border px-3 py-2">
          {result.sheets.map((item) => (
            <button
              key={item.index}
              type="button"
              onClick={() => onSheet(item.index)}
              className={cn(
                "w-28 shrink-0 rounded-lg border bg-card p-1.5 text-left",
                item.index === activeSheet ? "border-[#ff6b00]" : "border-transparent",
              )}
            >
              <svg viewBox={`0 0 ${sheet.width} ${sheet.height}`} className="aspect-[3/4] w-full bg-white">
                <rect width={sheet.width} height={sheet.height} fill="#fbfaf6" stroke="#241f1a" strokeWidth={sheet.width / 80} />
                {result.placements
                  .filter((placement) => placement.sheet === item.index)
                  .map((placement) => {
                    const part = byId.get(placement.partId);
                    if (!part) return null;
                    const d = curvesToD(
                      placeCurves(
                        part.curves,
                        part.baseOuters,
                        placement.rotation,
                        part.baseWidth,
                        part.baseHeight,
                        part.scale,
                        placement.x,
                        placement.y,
                      ),
                    );
                    return <path key={`${placement.partId}-${placement.instance}`} d={d} fill={part.color} fillOpacity={0.9} fillRule="evenodd" />;
                  })}
              </svg>
              <span className="mt-1 flex justify-between font-mono text-[10px]">
                <span>Лист {item.index + 1}</span>
                <span>{formatPercent(item.utilization)}</span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );

  function zoomBy(factor: number) {
    touched.current = true;
    const current = viewRef.current;
    const w = current.w * factor;
    const h = current.h * factor;
    const next = {
      x: current.x + (current.w - w) / 2,
      y: current.y + (current.h - h) / 2,
      w,
      h,
    };
    viewRef.current = next;
    setView(next);
  }
}

function gridStep(span: number): number {
  if (span <= 350) return 20;
  if (span <= 900) return 50;
  return 100;
}

function Ruler({ width, height, step, font }: { width: number; height: number; step: number; font: number }) {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let x = 0; x <= width + 0.01; x += step) xs.push(Math.min(x, width));
  for (let y = 0; y <= height + 0.01; y += step) ys.push(Math.min(y, height));
  const tick = font * 0.35;
  return (
    <g fontSize={font} fontWeight={400} style={{ fontFamily: "inherit" }}>
      {xs.map((x) => (
        <g key={`rx${x}`}>
          <line x1={x} y1={0} x2={x} y2={-tick} stroke="#a3a3a3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          {x > 0 ? (
            <text x={x} y={-tick - font * 0.28} textAnchor="middle" fill="#e8e8e8" stroke="none">
              {Math.round(x)}
            </text>
          ) : null}
        </g>
      ))}
      {ys.map((y) => (
        <g key={`ry${y}`}>
          <line x1={0} y1={y} x2={-tick} y2={y} stroke="#a3a3a3" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          {y > 0 ? (
            <text x={-tick - font * 0.28} y={y} textAnchor="end" dominantBaseline="middle" fill="#e8e8e8" stroke="none">
              {Math.round(y)}
            </text>
          ) : null}
        </g>
      ))}
    </g>
  );
}
