"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FileArchive, FileImage, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PartsPanel } from "@/components/parts-panel";
import { PreviewStage } from "@/components/preview-stage";
import { SheetPanel } from "@/components/sheet-panel";
import { downloadAllSvg, downloadPdf, downloadSheetSvg } from "@/lib/download";
import { demoParts } from "@/lib/demo";
import { formatPercent, plural } from "@/lib/format";
import {
  DEFAULT_SETTINGS,
  layoutSignature,
  settingsError,
  withWidth,
  type NestResult,
  type Part,
  type SheetSettings,
  type SplitMode,
  type UnitMode,
} from "@/lib/model";
import { NestCancelled, nestLayout, type NestProgress } from "@/lib/nest";
import { importSvgText } from "@/lib/svg-import";

const STORAGE_KEY = "kroy.settings";

type Frozen = {
  result: NestResult;
  settings: SheetSettings;
  signature: string;
};

function loadSettings(): SheetSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SheetSettings> & { allowRotate?: boolean };
    const angleStep = Number(parsed.angleStep);
    const next: SheetSettings = {
      ...DEFAULT_SETTINGS,
      width: Number(parsed.width) || DEFAULT_SETTINGS.width,
      height: Number(parsed.height) || DEFAULT_SETTINGS.height,
      margin: Number(parsed.margin),
      gap: Number(parsed.gap),
      rotationMode:
        parsed.rotationMode === "none" || parsed.rotationMode === "quarter" || parsed.rotationMode === "free"
          ? parsed.rotationMode
          : parsed.allowRotate === false
            ? "none"
            : "quarter",
      angleStep: angleStep === 5 || angleStep === 10 || angleStep === 15 || angleStep === 30 || angleStep === 45 ? angleStep : 15,
      step: parsed.step === 1 || parsed.step === 5 ? parsed.step : 2,
      includeOutline: Boolean(parsed.includeOutline),
      showLabels: parsed.showLabels !== false,
      showMargin: parsed.showMargin !== false,
      showGrid: parsed.showGrid !== false,
    };
    if (!Number.isFinite(next.margin) || next.margin < 0) next.margin = DEFAULT_SETTINGS.margin;
    if (!Number.isFinite(next.gap) || next.gap < 0) next.gap = DEFAULT_SETTINGS.gap;
    return settingsError(next) ? DEFAULT_SETTINGS : next;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function NestApp() {
  const [settings, setSettings] = useState<SheetSettings>(DEFAULT_SETTINGS);
  const [ready, setReady] = useState(false);
  const [parts, setParts] = useState<Part[]>([]);
  const [unitMode, setUnitMode] = useState<UnitMode>("auto");
  const [split, setSplit] = useState<SplitMode>("auto");
  const [note, setNote] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<NestProgress | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [frozen, setFrozen] = useState<Frozen | null>(null);
  const [activeSheet, setActiveSheet] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const run = useRef(0);

  useEffect(() => {
    const stored = loadSettings();
    const frame = requestAnimationFrame(() => {
      setSettings(stored);
      setReady(true);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [ready, settings]);

  const signature = useMemo(() => layoutSignature(parts, settings), [parts, settings]);
  const stale = Boolean(frozen && frozen.signature !== signature);
  const fresh = Boolean(frozen && !stale);
  const total = parts.reduce((sum, part) => sum + Math.max(0, Math.floor(part.quantity)), 0);
  const problem = settingsError(settings) ?? (parts.length === 0 ? "Добавьте хотя бы одну деталь." : null);

  async function ingest(list: FileList | File[]) {
    const imported: Part[] = [];
    const notes: string[] = [];
    const problems: string[] = [];
    for (const file of list) {
      const isSvg = file.name.toLowerCase().endsWith(".svg") || file.type === "image/svg+xml";
      if (!isSvg) {
        problems.push(`${file.name}: нужен файл SVG.`);
        continue;
      }
      try {
        const text = await file.text();
        const result = importSvgText(text, file.name, { unitMode, split });
        imported.push(...result.parts);
        if (result.note) notes.push(`${file.name}: ${result.note}`);
        problems.push(...result.warnings);
      } catch (error) {
        problems.push(error instanceof Error ? error.message : `Не удалось прочитать ${file.name}.`);
      }
    }
    if (imported.length) setParts((current) => [...current, ...imported]);
    setNote(notes.at(-1) ?? "");
    setWarnings([...new Set(problems)]);
  }

  async function layOut() {
    if (problem) return;
    const id = ++run.current;
    const snapshot = parts.map((part) => ({ ...part }));
    const sheet = { ...settings };
    const sign = layoutSignature(snapshot, sheet);
    setBusy(true);
    setFailure(null);
    setProgress({ placed: 0, total: snapshot.reduce((sum, part) => sum + part.quantity, 0), sheet: 1 });
    try {
      const result = await nestLayout(snapshot, sheet, {
        onProgress: (value) => {
          if (run.current === id) setProgress(value);
        },
        shouldCancel: () => run.current !== id,
      });
      if (run.current !== id) return;
      setFrozen({ result, settings: sheet, signature: sign });
      setActiveSheet(0);
    } catch (error) {
      if (error instanceof NestCancelled || run.current !== id) return;
      setFailure(error instanceof Error ? error.message : "Не удалось разложить детали.");
    } finally {
      if (run.current === id) {
        setBusy(false);
        setProgress(null);
      }
    }
  }

  const exportSettings = frozen
    ? { ...frozen.settings, includeOutline: settings.includeOutline }
    : settings;

  return (
    <div
      className="flex h-dvh flex-col"
      onDragOver={(event) => {
        if (![...event.dataTransfer.types].includes("Files")) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node)) return;
        setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (event.dataTransfer.files.length) void ingest(event.dataTransfer.files);
      }}
    >
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-card px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-primary text-sm font-heading text-primary-foreground">К</span>
          <div>
            <p className="font-heading text-base leading-none">Крой</p>
            <p className="mt-1 text-[11px] text-muted-foreground">Раскладка на листах</p>
          </div>
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">
          {total} {plural(total, "деталь", "детали", "деталей")}
          {fresh && frozen ? ` · ${frozen.result.sheetCount} ${plural(frozen.result.sheetCount, "лист", "листа", "листов")} · ${formatPercent(frozen.result.utilization)}` : ""}
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" disabled={!fresh || !frozen} title={fresh ? "SVG текущего листа" : "Сначала разложите детали"} onClick={() => frozen && downloadSheetSvg(parts, frozen.result, exportSettings, activeSheet)}>
            <FileImage />
            SVG листа
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={!fresh || !frozen} title={fresh ? "Архив SVG, по файлу на лист" : "Сначала разложите детали"} onClick={() => frozen && void downloadAllSvg(parts, frozen.result, exportSettings)}>
            <FileArchive />
            Все SVG
          </Button>
          <Button type="button" size="sm" disabled={!fresh || !frozen} title={fresh ? "PDF со всеми листами" : "Сначала разложите детали"} onClick={() => frozen && void downloadPdf(parts, frozen.result, exportSettings)}>
            <FileText />
            PDF
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <aside className="order-2 border-border lg:order-1 lg:w-[320px] lg:shrink-0 lg:overflow-y-auto lg:border-r">
          <SheetPanel
            settings={settings}
            onChange={(patch) => setSettings((current) => ({ ...current, ...patch }))}
            busy={busy}
            progress={progress}
            disabledReason={problem}
            alert={failure}
            stale={stale}
            onNest={() => void layOut()}
            result={frozen?.result ?? null}
            parts={parts}
          />
        </aside>
        <main className="order-1 flex min-h-[70vh] flex-col lg:order-2 lg:min-h-0 lg:flex-1">
          <PreviewStage
            parts={parts}
            settings={settings}
            layoutSettings={frozen?.settings ?? null}
            result={frozen?.result ?? null}
            stale={stale}
            activeSheet={Math.min(activeSheet, Math.max(0, (frozen?.result.sheetCount ?? 1) - 1))}
            hoveredId={hoveredId}
            dragging={dragging}
            onSheet={setActiveSheet}
            onHover={setHoveredId}
          />
        </main>
        <aside className="order-3 border-border lg:w-[360px] lg:shrink-0 lg:overflow-y-auto lg:border-l">
          <PartsPanel
            parts={parts}
            unitMode={unitMode}
            split={split}
            note={note}
            warnings={warnings}
            hoveredId={hoveredId}
            onUnitMode={setUnitMode}
            onSplit={setSplit}
            onUpload={() => fileRef.current?.click()}
            onDemo={() => {
              setParts((current) => {
                const ids = new Set(current.map((part) => part.id));
                const freshParts = demoParts().filter((part) => !ids.has(part.id));
                if (!freshParts.length) {
                  setNote("Демо-набор уже в списке.");
                  return current;
                }
                setNote("Демо-детали в миллиметрах. Нажмите «Разложить».");
                return [...current, ...freshParts];
              });
            }}
            onClear={() => {
              setParts([]);
              setFrozen(null);
              setWarnings([]);
              setNote("");
            }}
            onHover={setHoveredId}
            onRename={(id, name) => setParts((current) => current.map((part) => (part.id === id ? { ...part, name: name.slice(0, 80) } : part)))}
            onQuantity={(id, quantity) =>
              setParts((current) =>
                current.map((part) =>
                  part.id === id ? { ...part, quantity: Math.max(1, Math.min(500, Math.floor(quantity) || 1)) } : part,
                ),
              )
            }
            onWidth={(id, width) => setParts((current) => current.map((part) => (part.id === id ? withWidth(part, width) : part)))}
            onRotate={(id, allow) => setParts((current) => current.map((part) => (part.id === id ? { ...part, allowRotate: allow } : part)))}
            onRemove={(id) => setParts((current) => current.filter((part) => part.id !== id))}
          />
        </aside>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept=".svg,image/svg+xml"
        multiple
        className="hidden"
        onChange={(event) => {
          if (event.target.files?.length) void ingest(event.target.files);
          event.target.value = "";
        }}
      />
    </div>
  );
}
