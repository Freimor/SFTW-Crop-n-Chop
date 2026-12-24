import { NextResponse } from "next/server";

const COOKIE = "cnc_session";
const hits = new Map<string, number[]>();

export function sameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (!site) return true;
  return site === "same-origin" || site === "none";
}

export function clientIp(request: Request): string {
  if (process.env.TRUST_PROXY !== "1") return "direct";
  const forwarded = request.headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  if (first) return first.slice(0, 80);
  const real = request.headers.get("x-real-ip")?.trim();
  return real ? real.slice(0, 80) : "direct";
}

export function sessionId(request: Request): string | null {
  const cookie = request.headers.get("cookie") ?? "";
  const match = cookie.match(/(?:^|;\s*)cnc_session=([^;]+)/);
  const value = match?.[1] ? decodeURIComponent(match[1]) : "";
  return /^[0-9a-f-]{36}$/i.test(value) ? value : null;
}

export function rateLimited(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) {
    for (const [item, times] of hits) {
      if (times.every((time) => now - time >= windowMs)) hits.delete(item);
    }
  }
  return false;
}

export function tooLarge(request: Request): boolean {
  const length = Number(request.headers.get("content-length") ?? "0");
  return Number.isFinite(length) && length > 1024;
}

function secureCookie(request: Request): boolean {
  if (process.env.TRUST_PROXY === "1" && request.headers.get("x-forwarded-proto") === "https") return true;
  return new URL(request.url).protocol === "https:";
}

export function withSession(request: Request, body: unknown, id: string | null) {
  const response = NextResponse.json(body);
  if (id) {
    response.cookies.set(COOKIE, id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: secureCookie(request),
      maxAge: 60 * 60 * 8,
    });
  }
  return response;
}

export function clearSession(body: unknown) {
  const response = NextResponse.json(body);
  response.cookies.set(COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return response;
}

export function reject(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}
