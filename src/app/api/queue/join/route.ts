import { clientIp, rateLimited, reject, sameOrigin, sessionId, tooLarge, withSession } from "@/lib/queue-http";
import { sharedQueue } from "@/lib/queue";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reject(403, "Запрос отклонён.");
  if (tooLarge(request)) return reject(413, "Слишком большой запрос.");
  const ip = clientIp(request);
  if (rateLimited(`join:${ip}`, 20, 60_000)) return reject(429, "Слишком много попыток. Подождите минуту.");

  const queue = sharedQueue();
  if (!queue) {
    return Response.json({ enabled: false, state: "active", position: 0, active: 0, slots: 0, waiting: 0 });
  }
  const result = queue.join(sessionId(request), ip);
  if (result.view.state === "full") return withSession(request, result.view, null);
  return withSession(request, result.view, result.id);
}
