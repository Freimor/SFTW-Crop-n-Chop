"use client";

import { useState } from "react";
import { Minus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { MmField } from "@/components/mm-field";
import { curvesToD } from "@/lib/geom";
import { formatMm, plural } from "@/lib/format";
import { partSize, type Part, type SplitMode, type UnitMode } from "@/lib/model";
import { cn } from "@/lib/utils";

const UNITS: Array<{ id: UnitMode; label: string }> = [
  { id: "auto", label: "Авто" },
  { id: "mm", label: "Миллиметры" },
  { id: "cm", label: "Сантиметры" },
  { id: "in", label: "Дюймы" },
  { id: "pt", label: "Пункты" },
  { id: "px", label: "Пиксели, 96 dpi" },
];

const SPLITS: Array<{ id: SplitMode; label: string }> = [
  { id: "groups", label: "Каждая фигура в своей группе" },
  { id: "file", label: "Все фигуры в одной группе" },
  { id: "shapes", label: "Все элементы разгруппированы" },
];

export function PartsPanel({
  parts,
  unitMode,
  split,
  note,
  warnings,
  hoveredId,
  unfitIds,
  onUnitMode,
  onSplit,
  onUpload,
  onClear,
  onHover,
  onRename,
  onQuantity,
  onWidth,
  onRotate,
  onRemove,
}: {
  parts: Part[];
  unitMode: UnitMode;
  split: SplitMode;
  note: string;
  warnings: string[];
  hoveredId: string | null;
  unfitIds: string[];
  onUnitMode: (mode: UnitMode) => void;
  onSplit: (mode: SplitMode) => void;
  onUpload: () => void;
  onClear: () => void;
  onHover: (id: string | null) => void;
  onRename: (id: string, name: string) => void;
  onQuantity: (id: string, quantity: number) => void;
  onWidth: (id: string, width: number) => void;
  onRotate: (id: string, allow: boolean) => void;
  onRemove: (id: string) => void;
}) {
  const total = parts.reduce((sum, part) => sum + part.quantity, 0);

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xs font-medium tracking-[0.14em] text-muted-foreground uppercase">Детали</h2>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {parts.length
              ? `${parts.length} ${plural(parts.length, "тип", "типа", "типов")} · ${total} ${plural(total, "штука", "штуки", "штук")}`
              : "Загрузите SVG."}
          </p>
        </div>
        {parts.length ? (
          <Button type="button" variant="ghost" size="sm" onClick={onClear}>
            Очистить
          </Button>
        ) : null}
      </div>

      <Button type="button" onClick={onUpload}>
        Загрузить SVG
      </Button>

      <div className="grid gap-2">
        <label className="grid gap-1.5 text-xs text-muted-foreground">
          Единицы SVG
          <select
            value={unitMode}
            onChange={(event) => onUnitMode(event.target.value as UnitMode)}
            className="h-8 rounded-lg border border-input bg-card px-2 text-sm text-foreground"
          >
            {UNITS.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5 text-xs text-muted-foreground">
          Способ группировки векторов
          <select
            value={split}
            onChange={(event) => onSplit(event.target.value as SplitMode)}
            className="h-8 rounded-lg border border-input bg-card px-2 text-sm text-foreground"
          >
            {SPLITS.map((mode) => (
              <option key={mode.id} value={mode.id}>
                {mode.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {note ? <p className="rounded-lg bg-muted px-3 py-2 text-xs leading-5">{note}</p> : null}
      {warnings.map((warning) => (
        <p key={warning} className="rounded-lg bg-destructive/10 px-3 py-2 text-xs leading-5 text-destructive">
          {warning}
        </p>
      ))}

      <div className="grid gap-2">
        {parts.map((part) => (
          <PartCard
            key={part.id}
            part={part}
            active={hoveredId === part.id}
            unfit={unfitIds.includes(part.id)}
            onHover={onHover}
            onRename={onRename}
            onQuantity={onQuantity}
            onWidth={onWidth}
            onRotate={onRotate}
            onRemove={onRemove}
          />
        ))}
      </div>
    </div>
  );
}

function PartCard({
  part,
  active,
  unfit,
  onHover,
  onRename,
  onQuantity,
  onWidth,
  onRotate,
  onRemove,
}: {
  part: Part;
  active: boolean;
  unfit: boolean;
  onHover: (id: string | null) => void;
  onRename: (id: string, name: string) => void;
  onQuantity: (id: string, quantity: number) => void;
  onWidth: (id: string, width: number) => void;
  onRotate: (id: string, allow: boolean) => void;
  onRemove: (id: string) => void;
}) {
  const size = partSize(part);
  const [draft, setDraft] = useState<string | null>(null);
  const name = draft ?? part.name;
  const pad = Math.max(size.width, size.height) * 0.08;

  return (
    <div>
    <article
      className={cn("rounded-lg border bg-card p-2.5", active ? "border-foreground" : "border-border", unfit && "opacity-40")}
      onMouseEnter={() => onHover(part.id)}
      onMouseLeave={() => onHover(null)}
    >
      <div className="flex gap-2.5">
        <svg viewBox={`${-pad} ${-pad} ${part.baseWidth + pad * 2} ${part.baseHeight + pad * 2}`} className="size-14 shrink-0 rounded-md bg-white">
          <path d={curvesToD(part.curves)} fill={part.color} fillOpacity={0.88} stroke={part.color} strokeWidth={Math.max(part.baseWidth, part.baseHeight) / 48} fillRule="evenodd" />
        </svg>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <input
              value={name}
              aria-label="Название детали"
              onChange={(event) => setDraft(event.target.value)}
              onBlur={() => {
                onRename(part.id, name.trim() || part.name);
                setDraft(null);
              }}
              className="h-7 min-w-0 flex-1 bg-transparent text-sm font-medium outline-none"
            />
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Удалить ${part.name}`} onClick={() => onRemove(part.id)}>
              <Trash2 />
            </Button>
          </div>
          <p className="font-mono text-[11px] text-muted-foreground">
            {formatMm(size.width)} × {formatMm(size.height)} мм
          </p>
          <div className="mt-2 flex items-center gap-1">
            <Button type="button" variant="outline" size="icon-sm" aria-label="Меньше" onClick={() => onQuantity(part.id, part.quantity - 1)}>
              <Minus />
            </Button>
            <Input
              aria-label="Количество"
              inputMode="numeric"
              value={String(part.quantity)}
              onChange={(event) => {
                const parsed = Number(event.target.value.replace(",", "."));
                if (Number.isFinite(parsed)) onQuantity(part.id, parsed);
              }}
              className="h-7 w-14 px-1 text-center font-mono tabular-nums"
            />
            <Button type="button" variant="outline" size="icon-sm" aria-label="Больше" onClick={() => onQuantity(part.id, part.quantity + 1)}>
              <Plus />
            </Button>
            <span className="text-xs text-muted-foreground">шт.</span>
          </div>
        </div>
      </div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <MmField
          id={`width-${part.id}`}
          label="Ширина, мм"
          value={size.width}
          min={0.1}
          className="w-28"
          onCommit={(width) => onWidth(part.id, width)}
        />
        <div className="mb-1 flex items-center gap-2">
          <Label htmlFor={`rotate-${part.id}`} className="text-xs font-normal text-muted-foreground">
            Поворот
          </Label>
          <Switch id={`rotate-${part.id}`} size="sm" checked={part.allowRotate} onCheckedChange={(checked) => onRotate(part.id, checked)} />
        </div>
      </div>
    </article>
    {unfit ? (
      <p className="mt-1 rounded-lg border border-border bg-[#2a2a2a] px-3 py-2 text-xs leading-5 text-muted-foreground">
        Не помещается при текущих настройках
      </p>
    ) : null}
    </div>
  );
}
