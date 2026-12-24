"use client";

import { useEffect, useState, type ReactNode } from "react";

type QueueView = {
  enabled: boolean;
  state: "active" | "waiting" | "full";
  position: number;
  active: number;
  slots: number;
  waiting: number;
};

let joining: Promise<QueueView> | null = null;

async function post(path: string): Promise<QueueView> {
  const response = await fetch(path, { method: "POST", credentials: "same-origin" });
  const data = (await response.json()) as QueueView & { error?: string };
  if (!response.ok) throw new Error(data.error || "Не удалось встать в очередь.");
  return data;
}

function joinOnce() {
  if (!joining) {
    joining = post("/api/queue/join").finally(() => {
      joining = null;
    });
  }
  return joining;
}

export function QueueGate({ children }: { children: ReactNode }) {
  const [view, setView] = useState<QueueView | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let stopped = false;
    let timer = 0;

    async function enter() {
      try {
        const next = await joinOnce();
        if (stopped) return;
        setView(next);
        setError("");
      } catch (reason) {
        if (!stopped) setError(reason instanceof Error ? reason.message : "Не удалось связаться с сервером.");
      }
    }

    async function ping() {
      try {
        const next = await post("/api/queue/ping");
        if (stopped) return;
        setView(next);
        setError("");
      } catch {
        if (!stopped) await enter();
      }
    }

    void enter();
    timer = window.setInterval(() => void ping(), 8000);

    const leave = () => {
      navigator.sendBeacon("/api/queue/leave");
    };
    window.addEventListener("pagehide", leave);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener("pagehide", leave);
    };
  }, []);

  if (view && (!view.enabled || view.state === "active")) return children;

  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <section className="w-full max-w-md rounded-xl border border-border bg-card px-6 py-6">
        <img src="/logo.svg" alt="" className="h-10 w-auto" />
        <h1 className="mt-4 text-lg font-semibold">{"Crop 'n' Chop"}</h1>
        {error ? <p className="mt-3 text-sm leading-6 text-destructive">{error}</p> : null}
        {!error && !view ? <p className="mt-3 text-sm leading-6 text-muted-foreground">Проверяю очередь…</p> : null}
        {view?.state === "waiting" ? (
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Сейчас внутри {view.active} из {view.slots}.{" "}
            {view.position <= 1 ? "Вы следующий." : `Перед вами ${view.position - 1}.`} Ваше место: {view.position}.
          </p>
        ) : null}
        {view?.state === "full" ? (
          <p className="mt-3 text-sm leading-6 text-muted-foreground">Очередь заполнена. Попробуйте зайти позже.</p>
        ) : null}
        <p className="mt-4 text-xs leading-5 text-muted-foreground">
          Файлы остаются в браузере. Сервер только пускает людей по очереди.
        </p>
      </section>
    </main>
  );
}
