"use client";

import { useEffect, useRef } from "react";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { MmField } from "@/components/mm-field";
import { curvesToD, placeCurves } from "@/lib/geom";
import { formatPercent } from "@/lib/format";
import { SHEET_PRESETS, type NestResult, type Part, type SheetSettings } from "@/lib/model";
import { cn } from "@/lib/utils";

export function SheetPanel({
  settings,
  onChange,
  busy,
  disabledReason,
  alert,
  stale,
  onNest,
  result,
  parts,
  layoutSettings,
  activeSheet,
  onSheet,
  hoveredId,
}: {
  settings: SheetSettings;
  onChange: (patch: Partial<SheetSettings>) => void;
  busy: boolean;
  disabledReason: string | null;
  alert: string | null;
  stale: boolean;
  onNest: () => void;
  result: NestResult | null;
  parts: Part[];
  layoutSettings: SheetSettings | null;
  activeSheet: number;
  onSheet: (index: number) => void;
  hoveredId: string | null;
}) {
  const activePreset = SHEET_PRESETS.find(
    (preset) => preset.width === settings.width && preset.height === settings.height,
  );

  const byId = new Map(parts.map((part) => [part.id, part]));
  const sheet = layoutSettings ?? settings;
  const listRef = useRef<HTMLDivElement>(null);
  const hotSheets = new Set(
    hoveredId && result ? result.placements.filter((placement) => placement.partId === hoveredId).map((placement) => placement.sheet) : [],
  );

  useEffect(() => {
    listRef.current?.querySelector("[data-hot='true']")?.scrollIntoView({ block: "nearest" });
  }, [hoveredId]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex flex-col gap-6 p-4">
      <section className="grid gap-3">
        <h2 className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">Заготовка</h2>
        <div className="max-h-40 overflow-y-auto rounded-md border border-border">
          {SHEET_PRESETS.map((preset) => {
            const active = activePreset?.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ width: preset.width, height: preset.height })}
                className={cn(
                  "flex w-full items-center justify-between gap-3 border-b border-border px-2.5 py-2 text-left text-xs last:border-b-0",
                  active ? "bg-[#ff6b00] text-white" : "bg-card hover:bg-[#545454]",
                )}
              >
                <span>{preset.name}</span>
                <span className={cn("font-mono text-[11px] font-normal", active ? "text-white/80" : "text-muted-foreground")}>
                  {preset.width}×{preset.height}
                </span>
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
          <MmField id="sheet-width" label="Ширина" value={settings.width} min={1} onCommit={(width) => onChange({ width })} />
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="mb-0.5"
            aria-label="Поменять ширину и высоту"
            onClick={() => onChange({ width: settings.height, height: settings.width })}
          >
            <ArrowLeftRight />
          </Button>
          <MmField id="sheet-height" label="Высота" value={settings.height} min={1} onCommit={(height) => onChange({ height })} />
        </div>
      </section>

      <section className="grid gap-3">
        <h2 className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">Отступы</h2>
        <div className="grid grid-cols-2 gap-2">
          <MmField
            id="sheet-margin"
            label="От края"
            value={settings.margin}
            onCommit={(margin) => onChange({ margin })}
          />
          <MmField id="sheet-gap" label="Между деталями" value={settings.gap} onCommit={(gap) => onChange({ gap })} />
        </div>
      </section>

      <section className="grid gap-3">
        <h2 className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">Укладка</h2>
        <div className="grid gap-1.5">
          <span className="text-xs text-muted-foreground">Поворот деталей</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ["none", "Без поворота"],
                ["quarter", "90°"],
                ["free", "Под любым углом"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={settings.rotationMode === mode}
                onClick={() => onChange(mode === "free" ? { rotationMode: mode, angleStep: 5 } : { rotationMode: mode })}
                className={cn(
                  "rounded-lg border px-1 py-1.5 text-[11px] leading-tight",
                  settings.rotationMode === mode ? "border-[#ff6b00] bg-[#ff6b00] text-white" : "border-border bg-card hover:bg-[#545454]",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-1.5">
          <span className="text-xs text-muted-foreground">Точность укладки (влияет на производительность)</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                [1, "Точно"],
                [2, "Оптимально"],
                [5, "Быстро"],
              ] as const
            ).map(([step, label]) => (
              <button
                key={step}
                type="button"
                aria-pressed={settings.step === step}
                onClick={() => onChange({ step })}
                className={cn(
                  "rounded-lg border px-1 py-1.5 text-[11px] leading-tight",
                  settings.step === step ? "border-[#ff6b00] bg-[#ff6b00] text-white" : "border-border bg-card hover:bg-[#545454]",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="sheet-outline" className="text-sm font-normal">
            Контур листа в файле
          </Label>
          <Switch
            id="sheet-outline"
            checked={settings.includeOutline}
            onCheckedChange={(checked) => onChange({ includeOutline: checked })}
          />
        </div>
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="show-labels" className="text-sm font-normal">
            Подписи на предпросмотре
          </Label>
          <Switch
            id="show-labels"
            checked={settings.showLabels}
            onCheckedChange={(checked) => onChange({ showLabels: checked })}
          />
        </div>
      </section>

        </div>
      </div>
      <div className="grid shrink-0 gap-2 border-t border-border px-4 py-3">
        {!stale && result?.unplaced.some((item) => parts.some((part) => part.id === item.partId)) ? (
          <p className="text-xs leading-5 text-destructive">
            Не поместились:{" "}
            {result.unplaced
              .filter((item) => parts.some((part) => part.id === item.partId))
              .map((item) => {
                const part = parts.find((candidate) => candidate.id === item.partId);
                return `${part?.name ?? "деталь"} ×${item.count}. ${item.reason}`;
              })
              .join(" ")}
          </p>
        ) : null}
        <Button type="button" size="lg" className="w-full" disabled={busy || Boolean(disabledReason)} onClick={onNest}>
          {busy ? "Раскладываю…" : "Разложить"}
        </Button>
        {disabledReason ? <p className="text-xs leading-5 text-destructive">{disabledReason}</p> : null}
        {!disabledReason && alert ? <p className="text-xs leading-5 text-destructive">{alert}</p> : null}
        {stale ? <p className="text-xs leading-5 text-muted-foreground">Чертёж устарел. Разложите ещё раз перед экспортом.</p> : null}
      </div>
      {result && result.sheetCount > 0 ? (
        <div ref={listRef} className="flex max-h-80 min-h-0 flex-col gap-2 overflow-y-auto border-t border-border px-3 py-2 lg:max-h-none lg:min-h-36 lg:flex-1">
          {result.sheets.map((item) => {
            const holds = hotSheets.has(item.index);
            return (
            <button
              key={item.index}
              type="button"
              data-hot={holds ? "true" : undefined}
              onClick={() => onSheet(item.index)}
              className={cn(
                "flex w-full shrink-0 items-center gap-2 rounded-lg border bg-card p-1.5 text-left",
                holds ? "border-[#ff6b00] bg-[#ff6b00]/20" : item.index === activeSheet ? "border-[#ff6b00]" : "border-transparent",
                hoveredId && !holds && "opacity-40",
              )}
            >
              <svg
                viewBox={`0 0 ${sheet.width} ${sheet.height}`}
                className="h-14 w-auto max-w-24 shrink-0 bg-white"
                style={{ aspectRatio: `${sheet.width} / ${sheet.height}` }}
              >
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
                    const marked = hoveredId === part.id;
                    return (
                      <path
                        key={`${placement.partId}-${placement.instance}`}
                        d={d}
                        fill={part.color}
                        fillOpacity={marked ? 1 : hoveredId ? 0.2 : 0.9}
                        stroke={marked ? "#ff6b00" : "none"}
                        strokeWidth={sheet.width / 40}
                        fillRule="evenodd"
                      />
                    );
                  })}
              </svg>
              <span className="min-w-0 text-xs">
                <span className="block">Лист {item.index + 1}</span>
                <span className="text-muted-foreground">{formatPercent(item.utilization)}</span>
              </span>
            </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
