import { ProxyAgent, fetch as proxyFetch } from "undici";
import { markNotified, saveFeedback, wordCount, type FeedbackKind } from "@/lib/feedback-store";
import { clientIp, rateLimited, reject, sameOrigin } from "@/lib/queue-http";
import { readTelegramCredentials } from "@/lib/telegram-credentials";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return reject(403, "Запрос отклонён.");
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > 8000) return reject(413, "Слишком большой запрос.");
  if (rateLimited(`feedback:${clientIp(request)}`, 8, 60_000)) return reject(429, "Слишком много сообщений. Подождите минуту.");

  let body: { kind?: string; text?: string };
  try {
    body = (await request.json()) as { kind?: string; text?: string };
  } catch {
    return reject(400, "Не удалось прочитать сообщение.");
  }

  const kind = body.kind === "feature" ? "feature" : body.kind === "bug" ? "bug" : null;
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!kind) return reject(400, "Выберите: баг или фича.");
  if (!text) return reject(400, "Напишите текст.");
  if (wordCount(text) > 300) return reject(400, "Не больше 300 слов.");

  const id = saveFeedback({ kind: kind as FeedbackKind, text });
  const notified = await notifyTelegram(kind, text);
  if (notified) markNotified(id);
  return Response.json({ ok: true, notified });
}

async function notifyTelegram(kind: FeedbackKind, text: string): Promise<boolean> {
  const credentials = readTelegramCredentials();
  if (!credentials) return false;
  const { botToken: token, chatId } = credentials;
  const label = kind === "bug" ? "Баг" : "Фича";
  const proxy = process.env.TELEGRAM_PROXY?.trim();
  const dispatcher = proxy ? new ProxyAgent(proxy) : undefined;
  try {
    const response = await proxyFetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: `Crop 'n' Chop\n${label}\n\n${text}`,
      }),
      dispatcher,
      signal: AbortSignal.timeout(15000),
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    await dispatcher?.close();
  }
}
