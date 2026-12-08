"use client";

import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { MmField } from "@/components/mm-field";
import { formatMm, formatPercent, plural } from "@/lib/format";
import {
  SHEET_PRESETS,
  usableField,
  type NestResult,
  type Part,
  type SheetSettings,
} from "@/lib/model";
import type { NestProgress } from "@/lib/nest";
import { cn } from "@/lib/utils";

export function SheetPanel({
  settings,
  onChange,
  busy,
  progress,
  disabledReason,
  alert,
  stale,
  onNest,
  result,
  parts,
}: {
  settings: SheetSettings;
  onChange: (patch: Partial<SheetSettings>) => void;
  busy: boolean;
  progress: NestProgress | null;
  disabledReason: string | null;
  alert: string | null;
  stale: boolean;
  onNest: () => void;
  result: NestResult | null;
  parts: Part[];
}) {
  const field = usableField(settings);
  const activePreset = SHEET_PRESETS.find(
    (preset) => preset.width === settings.width && preset.height === settings.height,
  );

  return (
    <div className="flex flex-col gap-6 p-4">
      <section className="grid gap-3">
        <div>
          <h2 className="font-heading text-sm">Лист</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">Размер заготовки в миллиметрах.</p>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {SHEET_PRESETS.map((preset) => {
            const active = activePreset?.id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ width: preset.width, height: preset.height })}
                className={cn(
                  "rounded-lg border px-2 py-1.5 text-left text-xs leading-4 transition-colors",
                  active ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-muted",
                )}
              >
                {preset.name}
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
        <p className="font-mono text-[11px] text-muted-foreground">
          Поле под детали {formatMm(field.width, 0)}×{formatMm(field.height, 0)} мм
        </p>
      </section>

      <section className="grid gap-3">
        <h2 className="font-heading text-sm">Отступы</h2>
        <div className="grid grid-cols-2 gap-2">
          <MmField
            id="sheet-margin"
            label="От края"
            value={settings.margin}
            onCommit={(margin) => onChange({ margin })}
          />
          <MmField id="sheet-gap" label="Между деталями" value={settings.gap} onCommit={(gap) => onChange({ gap })} />
        </div>
        <p className="text-xs leading-5 text-muted-foreground">
          Зазор — минимальная дистанция между контурами. Если станок ведёт рез по линии, заложите в него ширину реза.
        </p>
      </section>

      <section className="grid gap-3">
        <h2 className="font-heading text-sm">Укладка</h2>
        <div className="grid gap-1.5">
          <span className="text-xs text-muted-foreground">Поворот деталей</span>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ["none", "Нет"],
                ["quarter", "90°"],
                ["free", "Любой"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={settings.rotationMode === mode}
                onClick={() => onChange({ rotationMode: mode })}
                className={cn(
                  "rounded-lg border px-2 py-1.5 text-xs",
                  settings.rotationMode === mode ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-muted",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {settings.rotationMode === "free" ? (
          <div className="grid gap-1.5">
            <span className="text-xs text-muted-foreground">Шаг угла</span>
            <div className="grid grid-cols-5 gap-1.5">
              {[5, 10, 15, 30, 45].map((angle) => (
                <button
                  key={angle}
                  type="button"
                  aria-pressed={settings.angleStep === angle}
                  onClick={() => onChange({ angleStep: angle })}
                  className={cn(
                    "rounded-lg border px-1 py-1.5 font-mono text-xs",
                    settings.angleStep === angle ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-muted",
                  )}
                >
                  {angle}°
                </button>
              ))}
            </div>
            <p className="text-xs leading-5 text-muted-foreground">
              Деталь пробует углы с этим шагом. Меньший шаг укладывает плотнее и считает дольше.
            </p>
          </div>
        ) : null}
        <div className="grid gap-1.5">
          <span className="text-xs text-muted-foreground">Шаг сетки</span>
          <div className="grid grid-cols-3 gap-1.5">
            {[1, 2, 5].map((step) => (
              <button
                key={step}
                type="button"
                aria-pressed={settings.step === step}
                onClick={() => onChange({ step })}
                className={cn(
                  "rounded-lg border px-2 py-1.5 font-mono text-xs",
                  settings.step === step ? "border-foreground bg-foreground text-background" : "border-border bg-card hover:bg-muted",
                )}
              >
                {step} мм
              </button>
            ))}
          </div>
          <p className="text-xs leading-5 text-muted-foreground">
            Детали собираются в угол, чтобы остаток листа остался одним куском. Зазор не меньше заданного, но может вырасти на величину шага.
          </p>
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

      <div className="sticky bottom-0 grid gap-2 border-t border-border bg-background/95 py-3 backdrop-blur-sm">
        {result ? (
          <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs leading-5">
            <p>
              {result.sheetCount} {plural(result.sheetCount, "лист", "листа", "листов")} · заполнение{" "}
              {formatPercent(result.utilization)}
            </p>
            {result.unplaced.length ? (
              <p className="text-destructive">
                Не поместились:{" "}
                {result.unplaced
                  .map((item) => {
                    const part = parts.find((candidate) => candidate.id === item.partId);
                    return `${part?.name ?? "деталь"} ×${item.count}`;
                  })
                  .join(", ")}
              </p>
            ) : (
              <p className="text-muted-foreground">Все детали на листах. Проверьте чертёж и скачайте файл.</p>
            )}
          </div>
        ) : null}
        <Button type="button" size="lg" className="w-full" disabled={busy || Boolean(disabledReason)} onClick={onNest}>
          {busy ? "Раскладываю…" : "Разложить"}
        </Button>
        {disabledReason ? <p className="text-xs leading-5 text-destructive">{disabledReason}</p> : null}
        {!disabledReason && alert ? <p className="text-xs leading-5 text-destructive">{alert}</p> : null}
        {stale ? <p className="text-xs leading-5 text-muted-foreground">Чертёж устарел. Разложите ещё раз, прежде чем скачивать файл.</p> : null}
        {busy && progress ? (
          <div className="grid gap-1">
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-primary transition-[width]"
                style={{ width: `${progress.total ? (progress.placed / progress.total) * 100 : 0}%` }}
              />
            </div>
            <p className="font-mono text-[11px] text-muted-foreground">
              Лист {progress.sheet} · {progress.placed} из {progress.total}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
