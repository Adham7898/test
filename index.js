// index.js
// Telegram bot + Pollinations image generator
// Node.js 18+ talab qilinadi

require("dotenv").config();
const TelegramBot = require("node-telegram-bot-api");
const https = require("https");

// ================= CONFIG =================
const TOKEN = process.env.BOT_TOKEN;

if (!TOKEN) {
  console.error(" BOT_TOKEN topilmadi. .env faylni tekshiring.");
  process.exit(1);
}

// IPv4 majburlash (ETIMEDOUT IPv6 muammosi uchun)
const agent = new https.Agent({
  family: 4, // IPv4
  keepAlive: true,
});

// Telegram bot init (polling mode)
const bot = new TelegramBot(TOKEN, {
  polling: {
    interval: 300,
    autoStart: true,
    params: {
      timeout: 10,
    },
  },
  request: {
    agent: agent,
  },
});

// ================= GLOBALS =================
const cooldownMap = new Map();
const COOLDOWN_MS = 15000;

// ================= HELPERS =================

// sleep funksiyasi
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// promptdan URL yasash
function buildImageUrl(prompt) {
  const seed = Math.floor(Math.random() * 1_000_000);

  const encodedPrompt = encodeURIComponent(prompt);

  return `https://image.pollinations.ai/prompt/${encodedPrompt}?width=1024&height=1024&seed=${seed}&nologo=true&enhance=true`;
}

// rasmni fetch qilish (retry bilan)
async function generateImageBuffer(prompt, retries = 3) {
  const url = buildImageUrl(prompt);

  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, {
        method: "GET",
        agent: agent, // IPv4
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const arrayBuffer = await res.arrayBuffer();
      return Buffer.from(arrayBuffer);
    } catch (err) {
      console.error(` Rasm olish xatosi (attempt ${i + 1}):`, err.message);

      if (i === retries - 1) throw err;

      await sleep(1500 * (i + 1)); // progressive delay
    }
  }
}

// cooldown tekshirish
function checkCooldown(userId) {
  const now = Date.now();
  const last = cooldownMap.get(userId) || 0;

  if (now - last < COOLDOWN_MS) {
    return false;
  }

  cooldownMap.set(userId, now);
  return true;
}

// promptni handle qilish
async function handlePrompt(msg, prompt) {
  const chatId = msg.chat.id;
  const userId = msg.from.id;

  if (!prompt || prompt.trim().length < 2) {
    return bot.sendMessage(chatId, "❗ Iltimos, to‘g‘ri prompt kiriting.");
  }

  // cooldown
  if (!checkCooldown(userId)) {
    return bot.sendMessage(
      chatId,
      "⏳ Iltimos, biroz kuting (5 soniya cooldown)."
    );
  }

  try {
    await bot.sendChatAction(chatId, "upload_photo");

    const buffer = await generateImageBuffer(prompt, 3);

    await bot.sendPhoto(chatId, buffer, {
      caption: `🎨 Prompt: ${prompt}`,
    });
  } catch (err) {
    console.error(" handlePrompt error:", err);

    bot.sendMessage(
      chatId,
      " Rasm generatsiya qilishda xatolik yuz berdi. Keyinroq urinib ko‘ring."
    );
  }
}

// ================= COMMANDS =================

// /start
bot.onText(/^\/start$/, (msg) => {
  bot.sendMessage(
    msg.chat.id,
    `👋 Salom!

Men AI rasm generator botman.

📌 Foydalanish:
- /img mushuk kosmosda
- yoki oddiy matn yuboring

⚡ Har 5 soniyada 1 ta rasm`
  );
});

// /help
bot.onText(/^\/help$/, (msg) => {
  bot.sendMessage(
    msg.chat.id,
    `📖 Yordam:

/img <prompt> — rasm yaratadi

Misol:
👉 /img futuristic city at night

Yoki shunchaki matn yuboring.`
  );
});

// /img command
bot.onText(/^\/img (.+)/, async (msg, match) => {
  const prompt = match[1];
  await handlePrompt(msg, prompt);
});

// oddiy text -> prompt
bot.on("message", async (msg) => {
  const text = msg.text;

  if (!text) return;
  if (text.startsWith("/")) return; // command skip

  await handlePrompt(msg, text);
});

// ================= ERROR HANDLING =================

// polling error
bot.on("polling_error", (err) => {
  console.error(" Polling error:", err.code, err.message);
});

// global errors
process.on("unhandledRejection", (reason) => {
  console.error(" unhandledRejection:", reason);
});

process.on("uncaughtException", (err) => {
  console.error(" uncaughtException:", err);
});

console.log("✅ Bot ishga tushdi...");