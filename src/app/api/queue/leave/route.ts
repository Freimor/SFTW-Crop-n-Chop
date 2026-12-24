import { clearSession, clientIp, rateLimited, reject, sameOrigin, sessionId, tooLarge } from "@/lib/queue-http";
import { sharedQueue } from "@/lib/queue";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reject(403, "Запрос отклонён.");
  if (tooLarge(request)) return reject(413, "Слишком большой запрос.");
  const ip = clientIp(request);
  if (rateLimited(`leave:${ip}`, 30, 60_000)) return reject(429, "Слишком много попыток. Подождите минуту.");
  sharedQueue()?.leave(sessionId(request));
  return clearSession({ ok: true });
}
