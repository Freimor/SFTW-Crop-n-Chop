export type QueueConfig = {
  slots: number;
  maxWaiting: number;
  ttlMs: number;
  perIp: number;
};

export type QueueState = "active" | "waiting" | "full";

export type QueueView = {
  enabled: boolean;
  state: QueueState;
  position: number;
  active: number;
  slots: number;
  waiting: number;
};

type Entry = {
  id: string;
  ip: string;
  joinedAt: number;
  lastSeen: number;
  active: boolean;
};

export function queueConfigFromEnv(env: Record<string, string | undefined> = process.env): QueueConfig | null {
  const slots = Number(env.QUEUE_SLOTS ?? "0");
  if (!Number.isFinite(slots) || slots <= 0) return null;
  const maxWaiting = Number(env.QUEUE_MAX ?? "40");
  const perIp = Number(env.QUEUE_PER_IP ?? "1");
  return {
    slots: Math.min(50, Math.floor(slots)),
    maxWaiting: Number.isFinite(maxWaiting) ? Math.min(500, Math.max(1, Math.floor(maxWaiting))) : 40,
    ttlMs: 30_000,
    perIp: Number.isFinite(perIp) ? Math.min(10, Math.max(1, Math.floor(perIp))) : 1,
  };
}

export function createQueue(config: QueueConfig) {
  const entries = new Map<string, Entry>();

  function sweep(now: number) {
    for (const entry of entries.values()) {
      if (now - entry.lastSeen > config.ttlMs) entries.delete(entry.id);
    }
    promote(now);
  }

  function activeCount() {
    let count = 0;
    for (const entry of entries.values()) if (entry.active) count += 1;
    return count;
  }

  function waitingList() {
    return [...entries.values()].filter((entry) => !entry.active).sort((a, b) => a.joinedAt - b.joinedAt);
  }

  function activeForIp(ip: string) {
    if (ip === "direct") return 0;
    let count = 0;
    for (const entry of entries.values()) if (entry.active && entry.ip === ip) count += 1;
    return count;
  }

  function promote(now: number) {
    for (const entry of waitingList()) {
      if (activeCount() >= config.slots) break;
      if (entry.ip !== "direct" && activeForIp(entry.ip) >= config.perIp) continue;
      entry.active = true;
      entry.lastSeen = now;
    }
  }

  function view(entry: Entry): QueueView {
    const waiting = waitingList();
    const position = entry.active ? 0 : waiting.findIndex((item) => item.id === entry.id) + 1;
    return {
      enabled: true,
      state: entry.active ? "active" : "waiting",
      position,
      active: activeCount(),
      slots: config.slots,
      waiting: waiting.length,
    };
  }

  return {
    join(id: string | null, ip: string, now = Date.now()): { id: string; view: QueueView } {
      sweep(now);
      const existing = id ? entries.get(id) : undefined;
      if (existing) {
        existing.lastSeen = now;
        promote(now);
        return { id: existing.id, view: view(existing) };
      }
      const waiting = waitingList().length;
      if (activeCount() >= config.slots && waiting >= config.maxWaiting) {
        return {
          id: "",
          view: { enabled: true, state: "full", position: 0, active: activeCount(), slots: config.slots, waiting },
        };
      }
      const created: Entry = {
        id: crypto.randomUUID(),
        ip,
        joinedAt: now,
        lastSeen: now,
        active: false,
      };
      entries.set(created.id, created);
      promote(now);
      return { id: created.id, view: view(created) };
    },
    ping(id: string | null, now = Date.now()): QueueView | null {
      sweep(now);
      if (!id) return null;
      const entry = entries.get(id);
      if (!entry) return null;
      entry.lastSeen = now;
      promote(now);
      return view(entry);
    },
    leave(id: string | null, now = Date.now()) {
      if (id) entries.delete(id);
      sweep(now);
    },
  };
}

type Queue = ReturnType<typeof createQueue>;

const globalQueue = globalThis as typeof globalThis & { __cropQueue?: Queue; __cropQueueKey?: string };

export function sharedQueue(): Queue | null {
  const config = queueConfigFromEnv();
  if (!config) return null;
  const key = JSON.stringify(config);
  if (!globalQueue.__cropQueue || globalQueue.__cropQueueKey !== key) {
    globalQueue.__cropQueue = createQueue(config);
    globalQueue.__cropQueueKey = key;
  }
  return globalQueue.__cropQueue;
}
