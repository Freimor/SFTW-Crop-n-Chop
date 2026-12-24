import { readFileSync } from "node:fs";

export type TelegramCredentials = {
  botToken: string;
  chatId: string;
};

export function readTelegramCredentials(): TelegramCredentials | null {
  const file = process.env.TELEGRAM_CREDENTIALS || "data/telegram.json";
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<TelegramCredentials>;
    const botToken = typeof parsed.botToken === "string" ? parsed.botToken.trim() : "";
    const chatId = typeof parsed.chatId === "string" || typeof parsed.chatId === "number" ? String(parsed.chatId).trim() : "";
    if (!botToken || !chatId) return null;
    return { botToken, chatId };
  } catch {
    return null;
  }
}
