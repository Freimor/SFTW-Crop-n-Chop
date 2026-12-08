import type { NestResult, Part, SheetSettings, SplitMode, UnitMode } from "@/lib/model";

export const PROJECT_VERSION = 1;

export type ProjectFile = {
  version: typeof PROJECT_VERSION;
  name: string;
  unitMode: UnitMode;
  split: SplitMode;
  settings: SheetSettings;
  parts: Part[];
  result: NestResult | null;
};

export function serializeProject(project: ProjectFile): string {
  return JSON.stringify({ ...project, version: PROJECT_VERSION });
}

export function parseProject(text: string): ProjectFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("Файл проекта повреждён.");
  }
  if (!isProject(data)) throw new Error("Это не файл проекта Crop 'n' Chop.");
  return data;
}

function isProject(value: unknown): value is ProjectFile {
  if (!value || typeof value !== "object") return false;
  const record = value as Partial<ProjectFile>;
  if (record.version !== PROJECT_VERSION) return false;
  if (typeof record.name !== "string") return false;
  if (!record.settings || !(record.settings.width > 0) || !(record.settings.height > 0)) return false;
  if (!Array.isArray(record.parts)) return false;
  return record.parts.every(
    (part) => part && typeof part.id === "string" && typeof part.name === "string" && Array.isArray(part.curves) && Array.isArray(part.baseOuters),
  );
}
