export function sanitizeProjectName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
  return cleaned.slice(0, 80) || "Crop-n-Chop";
}

export function moscowStamp(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${value("year")}-${value("month")}-${value("day")}_${value("hour")}-${value("minute")}`;
}

export function sheetExportName(projectName: string, sheetIndex: number, extension: string, date = new Date()): string {
  const sheet = String(sheetIndex + 1).padStart(2, "0");
  return `${sanitizeProjectName(projectName)}_${moscowStamp(date)}_${sheet}.${extension}`;
}
