"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatMm, parseMm } from "@/lib/format";
import { cn } from "@/lib/utils";

export function MmField({
  id,
  label,
  value,
  onCommit,
  className,
  min = 0,
}: {
  id: string;
  label?: string;
  value: number;
  onCommit: (value: number) => void;
  className?: string;
  min?: number;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? formatMm(value, 1);

  const commit = () => {
    const parsed = parseMm(text);
    setDraft(null);
    if (parsed === null || parsed < min) return;
    onCommit(parsed);
  };

  return (
    <div className={cn("grid gap-1.5", className)}>
      {label ? (
        <Label htmlFor={id} className="text-xs text-muted-foreground">
          {label}
        </Label>
      ) : null}
      <Input
        id={id}
        inputMode="decimal"
        value={text}
        className="font-mono tabular-nums"
        onFocus={() => setDraft(text)}
        onBlur={commit}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") (event.currentTarget as HTMLInputElement).blur();
        }}
      />
    </div>
  );
}
