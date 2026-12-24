import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

export type FeedbackKind = "bug" | "feature";

export type FeedbackInput = {
  kind: FeedbackKind;
  text: string;
};

let db: DatabaseSync | null = null;

function database(): DatabaseSync {
  if (db) return db;
  const file = process.env.FEEDBACK_DB || "data/feedback.sqlite";
  mkdirSync(dirname(file), { recursive: true });
  db = new DatabaseSync(file);
  db.exec(`
    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL,
      kind TEXT NOT NULL,
      text TEXT NOT NULL,
      notified INTEGER NOT NULL DEFAULT 0
    )
  `);
  return db;
}

export function saveFeedback(input: FeedbackInput): number {
  const result = database()
    .prepare("INSERT INTO feedback (created_at, kind, text, notified) VALUES (?, ?, ?, 0)")
    .run(new Date().toISOString(), input.kind, input.text);
  return Number(result.lastInsertRowid);
}

export function markNotified(id: number) {
  database().prepare("UPDATE feedback SET notified = 1 WHERE id = ?").run(id);
}

export function wordCount(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}
