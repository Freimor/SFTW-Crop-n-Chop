"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function wordsOf(text: string) {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function FeedbackDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [kind, setKind] = useState<"bug" | "feature">("bug");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const words = wordsOf(text);

  if (!open) return null;

  async function send() {
    if (!text.trim() || words > 300 || sending) return;
    setSending(true);
    setError("");
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ kind, text }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(data.error || "Не удалось отправить.");
      setText("");
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось отправить.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/55 p-4" onPointerDown={onClose}>
      <div
        className="w-full max-w-lg rounded-xl border border-border bg-card p-5 shadow-sm"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              ["bug", "Баг"],
              ["feature", "Фича"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={kind === value}
              onClick={() => setKind(value)}
              className={cn(
                "rounded-lg border px-3 py-2 text-sm",
                kind === value ? "border-[#ff6b00] bg-[#ff6b00] text-white" : "border-border bg-[#2a2a2a] text-muted-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Опишите баг или фичу"
          className="mt-3 min-h-40 w-full resize-y rounded-lg border border-input bg-[#2a2a2a] px-3 py-2 text-sm text-foreground outline-none"
        />
        <p className={cn("mt-1 text-xs", words > 300 ? "text-destructive" : "text-muted-foreground")}>{words} / 300 слов</p>
        {error ? <p className="mt-2 text-xs text-destructive">{error}</p> : null}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" size="lg" onClick={onClose}>
            Отмена
          </Button>
          <Button type="button" size="lg" disabled={sending || !text.trim() || words > 300} onClick={() => void send()}>
            {sending ? "Отправляю…" : "Отправить"}
          </Button>
        </div>
      </div>
    </div>
  );
}
