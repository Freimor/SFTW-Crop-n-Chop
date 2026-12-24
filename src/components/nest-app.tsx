"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { FeedbackDialog } from "@/components/feedback-dialog";
import { Button } from "@/components/ui/button";
import { PartsPanel } from "@/components/parts-panel";
import { PreviewStage } from "@/components/preview-stage";
import { SheetPanel } from "@/components/sheet-panel";
import { downloadProject, downloadSheets, type ExportFormat } from "@/lib/download";
import { formatMm, plural } from "@/lib/format";
import {
  DEFAULT_SETTINGS,
  layoutSignature,
  settingsError,
  usableField,
  withWidth,
  type NestResult,
  type Part,
  type SheetSettings,
  type SplitMode,
  type UnitMode,
} from "@/lib/model";
import { NestCancelled, nestLayout, type NestProgress } from "@/lib/nest";
import { parseProject } from "@/lib/project";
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
      angleStep: 5,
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
  const [projectName, setProjectName] = useState("Crop 'n' Chop");
  const [unitMode, setUnitMode] = useState<UnitMode>("auto");
  const [split, setSplit] = useState<SplitMode>("groups");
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
  const projectRef = useRef<HTMLInputElement>(null);
  const run = useRef(0);
  const [exportOpen, setExportOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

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

  useEffect(() => {
    if (!exportOpen) return;
    const close = () => setExportOpen(false);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [exportOpen]);

  const signature = useMemo(() => layoutSignature(parts, settings), [parts, settings]);
  const stale = Boolean(frozen && frozen.signature !== signature);
  const fresh = Boolean(frozen && !stale);
  const total = parts.reduce((sum, part) => sum + Math.max(0, Math.floor(part.quantity)), 0);
  const problem = settingsError(settings) ?? (parts.length === 0 ? "Добавьте хотя бы одну деталь." : null);

  async function ingest(list: FileList | File[]) {
    const files = [...list];
    const imported: Part[] = [];
    const notes: string[] = [];
    const problems: string[] = [];
    for (const file of files) {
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
  const field = usableField(settings);
  const sheetCount = frozen?.result.sheetCount ?? 0;
  const progressValue = busy && progress?.total ? Math.round((progress.placed / progress.total) * 100) : fresh ? 100 : 0;

  function saveProject() {
    downloadProject({
      version: 1,
      name: projectName,
      unitMode,
      split,
      settings,
      parts,
      result: frozen && !stale ? frozen.result : null,
    });
  }

  async function openProject(file: File) {
    try {
      const project = parseProject(await file.text());
      setProjectName(project.name || "Crop 'n' Chop");
      setUnitMode(project.unitMode);
      setSplit(project.split === "auto" ? "groups" : project.split);
      setSettings({ ...DEFAULT_SETTINGS, ...project.settings, angleStep: 5 });
      setParts(project.parts);
      setWarnings([]);
      setNote("");
      setFailure(null);
      if (project.result && project.result.placements) {
        setFrozen({
          result: project.result,
          settings: { ...DEFAULT_SETTINGS, ...project.settings, angleStep: 5 },
          signature: layoutSignature(project.parts, { ...DEFAULT_SETTINGS, ...project.settings, angleStep: 5 }),
        });
        setActiveSheet(0);
      } else {
        setFrozen(null);
      }
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Не удалось открыть проект.");
    }
  }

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
        const files = [...event.dataTransfer.files];
        const project = files.find((file) => file.name.toLowerCase().endsWith(".json"));
        const svgs = files.filter((file) => file.name.toLowerCase().endsWith(".svg") || file.type === "image/svg+xml");
        if (project) void openProject(project);
        if (svgs.length) void ingest(svgs);
      }}
    >
      <header className="flex shrink-0 flex-wrap items-center gap-3 border-b border-border bg-card px-4 py-2">
        <div className="flex items-center gap-2.5">
          <img src="/logo.svg" alt="" className="h-9 w-auto" />
          <p className="font-heading text-sm font-semibold tracking-wide">Crop 'n' Chop</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] tracking-[0.12em] text-muted-foreground uppercase">Проект</span>
          <input
            value={projectName}
            aria-label="Имя проекта"
            size={Math.min(32, Math.max(projectName.length, 6))}
            onChange={(event) => setProjectName(event.target.value)}
            className="h-8 max-w-64 min-w-16 rounded-md border border-input bg-[#2a2a2a] px-2 text-sm text-foreground [field-sizing:content]"
          />
          <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
            {sheetCount} {plural(sheetCount, "лист", "листа", "листов")}
          </span>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => projectRef.current?.click()}>
            Открыть
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={saveProject}>
            Сохранить
          </Button>
          <div className="relative" onPointerDown={(event) => event.stopPropagation()}>
            <Button
              type="button"
              size="sm"
              disabled={!fresh || !frozen}
              title={fresh ? "Один файл на лист" : "Сначала разложите детали"}
              onClick={() => setExportOpen((open) => !open)}
            >
              Экспорт
            </Button>
            {exportOpen && fresh && frozen ? (
              <div className="absolute right-0 z-20 mt-1 w-36 overflow-hidden rounded-md border border-border bg-card shadow-sm">
                {(["svg", "pdf", "dxf"] as ExportFormat[]).map((format) => (
                  <button
                    key={format}
                    type="button"
                    className="block w-full px-3 py-2 text-left font-mono text-xs tracking-wide uppercase hover:bg-muted"
                    onClick={() => {
                      setExportOpen(false);
                      void downloadSheets(format, projectName, parts, frozen.result, exportSettings);
                    }}
                  >
                    {format}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => setFeedbackOpen(true)}
            className="h-8 rounded-lg bg-gradient-to-r from-[#e11d48] to-[#7c3aed] px-3 text-xs font-medium text-white"
          >
            Сообщить о баге или предложить фичу
          </button>
        </div>
      </header>
      <FeedbackDialog open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
      <div className="shrink-0 border-b border-border bg-card/70 px-4 py-2">
        <div className="flex flex-wrap items-center justify-between gap-3 font-mono text-[11px] font-normal text-muted-foreground">
          <span>{busy && progress ? `${progress.placed} из ${progress.total}` : ""}</span>
          <span>
            Рабочая зона {formatMm(field.width, 0)}×{formatMm(field.height, 0)} мм · {total}{" "}
            {plural(total, "деталь", "детали", "деталей")}
          </span>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-primary transition-[width]" style={{ width: `${progressValue}%` }} />
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        <aside className="order-2 flex min-h-0 flex-col border-border lg:order-1 lg:w-[320px] lg:shrink-0 lg:overflow-y-auto lg:border-r">
          <SheetPanel
            settings={settings}
            onChange={(patch) => setSettings((current) => ({ ...current, ...patch }))}
            busy={busy}
            disabledReason={problem}
            alert={failure}
            stale={stale}
            onNest={() => void layOut()}
            result={frozen?.result ?? null}
            parts={parts}
            layoutSettings={frozen?.settings ?? null}
            activeSheet={Math.min(activeSheet, Math.max(0, (frozen?.result.sheetCount ?? 1) - 1))}
            hoveredId={hoveredId}
            onSheet={setActiveSheet}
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
            unfitIds={!stale && frozen ? frozen.result.unplaced.map((item) => item.partId) : []}
            onUnitMode={setUnitMode}
            onSplit={setSplit}
            onUpload={() => fileRef.current?.click()}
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
            onRemove={(id) => {
              setParts((current) => current.filter((part) => part.id !== id));
              setFrozen((current) => {
                if (!current) return current;
                const stillThere = parts.some((part) => part.id !== id);
                return stillThere ? current : null;
              });
            }}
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
          const files = [...(event.target.files ?? [])];
          event.target.value = "";
          if (files.length) void ingest(files);
        }}
      />
      <input
        ref={projectRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void openProject(file);
        }}
      />
    </div>
  );
}
