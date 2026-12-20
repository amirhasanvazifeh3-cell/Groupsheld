/**
 * ============================================================================
 *  Fast Group Manager Pro — ربات جامع مدیریت گروه تلگرام (تک‌فایل + راهنمای کامل داخلی)
 *  Platform: Cloudflare Workers (Ready for GitHub Upload)
 * ============================================================================
 *
 *  نصب سریع:
 *  1. همین پروژه را روی گیت‌هاب آپلود و به Cloudflare Workers متصل کنید.
 *  2. (پیشنهادی) در تنظیمات Worker بخش Bindings یک KV Namespace با نام دقیقا DB
 *     متصل کنید تا تنظیمات گروه‌ها و لیست کاربران دائمی ذخیره شود.
 *  3. پس از دیپلوی، آدرس زیر را یک‌بار در مرورگر باز کنید:
 *     https://YOUR-WORKER.workers.dev/setWebhook
 *  4. ربات را به گروه اضافه و ادمین کنید و داخل گروه کلمه «پنل» یا «راهنما» را بفرستید.
 * ============================================================================
 */

// ===================== تنظیمات اصلی (مستقیم داخل کد) =====================
const CONFIG = {
  // توکن ربات تلگرام
  BOT_TOKEN: "9233477341:AAEaOLUCxSVjIJR6sQg1bUZpVfa8e9AOlAM",

  // آیدی عددی مالک / ادمین‌های کل ربات
  OWNER_IDS: [8869896212],

  // نام ربات
  BOT_NAME: "Fast Group Manager",

  // آیدی پشتیبانی
  SUPPORT_USERNAME: "@Fastsupportv",

  // لینک کانال رسمی
  CHANNEL_URL: "https://t.me/danshi_vpn_1",

  // لیست پیش‌فرض کلمات نامناسب (قابل افزودن/حذف در هر گروه)
  DEFAULT_BAD_WORDS: [
    "کیر", "کسکش", "کصکش", "جنده", "حرومزاده", "مادرجنده",
    "کونی", "بیناموس", "بی ناموس", "دیوث", "گاییدم", "بگا"
  ],
};

// ===================== لایه دیتابیس (Cloudflare KV + حافظه موقت) =====================
const MEMORY_DB = new Map();

class Database {
  constructor(kv) {
    this.kv = kv || null;
  }

  isPersistent() {
    return Boolean(this.kv);
  }

  async get(key, fallback = null) {
    try {
      if (this.kv) {
        const val = await this.kv.get(key, { type: "json" });
        return val !== null && val !== undefined ? val : fallback;
      }
      return MEMORY_DB.has(key) ? MEMORY_DB.get(key) : fallback;
    } catch {
      return fallback;
    }
  }

  async set(key, value) {
    if (this.kv) {
      await this.kv.put(key, JSON.stringify(value));
    } else {
      MEMORY_DB.set(key, value);
    }
  }

  async del(key) {
    if (this.kv) {
      await this.kv.delete(key);
    } else {
      MEMORY_DB.delete(key);
    }
  }
}

// حافظه کوتاه‌مدت برای ضداسپم (ضدفلود)
const FLOOD_MAP = new Map();

// ===================== توابع کمکی تلگرام API =====================
async function tg(method, payload = {}) {
  const url = `https://api.telegram.org/bot${CONFIG.BOT_TOKEN}/${method}`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return await res.json();
  } catch (e) {
    return { ok: false, description: e.message };
  }
}

async function sendMessage(chatId, text, extra = {}) {
  return tg("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...extra,
  });
}

async function editMessageText(chatId, messageId, text, extra = {}) {
  return tg("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...extra,
  });
}

async function deleteMessage(chatId, messageId) {
  return tg("deleteMessage", { chat_id: chatId, message_id: messageId });
}

async function answerCallback(callbackQueryId, text = "", showAlert = false) {
  return tg("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    text,
    show_alert: showAlert,
  });
}

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString("en-US");
}

function userMention(user) {
  const name = [user?.first_name, user?.last_name].filter(Boolean).join(" ") || "کاربر";
  return `<a href="tg://user?id=${user?.id}">${esc(name)}</a>`;
}

// ===================== بخش کامل راهنماها و توضیحات داخل ربات =====================
const GUIDES = {
  home:
    `📚 <b>مرکز راهنما و آموزش کامل ${esc(CONFIG.BOT_NAME)}</b>\n\n` +
    `تمام توضیحات، دستورات فارسی/انگلیسی و نحوه کار با هر بخش ربات در دکمه‌های زیر دسته‌بندی شده است.\n` +
    `روی هر بخش کلیک کنید تا راهنمای دقیق آن نمایش داده شود 👇`,

  setup:
    `🚀 <b>راهنمای نصب و فعال‌سازی ربات در گروه</b>\n\n` +
    `1️⃣ از دکمه «➕ افزودن ربات به گروه» ربات را وارد گروه خود کنید.\n` +
    `2️⃣ وارد تنظیمات گروه شوید و ربات را <b>ادمین (Admin)</b> کنید.\n` +
    `3️⃣ دسترسی‌های زیر را برای ربات فعال کنید:\n` +
    `   • ✅ حذف پیام‌ها (Delete Messages)\n` +
    `   • ✅ مسدود و محدود کردن اعضا (Ban Users)\n` +
    `   • ✅ سنجاق کردن پیام‌ها (Pin Messages)\n` +
    `4️⃣ حالا داخل گروه کلمه <code>پنل</code> را ارسال کنید تا پنل شیشه‌ای باز شود.\n\n` +
    `💡 <b>نکته مهم:</b> قفل‌های ربات روی ادمین‌های گروه اعمال نمی‌شود تا ادمین‌ها آزادانه پیام بفرستند.`,

  locks:
    `🔒 <b>راهنمای کامل قفل‌ها و سیستم‌های امنیتی</b>\n\n` +
    `با ارسال کلمه <code>پنل</code> در گروه، می‌توانید هر قفل را با یک کلیک روشن (🔒) یا خاموش (🔓) کنید:\n\n` +
    `• <b>قفل کامل گروه:</b> تمام پیام‌های کاربران عادی حذف می‌شود (دستور سریع: <code>قفل گروه</code> / <code>باز کردن گروه</code>).\n` +
    `• <b>قفل لینک:</b> حذف خودکار انواع لینک (سایت، تلگرام، اینستاگرام و...).\n` +
    `• <b>قفل آیدی (@):</b> حذف پیام‌های حاوی یوزرنیم.\n` +
    `• <b>قفل فروارد:</b> جلوگیری از فروارد پیام از کانال‌ها و گروه‌های دیگر.\n` +
    `• <b>قفل عکس / ویدیو و گیف / استیکر / ویس و موزیک / فایل:</b> کنترل دقیق هر نوع رسانه به صورت جداگانه.\n` +
    `• <b>قفل ورود ربات:</b> اگر کاربر عادی رباتی به گروه اضافه کند، آن ربات فوراً اخراج می‌شود.\n` +
    `• <b>حذف پیام ورود/خروج:</b> پاکسازی خودکار پیام‌های «عضو شد» و «خارج شد».\n` +
    `• <b>ضدفحش و فیلتر:</b> حذف خودکار پیام‌های حاوی کلمات رکیک یا کلمات ممنوعه گروه.\n` +
    `• <b>ضداسپم (ضدفلود):</b> اگر کاربری بیش از ۵ پیام در ۵ ثانیه بفرستد، پیام‌هایش حذف و ۵ دقیقه سکوت می‌شود.`,

  members:
    `🛡 <b>راهنمای مدیریت اعضا (بن، سکوت، اخطار)</b>\n\n` +
    `برای اجرای دستورات زیر، روی پیام کاربر مورد نظر <b>ریپلای (Reply)</b> کرده و دستور را بفرستید:\n\n` +
    `• <code>بن</code> یا <code>/ban</code>\n  ↳ اخراج و مسدود کردن دائمی کاربر از گروه.\n\n` +
    `• <code>آنبن</code> یا <code>/unban</code>\n  ↳ رفع مسدودیت کاربر تا دوباره بتواند عضو شود.\n\n` +
    `• <code>سکوت</code> یا <code>/mute</code>\n  ↳ سکوت دائمی کاربر (امکان ارسال پیام ندارد).\n\n` +
    `• <code>سکوت 30</code> یا <code>/mute 30</code>\n  ↳ سکوت موقت به مدت ۳۰ دقیقه (هر عددی می‌توانید بگذارید).\n\n` +
    `• <code>آزاد</code> یا <code>/unmute</code>\n  ↳ رفع سکوت کاربر.\n\n` +
    `• <code>اخطار</code> یا <code>/warn</code>\n  ↳ ثبت یک اخطار برای کاربر. با رسیدن به سقف اخطار، مجازات خودکار (سکوت یا بن) اجرا می‌شود.\n\n` +
    `• <code>حذف اخطار</code> یا <code>/unwarn</code>\n  ↳ صفر کردن تمام اخطارهای کاربر.\n\n` +
    `• <code>آیدی</code> (با یا بدون ریپلای)\n  ↳ نمایش نام، آیدی عددی، یوزرنیم، تعداد اخطارها و آیدی گروه.\n\n` +
    `• <code>تگ ادمین</code> یا <code>@admin</code>\n  ↳ منشن و فراخوانی همه ادمین‌های گروه.`,

  clean_filter:
    `🧹 <b>راهنمای پاکسازی، سنجاق و فیلتر کلمات</b>\n\n` +
    `🗑 <b>پاکسازی سریع پیام‌ها:</b>\n` +
    `• <code>پاکسازی 20</code> یا <code>/clean 20</code>\n` +
    `  ↳ حذف ۲۰ پیام آخر گروه به صورت یکجا (حداکثر تا ۱۰۰ پیام در هر دستور).\n\n` +
    `📌 <b>سنجاق کردن پیام (Pin):</b>\n` +
    `• روی پیام دلخواه ریپلای کنید و بنویسید <code>پین</code> یا <code>/pin</code>.\n` +
    `• برای برداشتن سنجاق بنویسید <code>آنپین</code> یا <code>/unpin</code>.\n\n` +
    `🚫 <b>مدیریت لیست کلمات ممنوعه (فیلتر):</b>\n` +
    `• <code>فیلتر تبلیغ</code> ← افزودن کلمه «تبلیغ» به لیست ممنوعه این گروه.\n` +
    `• <code>حذف فیلتر تبلیغ</code> ← حذف کلمه «تبلیغ» از لیست ممنوعه.\n` +
    `• <code>لیست فیلتر</code> ← مشاهده کل کلمات فیلترشده گروه.\n\n` +
    `💡 برای کار کردن فیلتر کلمات، باید قفل «ضدفحش/فیلتر» در <code>پنل</code> روشن (🔒) باشد.`,

  welcome_channel:
    `📢 <b>راهنمای خوش‌آمدگویی، قوانین و قفل کانال</b>\n\n` +
    `👋 <b>تنظیم متن خوش‌آمدگویی:</b>\n` +
    `• دستور: <code>تنظیم خوش آمد متن دلخواه شما</code>\n` +
    `• می‌توانید از متغیرهای زیر داخل متن استفاده کنید:\n` +
    `  - <code>{name}</code> ← نام و منشن عضو جدید\n` +
    `  - <code>{group}</code> ← نام گروه\n` +
    `• مثال:\n<code>تنظیم خوش آمد سلام {name} عزیز! به گروه {group} خوش اومدی 🌹</code>\n` +
    `• روشن/خاموش کردن خوش‌آمدگویی از داخل <code>پنل</code> انجام می‌شود.\n\n` +
    `📜 <b>تنظیم و نمایش قوانین گروه:</b>\n` +
    `• ثبت قوانین: <code>تنظیم قوانین متن قوانین شما...</code>\n` +
    `• نمایش قوانین (برای همه اعضا): <code>قوانین</code> یا <code>/rules</code>\n\n` +
    `🔒 <b>عضویت اجباری کانال داخل گروه:</b>\n` +
    `• فعال‌سازی: <code>تنظیم کانال @ChannelUsername</code>\n` +
    `• غیرفعال‌سازی: <code>حذف کانال</code>\n` +
    `⚠️ <b>مهم:</b> برای اینکه ربات بتواند عضویت کاربران را بررسی کند، حتماً ربات را در آن کانال نیز <b>ادمین</b> کنید.`,

  panel_guide:
    `⚙️ <b>راهنمای پنل شیشه‌ای داخل گروه</b>\n\n` +
    `با ارسال <code>پنل</code> یا <code>تنظیمات</code> در گروه، منوی شیشه‌ای مدیریت باز می‌شود:\n\n` +
    `• دکمه‌های <b>🔒 / 🔓</b>: با هر بار کلیک، آن قفل فوراً فعال یا غیرفعال می‌شود.\n` +
    `• دکمه <b>⚠️ سقف اخطار</b>: تعداد اخطار مجاز را بین ۲ تا ۵ تغییر می‌دهد.\n` +
    `• دکمه <b>⚖️ مجازات اخطار</b>: مشخص می‌کند پس از پر شدن اخطارها، کاربر <b>سکوت</b> شود یا <b>بن</b>.\n` +
    `• دکمه <b>📊 آمار گروه</b> (دستور <code>آمار گروه</code>): نمایش تعداد اعضا، تعداد قفل‌های فعال، کلمات فیلترشده و وضعیت قفل کانال.\n` +
    `• فقط ادمین‌های گروه و مالک ربات اجازه کلیک روی دکمه‌های پنل را دارند.`,

  owner_guide:
    `👑 <b>راهنمای پنل مدیریت کل (مخصوص مالک ربات)</b>\n\n` +
    `در پیوی ربات دکمه «🛠 پنل مدیریت کل (مالک)» فقط برای شما و ادمین‌های کل نمایش داده می‌شود:\n\n` +
    `📢 <b>سیستم پیام همگانی (۴ حالته):</b>\n` +
    `• <b>همگانی کاربران (کپی):</b> ارسال پیام بدون نام فرستنده به همه کسانی که ربات را استارت کرده‌اند.\n` +
    `• <b>فروارد به کاربران:</b> فروارد مستقیم پیام به تمام کاربران پیوی.\n` +
    `• <b>همگانی گروه‌ها (کپی):</b> ارسال پیام بدون نام فرستنده به تمام گروه‌هایی که ربات در آن‌ها عضو است.\n` +
    `• <b>فروارد به گروه‌ها:</b> فروارد مستقیم به همه گروه‌ها.\n` +
    `  (متن، عکس، ویدیو، فایل، ویس و کپشن کامل پشتیبانی می‌شود + گزارش دقیق موفق/ناموفق).\n\n` +
    `📋 <b>سایر ابزارهای مالک:</b>\n` +
    `• <b>آمار دقیق ربات:</b> تعداد کل گروه‌های فعال، کاربران پیوی و وضعیت دیتابیس KV.\n` +
    `• <b>لیست گروه‌ها:</b> مشاهده نام و آیدی گروه‌ها + دکمه خروج ربات از گروه دلخواه.\n` +
    `• <b>پیام به کاربر/گروه خاص:</b> ارسال پیام مستقیم با وارد کردن آیدی عددی.\n` +
    `• <b>مدیریت ادمین‌های کل:</b> افزودن یا حذف ادمین‌های همکار از داخل ربات.\n\n` +
    `🗄 <b>نکته دیتابیس (Cloudflare KV):</b>\n` +
    `برای اینکه لیست گروه‌ها، کاربران و تنظیمات پس از ریست سرور پاک نشود، در Cloudflare Worker بخش Bindings یک KV Namespace با نام دقیق <code>DB</code> متصل کنید.`,
};

function helpMenuInline(isOwner = false, backGroupId = null) {
  const rows = [
    [
      { text: "🚀 نصب و فعال‌سازی", callback_data: `h:setup:${backGroupId || 0}` },
      { text: "🔒 قفل‌ها و امنیت", callback_data: `h:locks:${backGroupId || 0}` },
    ],
    [
      { text: "🛡 مدیریت اعضا (بن/سکوت)", callback_data: `h:members:${backGroupId || 0}` },
      { text: "🧹 پاکسازی، پین و فیلتر", callback_data: `h:clean_filter:${backGroupId || 0}` },
    ],
    [
      { text: "📢 خوش‌آمد، قوانین و کانال", callback_data: `h:welcome_channel:${backGroupId || 0}` },
      { text: "⚙️ راهنمای پنل شیشه‌ای", callback_data: `h:panel_guide:${backGroupId || 0}` },
    ],
  ];
  if (isOwner) {
    rows.push([{ text: "👑 راهنمای پنل مالک و پیام همگانی", callback_data: `h:owner_guide:${backGroupId || 0}` }]);
  }
  if (backGroupId) {
    rows.push([
      { text: "🔙 بازگشت به پنل گروه", callback_data: `g:back:${backGroupId}` },
      { text: "❌ بستن", callback_data: `g:close:${backGroupId}` },
    ]);
  }
  return { inline_keyboard: rows };
}

function helpDetailInline(isOwner = false, backGroupId = null) {
  const rows = [
    [{ text: "📚 بازگشت به فهرست راهنما", callback_data: `h:home:${backGroupId || 0}` }],
  ];
  if (backGroupId) {
    rows.push([
      { text: "⚙️ بازگشت به پنل گروه", callback_data: `g:back:${backGroupId}` },
      { text: "❌ بستن", callback_data: `g:close:${backGroupId}` },
    ]);
  }
  return { inline_keyboard: rows };
}

// ===================== تنظیمات سراسری و دسترسی‌ها =====================
async function getGlobalConfig(db) {
  return (await db.get("global_cfg")) || { extraOwners: [] };
}

async function isBotOwner(db, userId) {
  if (CONFIG.OWNER_IDS.includes(Number(userId))) return true;
  const cfg = await getGlobalConfig(db);
  return (cfg.extraOwners || []).includes(Number(userId));
}

async function isGroupAdmin(db, chatId, userId) {
  if (await isBotOwner(db, userId)) return true;
  const res = await tg("getChatMember", { chat_id: chatId, user_id: userId });
  const st = res?.result?.status;
  return res.ok && (st === "creator" || st === "administrator");
}

// ===================== ساختار تنظیمات هر گروه =====================
function defaultGroupSettings(chatId, title = "گروه") {
  return {
    id: chatId,
    title,
    locks: {
      all: false,        // قفل کامل گروه
      link: true,        // قفل لینک
      username: false,   // قفل آیدی (@)
      forward: false,    // قفل فروارد
      photo: false,      // قفل عکس
      video: false,      // قفل ویدیو و گیف
      sticker: false,    // قفل استیکر
      audio: false,      // قفل ویس و موزیک
      document: false,   // قفل فایل
      bot: true,         // قفل ورود ربات
      service: true,     // حذف پیام‌های ورود و خروج
      filter: true,      // قفل فحش و کلمات فیلتر
      antiflood: true,   // ضداسپم (ارسال رگباری)
    },
    welcomeEnabled: true,
    welcomeText: "👋 خوش آمدی {name} عزیز به گروه <b>{group}</b>!\nلطفاً قوانین گروه را رعایت کنید.",
    rules: "📜 قوانین گروه هنوز توسط ادمین تنظیم نشده است.",
    maxWarns: 3,
    warnAction: "mute", // mute یا ban
    floodLimit: 5,      // حداکثر پیام در ۵ ثانیه
    badWords: [...CONFIG.DEFAULT_BAD_WORDS],
    forceChannel: "",   // آیدی کانال برای عضویت اجباری داخل گروه (مثلاً @mychannel)
    warns: {},          // { userId: count }
    addedAt: new Date().toISOString(),
  };
}

async function getGroup(db, chatId, title = "") {
  const key = `group:${chatId}`;
  let grp = await db.get(key);
  if (!grp) {
    grp = defaultGroupSettings(chatId, title || "گروه");
    await db.set(key, grp);
    const groupsList = (await db.get("groups_list")) || [];
    if (!groupsList.includes(chatId)) {
      groupsList.push(chatId);
      await db.set("groups_list", groupsList);
    }
  } else {
    grp = {
      ...defaultGroupSettings(chatId, title || grp.title),
      ...grp,
      locks: { ...defaultGroupSettings(chatId).locks, ...(grp.locks || {}) },
    };
    if (title && grp.title !== title) {
      grp.title = title;
      await db.set(key, grp);
    }
  }
  return grp;
}

async function saveGroup(db, grp) {
  await db.set(`group:${grp.id}`, grp);
}

async function registerPrivateUser(db, tgUser) {
  const uid = Number(tgUser.id);
  const existing = await db.get(`puser:${uid}`);
  const name = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(" ") || "کاربر";
  if (!existing) {
    await db.set(`puser:${uid}`, {
      id: uid,
      name,
      username: tgUser.username || "",
      joinedAt: new Date().toISOString(),
    });
    const list = (await db.get("users_list")) || [];
    if (!list.includes(uid)) {
      list.push(uid);
      await db.set("users_list", list);
    }
  }
}

// ===================== کیبوردهای پیوی و پنل شیشه‌ای گروه =====================
function privateMainKeyboard(isOwner) {
  const kb = [
    ["📚 راهنما و آموزش کامل", "➕ افزودن ربات به گروه"],
    ["☎️ پشتیبانی", "📢 کانال رسمی"],
  ];
  if (isOwner) {
    kb.push(["🛠 پنل مدیریت کل (مالک)"]);
  }
  return { keyboard: kb, resize_keyboard: true };
}

function cancelKeyboard() {
  return { keyboard: [["❌ لغو عملیات"]], resize_keyboard: true };
}

function ownerPanelInline() {
  return {
    inline_keyboard: [
      [
        { text: "📢 همگانی کاربران (کپی)", callback_data: "own:bc_u_copy" },
        { text: "↪️ فروارد به کاربران", callback_data: "own:bc_u_fwd" },
      ],
      [
        { text: "📣 همگانی گروه‌ها (کپی)", callback_data: "own:bc_g_copy" },
        { text: "↪️ فروارد به گروه‌ها", callback_data: "own:bc_g_fwd" },
      ],
      [
        { text: "📊 آمار دقیق ربات", callback_data: "own:stats" },
        { text: "📋 لیست گروه‌ها", callback_data: "own:groups" },
      ],
      [
        { text: "✉️ پیام به کاربر/گروه خاص", callback_data: "own:dm" },
        { text: "👮‍♂️ مدیریت ادمین‌های کل", callback_data: "own:admins" },
      ],
      [
        { text: "👑 راهنمای پنل مالک", callback_data: "h:owner_guide:0" },
      ],
    ],
  };
}

function groupPanelInline(grp) {
  const s = (v) => (v ? "🔒" : "🔓");
  const l = grp.locks;
  return {
    inline_keyboard: [
      [
        { text: `${s(l.all)} قفل کامل گروه`, callback_data: `g:t:${grp.id}:all` },
        { text: `${s(l.link)} قفل لینک`, callback_data: `g:t:${grp.id}:link` },
      ],
      [
        { text: `${s(l.username)} قفل آیدی (@)`, callback_data: `g:t:${grp.id}:username` },
        { text: `${s(l.forward)} قفل فروارد`, callback_data: `g:t:${grp.id}:forward` },
      ],
      [
        { text: `${s(l.photo)} قفل عکس`, callback_data: `g:t:${grp.id}:photo` },
        { text: `${s(l.video)} قفل ویدیو/گیف`, callback_data: `g:t:${grp.id}:video` },
      ],
      [
        { text: `${s(l.sticker)} قفل استیکر`, callback_data: `g:t:${grp.id}:sticker` },
        { text: `${s(l.audio)} قفل ویس/موزیک`, callback_data: `g:t:${grp.id}:audio` },
      ],
      [
        { text: `${s(l.document)} قفل فایل`, callback_data: `g:t:${grp.id}:document` },
        { text: `${s(l.bot)} قفل ورود ربات`, callback_data: `g:t:${grp.id}:bot` },
      ],
      [
        { text: `${s(l.filter)} ضدفحش/فیلتر`, callback_data: `g:t:${grp.id}:filter` },
        { text: `${s(l.antiflood)} ضداسپم (فلود)`, callback_data: `g:t:${grp.id}:antiflood` },
      ],
      [
        { text: `${s(l.service)} حذف پیام ورود/خروج`, callback_data: `g:t:${grp.id}:service` },
        { text: `${grp.welcomeEnabled ? "✅" : "❌"} خوش‌آمدگویی`, callback_data: `g:w:${grp.id}` },
      ],
      [
        { text: `⚠️ سقف اخطار: ${grp.maxWarns}`, callback_data: `g:mw:${grp.id}` },
        { text: `⚖️ مجازات اخطار: ${grp.warnAction === "ban" ? "بن" : "سکوت"}`, callback_data: `g:wa:${grp.id}` },
      ],
      [
        { text: "📚 راهنما و آموزش کامل", callback_data: `h:home:${grp.id}` },
        { text: "❌ بستن پنل", callback_data: `g:close:${grp.id}` },
      ],
    ],
  };
}

function groupPanelText(grp) {
  return (
    `⚙️ <b>پنل مدیریت گروه «${esc(grp.title)}»</b>\n\n` +
    `🔒 = قفل فعال (حذف خودکار) | 🔓 = آزاد\n` +
    `• قفل عضویت کانال: <code>${esc(grp.forceChannel || "غیرفعال")}</code>\n` +
    `• کلمات فیلترشده: <b>${(grp.badWords || []).length}</b> کلمه\n\n` +
    `برای تغییر هر بخش روی دکمه آن کلیک کنید:`
  );
}

// ===================== ارسال همگانی (کاربران یا گروه‌ها) =====================
async function runBroadcast(db, adminChatId, fromMessage, targetType = "users", mode = "copy") {
  const key = targetType === "groups" ? "groups_list" : "users_list";
  const targets = (await db.get(key)) || [];
  const label = targetType === "groups" ? "گروه" : "کاربر";

  if (!targets.length) {
    return sendMessage(adminChatId, `⚠️ هیچ ${label}ی در دیتابیس ثبت نشده است.`);
  }

  const statusMsg = await sendMessage(
    adminChatId,
    `⏳ در حال ارسال همگانی برای <b>${fmtNum(targets.length)}</b> ${label}...`
  );

  let okCount = 0;
  let failCount = 0;
  const batchSize = 20;

  for (let i = 0; i < targets.length; i += batchSize) {
    const batch = targets.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map(async (tid) => {
        const method = mode === "forward" ? "forwardMessage" : "copyMessage";
        const res = await tg(method, {
          chat_id: tid,
          from_chat_id: adminChatId,
          message_id: fromMessage.message_id,
        });
        return res.ok;
      })
    );
    for (const ok of results) {
      if (ok) okCount++;
      else failCount++;
    }
  }

  const report =
    `✅ <b>ارسال همگانی به ${label}ها به پایان رسید!</b>\n\n` +
    `📌 کل مقصدها: <b>${fmtNum(targets.length)}</b>\n` +
    `🟢 موفق: <b>${fmtNum(okCount)}</b>\n` +
    `🔴 ناموفق: <b>${fmtNum(failCount)}</b>`;

  if (statusMsg?.result?.message_id) {
    await editMessageText(adminChatId, statusMsg.result.message_id, report);
  } else {
    await sendMessage(adminChatId, report);
  }
}

// ===================== محدودسازی (سکوت / آزاد / بن) =====================
async function muteUser(chatId, userId, minutes = 0) {
  const untilDate = minutes > 0 ? Math.floor(Date.now() / 1000) + minutes * 60 : 0;
  return tg("restrictChatMember", {
    chat_id: chatId,
    user_id: userId,
    permissions: {
      can_send_messages: false,
      can_send_audios: false,
      can_send_documents: false,
      can_send_photos: false,
      can_send_videos: false,
      can_send_video_notes: false,
      can_send_voice_notes: false,
      can_send_polls: false,
      can_send_other_messages: false,
      can_add_web_page_previews: false,
    },
    until_date: untilDate,
  });
}

async function unmuteUser(chatId, userId) {
  return tg("restrictChatMember", {
    chat_id: chatId,
    user_id: userId,
    permissions: {
      can_send_messages: true,
      can_send_audios: true,
      can_send_documents: true,
      can_send_photos: true,
      can_send_videos: true,
      can_send_video_notes: true,
      can_send_voice_notes: true,
      can_send_polls: true,
      can_send_other_messages: true,
      can_add_web_page_previews: true,
    },
  });
}

// ===================== بررسی قفل‌های خودکار روی پیام کاربران عادی =====================
async function enforceGroupLocks(db, message, grp) {
  const chatId = message.chat.id;
  const user = message.from;
  const text = (message.text || message.caption || "").trim();
  const l = grp.locks;

  // 1. قفل کامل گروه
  if (l.all) {
    await deleteMessage(chatId, message.message_id);
    return true;
  }

  // 2. ضداسپم (ارسال رگباری)
  if (l.antiflood) {
    const fKey = `${chatId}:${user.id}`;
    const now = Date.now();
    const rec = FLOOD_MAP.get(fKey) || { count: 0, ts: now };
    if (now - rec.ts > 5000) {
      rec.count = 1;
      rec.ts = now;
    } else {
      rec.count += 1;
    }
    FLOOD_MAP.set(fKey, rec);

    if (rec.count > (grp.floodLimit || 5)) {
      await deleteMessage(chatId, message.message_id);
      if (rec.count === (grp.floodLimit || 5) + 1) {
        await muteUser(chatId, user.id, 5);
        await sendMessage(
          chatId,
          `🚫 ${userMention(user)} به دلیل ارسال پیام رگباری (اسپم) به مدت <b>۵ دقیقه</b> سکوت شد.`
        );
      }
      return true;
    }
  }

  // 3. قفل عضویت اجباری در کانال برای چت در گروه
  if (grp.forceChannel) {
    const check = await tg("getChatMember", {
      chat_id: grp.forceChannel,
      user_id: user.id,
    });
    const st = check?.result?.status;
    if (check.ok && !["creator", "administrator", "member", "restricted"].includes(st)) {
      await deleteMessage(chatId, message.message_id);
      const chUrl = grp.forceChannel.startsWith("@")
        ? `https://t.me/${grp.forceChannel.slice(1)}`
        : CONFIG.CHANNEL_URL;
      await sendMessage(
        chatId,
        `🔒 ${userMention(user)} عزیز، برای ارسال پیام در گروه ابتدا باید در کانال ${esc(grp.forceChannel)} عضو شوید.`,
        {
          reply_markup: {
            inline_keyboard: [[{ text: `📢 عضویت در ${grp.forceChannel}`, url: chUrl }]],
          },
        }
      );
      return true;
    }
  }

  // 4. قفل فروارد
  if (l.forward && (message.forward_origin || message.forward_from || message.forward_from_chat)) {
    await deleteMessage(chatId, message.message_id);
    return true;
  }

  // 5. قفل رسانه‌ها
  if (l.photo && message.photo) {
    await deleteMessage(chatId, message.message_id);
    return true;
  }
  if (l.video && (message.video || message.animation || message.video_note)) {
    await deleteMessage(chatId, message.message_id);
    return true;
  }
  if (l.sticker && message.sticker) {
    await deleteMessage(chatId, message.message_id);
    return true;
  }
  if (l.audio && (message.voice || message.audio)) {
    await deleteMessage(chatId, message.message_id);
    return true;
  }
  if (l.document && message.document) {
    await deleteMessage(chatId, message.message_id);
    return true;
  }

  // 6. قفل لینک
  if (l.link && text) {
    const hasLinkEntity = (message.entities || message.caption_entities || []).some(
      (e) => e.type === "url" || e.type === "text_link"
    );
    const linkRegex = /(https?:\/\/|t\.me\/|telegram\.me\/|www\.|[a-z0-9-]+\.(ir|com|net|org|me|xyz|io))/i;
    if (hasLinkEntity || linkRegex.test(text)) {
      await deleteMessage(chatId, message.message_id);
      return true;
    }
  }

  // 7. قفل یوزرنیم (@)
  if (l.username && text) {
    const hasMention = (message.entities || message.caption_entities || []).some(
      (e) => e.type === "mention"
    );
    if (hasMention || /@[a-zA-Z0-9_]{4,}/.test(text)) {
      await deleteMessage(chatId, message.message_id);
      return true;
    }
  }

  // 8. قفل فحش و کلمات فیلترشده
  if (l.filter && text) {
    const lower = text.toLowerCase();
    const badWords = grp.badWords || [];
    if (badWords.some((w) => w && lower.includes(w.toLowerCase()))) {
      await deleteMessage(chatId, message.message_id);
      return true;
    }
  }

  return false;
}

// ===================== پردازش پیام‌های داخل گروه و سوپرگروه =====================
async function handleGroupMessage(db, message) {
  const chatId = message.chat.id;
  const grp = await getGroup(db, chatId, message.chat.title || "گروه");
  const sender = message.from;

  // --- پیام‌های ورود و خروج اعضا ---
  if (message.new_chat_members && message.new_chat_members.length) {
    if (grp.locks.service) {
      await deleteMessage(chatId, message.message_id);
    }

    const senderIsAdmin = sender ? await isGroupAdmin(db, chatId, sender.id) : false;

    for (const member of message.new_chat_members) {
      // جلوگیری از اضافه کردن ربات توسط اعضای عادی
      if (member.is_bot && grp.locks.bot && !senderIsAdmin) {
        await tg("banChatMember", { chat_id: chatId, user_id: member.id });
        await sendMessage(
          chatId,
          `🤖 ربات <b>${esc(member.first_name)}</b> به دلیل فعال بودن «قفل ورود ربات» اخراج شد.`
        );
        continue;
      }

      // پیام خوش‌آمدگویی
      if (!member.is_bot && grp.welcomeEnabled) {
        const wText = (grp.welcomeText || "خوش آمدی {name}!")
          .replace(/\{name\}/g, userMention(member))
          .replace(/\{group\}/g, esc(grp.title));
        await sendMessage(chatId, wText);
      }
    }
    return;
  }

  if (message.left_chat_member) {
    if (grp.locks.service) {
      await deleteMessage(chatId, message.message_id);
    }
    return;
  }

  if (!sender) return;

  const text = (message.text || "").trim();
  const isAdmin = await isGroupAdmin(db, chatId, sender.id);
  const isOwner = await isBotOwner(db, sender.id);

  // اعمال قفل‌ها برای کاربران عادی
  if (!isAdmin) {
    const blocked = await enforceGroupLocks(db, message, grp);
    if (blocked) return;
  }

  // --- دستورات عمومی (برای همه اعضای گروه) ---
  if (text === "قوانین" || text === "/rules") {
    return sendMessage(chatId, `📜 <b>قوانین گروه «${esc(grp.title)}»:</b>\n\n${esc(grp.rules)}`, {
      reply_to_message_id: message.message_id,
    });
  }

  if (text === "آیدی" || text === "اطلاعات" || text === "/id") {
    const target = message.reply_to_message?.from || sender;
    const warns = grp.warns?.[target.id] || 0;
    return sendMessage(
      chatId,
      `🆔 <b>اطلاعات کاربری:</b>\n\n` +
        `👤 نام: ${userMention(target)}\n` +
        `🔢 آیدی عددی: <code>${target.id}</code>\n` +
        `🔗 یوزرنیم: @${esc(target.username || "ندارد")}\n` +
        `⚠️ اخطارها: <b>${warns} / ${grp.maxWarns}</b>\n` +
        `👥 آیدی گروه: <code>${chatId}</code>`,
      { reply_to_message_id: message.message_id }
    );
  }

  if (text === "تگ ادمین" || text === "@admin") {
    const res = await tg("getChatAdministrators", { chat_id: chatId });
    if (res.ok && res.result?.length) {
      const mentions = res.result
        .filter((a) => !a.user.is_bot)
        .map((a) => userMention(a.user))
        .join(" ، ");
      return sendMessage(
        chatId,
        `📢 <b>فراخوانی ادمین‌ها توسط ${userMention(sender)}:</b>\n\n${mentions}`,
        { reply_to_message_id: message.message_id }
      );
    }
    return;
  }

  // --- دستورات مخصوص ادمین‌های گروه و مالک ربات ---
  if (!isAdmin) return;

  // باز کردن پنل شیشه‌ای گروه
  if (text === "پنل" || text === "تنظیمات" || text === "/panel" || text === "/settings") {
    return sendMessage(chatId, groupPanelText(grp), {
      reply_to_message_id: message.message_id,
      reply_markup: groupPanelInline(grp),
    });
  }

  // راهنمای تعاملی کامل داخل گروه
  if (text === "راهنما" || text === "آموزش" || text === "/help") {
    return sendMessage(chatId, GUIDES.home, {
      reply_to_message_id: message.message_id,
      reply_markup: helpMenuInline(isOwner, chatId),
    });
  }

  // آمار گروه
  if (text === "آمار گروه" || text === "/gstats") {
    const countRes = await tg("getChatMemberCount", { chat_id: chatId });
    const membersCount = countRes.ok ? countRes.result : "نامشخص";
    const activeLocks = Object.values(grp.locks).filter(Boolean).length;
    return sendMessage(
      chatId,
      `📊 <b>آمار گروه «${esc(grp.title)}»:</b>\n\n` +
        `👥 تعداد اعضا: <b>${fmtNum(membersCount)}</b>\n` +
        `🔒 قفل‌های فعال: <b>${activeLocks}</b> مورد\n` +
        `🚫 کلمات فیلترشده: <b>${(grp.badWords || []).length}</b> کلمه\n` +
        `📢 کانال عضویت اجباری: <code>${esc(grp.forceChannel || "تنظیم نشده")}</code>`,
      { reply_to_message_id: message.message_id }
    );
  }

  // قفل و باز کردن سریع کل گروه
  if (text === "قفل گروه" || text === "/lock") {
    grp.locks.all = true;
    await saveGroup(db, grp);
    return sendMessage(chatId, "🔒 چت گروه توسط مدیریت <b>قفل شد</b>.");
  }
  if (text === "باز کردن گروه" || text === "بازکردن گروه" || text === "/unlock") {
    grp.locks.all = false;
    await saveGroup(db, grp);
    return sendMessage(chatId, "🔓 چت گروه توسط مدیریت <b>باز شد</b>.");
  }

  // پین و آنپین
  if ((text === "پین" || text === "/pin") && message.reply_to_message) {
    await tg("pinChatMessage", {
      chat_id: chatId,
      message_id: message.reply_to_message.message_id,
    });
    return sendMessage(chatId, "📌 پیام با موفقیت سنجاق شد.");
  }
  if (text === "آنپین" || text === "/unpin") {
    await tg("unpinChatMessage", { chat_id: chatId });
    return sendMessage(chatId, "📍 سنجاق پیام برداشته شد.");
  }

  // پاکسازی N پیام آخر
  const cleanMatch = text.match(/^(?:پاکسازی|حذف|\/clean)\s+(\d+)$/i);
  if (cleanMatch) {
    const count = Math.min(100, Math.max(1, Number(cleanMatch[1])));
    const ids = [];
    for (let i = 0; i <= count; i++) {
      const mid = message.message_id - i;
      if (mid > 0) ids.push(mid);
    }
    const res = await tg("deleteMessages", { chat_id: chatId, message_ids: ids });
    if (!res.ok) {
      await Promise.all(ids.slice(0, 30).map((id) => deleteMessage(chatId, id)));
    }
    return sendMessage(chatId, `🧹 تعداد <b>${count}</b> پیام اخیر پاکسازی شد.`);
  }

  // افزودن / حذف / لیست فیلتر کلمات
  if (text.startsWith("فیلتر ") || text.startsWith("/filter ")) {
    const word = text.replace(/^(فیلتر|\/filter)\s+/i, "").trim();
    if (word) {
      grp.badWords = grp.badWords || [];
      if (!grp.badWords.includes(word)) {
        grp.badWords.push(word);
        await saveGroup(db, grp);
      }
      return sendMessage(chatId, `🚫 کلمه <code>${esc(word)}</code> به لیست فیلتر گروه اضافه شد.`);
    }
  }
  if (text.startsWith("حذف فیلتر ") || text.startsWith("/unfilter ")) {
    const word = text.replace(/^(حذف فیلتر|\/unfilter)\s+/i, "").trim();
    grp.badWords = (grp.badWords || []).filter((w) => w !== word);
    await saveGroup(db, grp);
    return sendMessage(chatId, `✅ کلمه <code>${esc(word)}</code> از لیست فیلتر حذف شد.`);
  }
  if (text === "لیست فیلتر" || text === "/filters") {
    const list = grp.badWords || [];
    return sendMessage(
      chatId,
      list.length
        ? `🚫 <b>کلمات فیلترشده گروه (${list.length}):</b>\n\n${list.map((w) => `• <code>${esc(w)}</code>`).join("\n")}`
        : "✅ لیست کلمات فیلترشده خالی است."
    );
  }

  // تنظیم خوش‌آمدگویی و قوانین
  if (text.startsWith("تنظیم خوش آمد ") || text.startsWith("/setwelcome ")) {
    grp.welcomeText = text.replace(/^(تنظیم خوش آمد|\/setwelcome)\s+/i, "").trim();
    await saveGroup(db, grp);
    return sendMessage(chatId, "✅ متن خوش‌آمدگویی گروه با موفقیت ذخیره شد.");
  }
  if (text.startsWith("تنظیم قوانین ") || text.startsWith("/setrules ")) {
    grp.rules = text.replace(/^(تنظیم قوانین|\/setrules)\s+/i, "").trim();
    await saveGroup(db, grp);
    return sendMessage(chatId, "✅ قوانین گروه با موفقیت ثبت شد.");
  }

  // تنظیم یا حذف قفل کانال داخل گروه
  if (text.startsWith("تنظیم کانال ") || text.startsWith("/setchannel ")) {
    const ch = text.replace(/^(تنظیم کانال|\/setchannel)\s+/i, "").trim();
    grp.forceChannel = ch;
    await saveGroup(db, grp);
    return sendMessage(
      chatId,
      `📢 عضویت اجباری گروه روی کانال <code>${esc(ch)}</code> تنظیم شد.\n⚠️ مطمئن شوید ربات در این کانال ادمین باشد.`
    );
  }
  if (text === "حذف کانال" || text === "/delchannel") {
    grp.forceChannel = "";
    await saveGroup(db, grp);
    return sendMessage(chatId, "✅ عضویت اجباری کانال در این گروه غیرفعال شد.");
  }

  // --- دستورات نیازمند ریپلای (بن، آنبن، سکوت، آزاد، اخطار) ---
  const targetUser = message.reply_to_message?.from;
  if (!targetUser) return;

  const targetIsAdmin = await isGroupAdmin(db, chatId, targetUser.id);

  // بن
  if (text === "بن" || text === "مسدود" || text === "/ban") {
    if (targetIsAdmin) return sendMessage(chatId, "❌ نمی‌توانید ادمین را مسدود کنید!");
    const res = await tg("banChatMember", { chat_id: chatId, user_id: targetUser.id });
    return sendMessage(
      chatId,
      res.ok ? `🚫 ${userMention(targetUser)} از گروه مسدود و اخراج شد.` : `❌ خطا: ${esc(res.description)}`
    );
  }

  // آنبن
  if (text === "آنبن" || text === "رفع مسدودیت" || text === "/unban") {
    const res = await tg("unbanChatMember", {
      chat_id: chatId,
      user_id: targetUser.id,
      only_if_banned: true,
    });
    return sendMessage(
      chatId,
      res.ok ? `✅ مسدودیت ${userMention(targetUser)} برداشته شد.` : `❌ خطا: ${esc(res.description)}`
    );
  }

  // سکوت (دائمی یا دقیقه‌ای)
  const muteMatch = text.match(/^(?:سکوت|میوت|\/mute)(?:\s+(\d+))?$/i);
  if (muteMatch) {
    if (targetIsAdmin) return sendMessage(chatId, "❌ نمی‌توانید ادمین را سکوت کنید!");
    const mins = muteMatch[1] ? Number(muteMatch[1]) : 0;
    const res = await muteUser(chatId, targetUser.id, mins);
    const dur = mins > 0 ? `به مدت <b>${mins} دقیقه</b>` : "<b>به صورت دائمی</b>";
    return sendMessage(
      chatId,
      res.ok ? `🔇 ${userMention(targetUser)} ${dur} سکوت شد.` : `❌ خطا: ${esc(res.description)}`
    );
  }

  // آزاد (رفع سکوت)
  if (text === "آزاد" || text === "رفع سکوت" || text === "/unmute") {
    const res = await unmuteUser(chatId, targetUser.id);
    return sendMessage(
      chatId,
      res.ok ? `🔊 سکوت ${userMention(targetUser)} برداشته شد.` : `❌ خطا: ${esc(res.description)}`
    );
  }

  // اخطار
  if (text === "اخطار" || text === "/warn") {
    if (targetIsAdmin) return sendMessage(chatId, "❌ نمی‌توانید به ادمین اخطار دهید!");
    grp.warns = grp.warns || {};
    const count = (grp.warns[targetUser.id] || 0) + 1;
    grp.warns[targetUser.id] = count;

    if (count >= grp.maxWarns) {
      grp.warns[targetUser.id] = 0;
      await saveGroup(db, grp);
      if (grp.warnAction === "ban") {
        await tg("banChatMember", { chat_id: chatId, user_id: targetUser.id });
        return sendMessage(
          chatId,
          `🚫 ${userMention(targetUser)} به سقف اخطارها (${grp.maxWarns}) رسید و از گروه <b>مسدود شد</b>.`
        );
      } else {
        await muteUser(chatId, targetUser.id, 0);
        return sendMessage(
          chatId,
          `🔇 ${userMention(targetUser)} به سقف اخطارها (${grp.maxWarns}) رسید و <b>سکوت شد</b>.`
        );
      }
    } else {
      await saveGroup(db, grp);
      return sendMessage(
        chatId,
        `⚠️ ${userMention(targetUser)} یک اخطار دریافت کرد!\nتعداد اخطارها: <b>${count} از ${grp.maxWarns}</b>`
      );
    }
  }

  // حذف اخطار
  if (text === "حذف اخطار" || text === "/unwarn") {
    grp.warns = grp.warns || {};
    grp.warns[targetUser.id] = 0;
    await saveGroup(db, grp);
    return sendMessage(chatId, `✅ تمام اخطارهای ${userMention(targetUser)} پاک شد.`);
  }
}

// ===================== پردازش پیام‌های پیوی (Private Chat) =====================
async function handlePrivateMessage(db, message) {
  const chatId = message.chat.id;
  const tgUser = message.from;
  if (!tgUser) return;

  await registerPrivateUser(db, tgUser);
  const text = (message.text || "").trim();
  const isOwner = await isBotOwner(db, tgUser.id);

  if (text.startsWith("/start") || text === "❌ لغو عملیات") {
    await db.del(`state:${tgUser.id}`);
    return sendMessage(
      chatId,
      `🛡 به ربات مدیریت گروه <b>${esc(CONFIG.BOT_NAME)}</b> خوش آمدید!\n\n` +
        `✅ ضدلینک، ضدفحش، ضداسپم (فلود) و قفل انواع رسانه‌ها\n` +
        `✅ سیستم اخطار، سکوت زمان‌دار، بن و پاکسازی سریع پیام‌ها\n` +
        `✅ خوش‌آمدگویی اختصاصی و قفل عضویت اجباری کانال در گروه\n` +
        `✅ پنل شیشه‌ای کامل داخل گروه با ارسال کلمه «<code>پنل</code>»\n` +
        `✅ راهنمای تعاملی کامل برای تمام بخش‌ها\n\n` +
        `از دکمه‌های زیر استفاده کنید 👇`,
      {
        reply_markup: privateMainKeyboard(isOwner),
      }
    );
  }

  // بررسی State ادمین کل
  const state = await db.get(`state:${tgUser.id}`);
  if (state && isOwner) {
    return handleOwnerState(db, message, tgUser, state);
  }

  if (text === "📚 راهنما و آموزش کامل" || text === "/help" || text === "راهنما") {
    return sendMessage(chatId, GUIDES.home, {
      reply_markup: helpMenuInline(isOwner, null),
    });
  }

  if (text === "➕ افزودن ربات به گروه") {
    const me = await tg("getMe");
    const botUsername = me?.result?.username || "";
    const url = botUsername
      ? `https://t.me/${botUsername}?startgroup=true&admin=delete_messages+restrict_members+pin_messages+invite_users`
      : "https://t.me/";
    return sendMessage(
      chatId,
      `➕ برای اضافه کردن ربات به گروه خود، روی دکمه زیر کلیک کنید و دسترسی <b>ادمین</b> (حذف پیام و مسدودسازی) به ربات بدهید:`,
      {
        reply_markup: {
          inline_keyboard: [
            [{ text: "➕ افزودن به گروه با دسترسی ادمین", url }],
            [{ text: "🚀 راهنمای قدم‌به‌قدم نصب", callback_data: "h:setup:0" }],
          ],
        },
      }
    );
  }

  if (text === "☎️ پشتیبانی") {
    return sendMessage(chatId, `☎️ پشتیبانی رسمی ربات: ${esc(CONFIG.SUPPORT_USERNAME)}`);
  }

  if (text === "📢 کانال رسمی") {
    return sendMessage(chatId, `📢 کانال رسمی ما:`, {
      reply_markup: {
        inline_keyboard: [[{ text: "📢 عضویت در کانال", url: CONFIG.CHANNEL_URL }]],
      },
    });
  }

  if (text === "🛠 پنل مدیریت کل (مالک)" && isOwner) {
    const dbStatus = db.isPersistent()
      ? "🟢 متصل به Cloudflare KV (دائمی)"
      : "🟡 حافظه موقت (برای ذخیره دائمی، KV با نام DB متصل کنید)";
    return sendMessage(
      chatId,
      `🛠 <b>پنل مدیریت کل ${esc(CONFIG.BOT_NAME)}</b>\n\n` +
        `🗄 وضعیت دیتابیس: ${dbStatus}\n` +
        `بخش مورد نظر را انتخاب کنید:`,
      { reply_markup: ownerPanelInline() }
    );
  }

  return sendMessage(chatId, "لطفاً از دکمه‌های زیر استفاده کنید 👇", {
    reply_markup: privateMainKeyboard(isOwner),
  });
}

async function handleOwnerState(db, message, tgUser, state) {
  const chatId = message.chat.id;
  const text = (message.text || "").trim();

  // پیام همگانی به کاربران یا گروه‌ها
  if (state.step === "bc") {
    await db.del(`state:${tgUser.id}`);
    await sendMessage(chatId, "🚀 شروع ارسال همگانی...", {
      reply_markup: privateMainKeyboard(true),
    });
    return runBroadcast(db, chatId, message, state.target, state.mode);
  }

  // پیام مستقیم به کاربر یا گروه خاص
  if (state.step === "dm_id") {
    if (!/^-?\d+$/.test(text)) {
      return sendMessage(chatId, "❌ آیدی عددی نامعتبر است (برای گروه‌ها با منفی شروع می‌شود مثل -100...):");
    }
    await db.set(`state:${tgUser.id}`, { step: "dm_msg", targetId: Number(text) });
    return sendMessage(chatId, `✉️ حالا پیام مورد نظر برای ارسال به <code>${text}</code> را بفرستید:`);
  }

  if (state.step === "dm_msg") {
    await db.del(`state:${tgUser.id}`);
    const res = await tg("copyMessage", {
      chat_id: state.targetId,
      from_chat_id: chatId,
      message_id: message.message_id,
    });
    return sendMessage(
      chatId,
      res.ok ? `✅ پیام با موفقیت ارسال شد.` : `❌ خطا در ارسال: ${esc(res.description)}`,
      { reply_markup: privateMainKeyboard(true) }
    );
  }

  // افزودن ادمین کل
  if (state.step === "add_owner") {
    await db.del(`state:${tgUser.id}`);
    if (!/^\d+$/.test(text)) {
      return sendMessage(chatId, "❌ آیدی عددی نامعتبر است.", {
        reply_markup: privateMainKeyboard(true),
      });
    }
    const cfg = await getGlobalConfig(db);
    const nid = Number(text);
    cfg.extraOwners = cfg.extraOwners || [];
    if (!cfg.extraOwners.includes(nid)) {
      cfg.extraOwners.push(nid);
      await db.set("global_cfg", cfg);
    }
    return sendMessage(chatId, `✅ کاربر <code>${nid}</code> به لیست ادمین‌های کل ربات اضافه شد.`, {
      reply_markup: privateMainKeyboard(true),
    });
  }
}

// ===================== پردازش دکمه‌های شیشه‌ای (Callback Queries) =====================
async function handleCallback(db, cq) {
  const chatId = cq.message.chat.id;
  const messageId = cq.message.message_id;
  const tgUser = cq.from;
  const data = cq.data || "";

  // ---------- کال‌بک‌های مرکز راهنمای تعاملی (h:...) ----------
  if (data.startsWith("h:")) {
    const [, section, groupIdStr] = data.split(":");
    const backGroupId = Number(groupIdStr) !== 0 ? Number(groupIdStr) : null;
    const isOwner = await isBotOwner(db, tgUser.id);

    if (backGroupId) {
      const allowed = await isGroupAdmin(db, backGroupId, tgUser.id);
      if (!allowed) {
        return answerCallback(cq.id, "⛔ فقط ادمین‌های گروه می‌توانند از این منو استفاده کنند.", true);
      }
    }

    if (section === "owner_guide" && !isOwner) {
      return answerCallback(cq.id, "⛔ این بخش مخصوص مالک ربات است.", true);
    }

    await answerCallback(cq.id);

    if (section === "home") {
      return editMessageText(chatId, messageId, GUIDES.home, {
        reply_markup: helpMenuInline(isOwner, backGroupId),
      });
    }

    const content = GUIDES[section] || GUIDES.home;
    return editMessageText(chatId, messageId, content, {
      reply_markup: helpDetailInline(isOwner, backGroupId),
    });
  }

  // ---------- کال‌بک‌های پنل مدیریت گروه (g:...) ----------
  if (data.startsWith("g:")) {
    const parts = data.split(":");
    const action = parts[1];
    const groupId = Number(parts[2]);

    const allowed = await isGroupAdmin(db, groupId, tgUser.id);
    if (!allowed) {
      return answerCallback(cq.id, "⛔ فقط ادمین‌های گروه می‌توانند این تنظیمات را تغییر دهند!", true);
    }

    const grp = await getGroup(db, groupId);

    if (action === "close") {
      await answerCallback(cq.id, "پنل بسته شد.");
      return deleteMessage(chatId, messageId);
    }

    if (action === "back") {
      await answerCallback(cq.id);
      return editMessageText(chatId, messageId, groupPanelText(grp), {
        reply_markup: groupPanelInline(grp),
      });
    }

    if (action === "t") {
      const lockKey = parts[3];
      grp.locks[lockKey] = !grp.locks[lockKey];
      await saveGroup(db, grp);
      await answerCallback(cq.id, grp.locks[lockKey] ? "🔒 قفل فعال شد" : "🔓 قفل غیرفعال شد");
      return editMessageText(chatId, messageId, groupPanelText(grp), {
        reply_markup: groupPanelInline(grp),
      });
    }

    if (action === "w") {
      grp.welcomeEnabled = !grp.welcomeEnabled;
      await saveGroup(db, grp);
      await answerCallback(cq.id, grp.welcomeEnabled ? "✅ خوش‌آمدگویی روشن شد" : "❌ خوش‌آمدگویی خاموش شد");
      return editMessageText(chatId, messageId, groupPanelText(grp), {
        reply_markup: groupPanelInline(grp),
      });
    }

    if (action === "mw") {
      grp.maxWarns = grp.maxWarns >= 5 ? 2 : grp.maxWarns + 1;
      await saveGroup(db, grp);
      await answerCallback(cq.id, `⚠️ سقف اخطار روی ${grp.maxWarns} تنظیم شد`);
      return editMessageText(chatId, messageId, groupPanelText(grp), {
        reply_markup: groupPanelInline(grp),
      });
    }

    if (action === "wa") {
      grp.warnAction = grp.warnAction === "ban" ? "mute" : "ban";
      await saveGroup(db, grp);
      await answerCallback(
        cq.id,
        `⚖️ مجازات اخطار روی ${grp.warnAction === "ban" ? "بن" : "سکوت"} تنظیم شد`
      );
      return editMessageText(chatId, messageId, groupPanelText(grp), {
        reply_markup: groupPanelInline(grp),
      });
    }
    return;
  }

  // ---------- کال‌بک‌های پنل مالک ربات (own:...) ----------
  if (data.startsWith("own:")) {
    if (!(await isBotOwner(db, tgUser.id))) {
      return answerCallback(cq.id, "⛔ شما مالک ربات نیستید!", true);
    }

    if (data === "own:home") {
      await answerCallback(cq.id);
      return editMessageText(chatId, messageId, `🛠 <b>پنل مدیریت کل ${esc(CONFIG.BOT_NAME)}</b>`, {
        reply_markup: ownerPanelInline(),
      });
    }

    // پیام همگانی
    const bcMap = {
      "own:bc_u_copy": { target: "users", mode: "copy", label: "همه کاربران پیوی (کپی بدون نام)" },
      "own:bc_u_fwd": { target: "users", mode: "forward", label: "همه کاربران پیوی (فروارد)" },
      "own:bc_g_copy": { target: "groups", mode: "copy", label: "همه گروه‌ها (کپی بدون نام)" },
      "own:bc_g_fwd": { target: "groups", mode: "forward", label: "همه گروه‌ها (فروارد)" },
    };
    if (bcMap[data]) {
      await answerCallback(cq.id);
      const cfg = bcMap[data];
      await db.set(`state:${tgUser.id}`, { step: "bc", target: cfg.target, mode: cfg.mode });
      return sendMessage(
        chatId,
        `📢 <b>ارسال همگانی به ${cfg.label}</b>\n\nپیام خود را بفرستید (متن، عکس، ویدیو، فایل و... پشتیبانی می‌شود):`,
        { reply_markup: cancelKeyboard() }
      );
    }

    // آمار دقیق کل ربات
    if (data === "own:stats") {
      await answerCallback(cq.id);
      const usersList = (await db.get("users_list")) || [];
      const groupsList = (await db.get("groups_list")) || [];
      return editMessageText(
        chatId,
        messageId,
        `📊 <b>آمار کل ربات ${esc(CONFIG.BOT_NAME)}</b>\n\n` +
          `👥 تعداد گروه‌های فعال: <b>${fmtNum(groupsList.length)}</b>\n` +
          `👤 تعداد کاربران پیوی: <b>${fmtNum(usersList.length)}</b>\n` +
          `🗄 وضعیت دیتابیس: ${db.isPersistent() ? "🟢 KV متصل (دائمی)" : "🟡 حافظه موقت"}`,
        { reply_markup: { inline_keyboard: [[{ text: "🔙 بازگشت", callback_data: "own:home" }]] } }
      );
    }

    // لیست گروه‌ها
    if (data === "own:groups") {
      await answerCallback(cq.id);
      const groupsList = (await db.get("groups_list")) || [];
      if (!groupsList.length) {
        return editMessageText(chatId, messageId, "📋 هنوز هیچ گروهی ثبت نشده است.", {
          reply_markup: { inline_keyboard: [[{ text: "🔙 بازگشت", callback_data: "own:home" }]] },
        });
      }
      const recent = groupsList.slice(-15);
      const buttons = [];
      for (const gid of recent) {
        const g = await db.get(`group:${gid}`);
        const title = g?.title || String(gid);
        buttons.push([
          { text: `👥 ${title} (${gid})`, callback_data: `own:ginfo:${gid}` },
          { text: "🚪 خروج", callback_data: `own:leave:${gid}` },
        ]);
      }
      buttons.push([{ text: "🔙 بازگشت", callback_data: "own:home" }]);
      return editMessageText(
        chatId,
        messageId,
        `📋 <b>لیست گروه‌های متصل (${groupsList.length}):</b>`,
        { reply_markup: { inline_keyboard: buttons } }
      );
    }

    if (data.startsWith("own:ginfo:")) {
      const gid = Number(data.split(":")[2]);
      const g = await db.get(`group:${gid}`);
      return answerCallback(cq.id, `گروه: ${g?.title || gid} | آیدی: ${gid}`, true);
    }

    if (data.startsWith("own:leave:")) {
      const gid = Number(data.split(":")[2]);
      await tg("leaveChat", { chat_id: gid });
      const groupsList = ((await db.get("groups_list")) || []).filter((id) => id !== gid);
      await db.set("groups_list", groupsList);
      await answerCallback(cq.id, "🚪 ربات از گروه خارج شد.", true);
      return editMessageText(chatId, messageId, `✅ ربات از گروه <code>${gid}</code> خارج شد.`, {
        reply_markup: { inline_keyboard: [[{ text: "📋 لیست گروه‌ها", callback_data: "own:groups" }]] },
      });
    }

    // پیام مستقیم
    if (data === "own:dm") {
      await answerCallback(cq.id);
      await db.set(`state:${tgUser.id}`, { step: "dm_id" });
      return sendMessage(chatId, "✉️ آیدی عددی کاربر یا گروه مقصد را ارسال کنید:", {
        reply_markup: cancelKeyboard(),
      });
    }

    // مدیریت ادمین‌های کل
    if (data === "own:admins") {
      await answerCallback(cq.id);
      const cfg = await getGlobalConfig(db);
      const extras = cfg.extraOwners || [];
      const buttons = extras.map((aid) => [
        { text: `🗑 حذف ادمین ${aid}`, callback_data: `own:del_adm:${aid}` },
      ]);
      buttons.push([{ text: "➕ افزودن ادمین کل", callback_data: "own:add_adm" }]);
      buttons.push([{ text: "🔙 بازگشت", callback_data: "own:home" }]);

      return editMessageText(
        chatId,
        messageId,
        `👮‍♂️ <b>ادمین‌های کل ربات:</b>\n\n` +
          `• مالک اصلی (داخل کد): <code>${CONFIG.OWNER_IDS.join(", ")}</code>\n` +
          `• ادمین‌های اضافی: <b>${extras.length}</b> نفر`,
        { reply_markup: { inline_keyboard: buttons } }
      );
    }

    if (data === "own:add_adm") {
      await answerCallback(cq.id);
      await db.set(`state:${tgUser.id}`, { step: "add_owner" });
      return sendMessage(chatId, "👮‍♂️ آیدی عددی ادمین کل جدید را ارسال کنید:", {
        reply_markup: cancelKeyboard(),
      });
    }

    if (data.startsWith("own:del_adm:")) {
      const aid = Number(data.split(":")[2]);
      const cfg = await getGlobalConfig(db);
      cfg.extraOwners = (cfg.extraOwners || []).filter((id) => id !== aid);
      await db.set("global_cfg", cfg);
      await answerCallback(cq.id, "🗑 ادمین حذف شد.", true);
      return editMessageText(chatId, messageId, `✅ ادمین <code>${aid}</code> حذف شد.`, {
        reply_markup: { inline_keyboard: [[{ text: "🔙 بازگشت", callback_data: "own:admins" }]] },
      });
    }
  }
}

// ===================== نقطه ورود اصلی Cloudflare Worker =====================
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const db = new Database(env?.DB);

    // 1. تنظیم خودکار وب‌هوک
    if (request.method === "GET" && url.pathname === "/setWebhook") {
      const webhookUrl = `${url.origin}/webhook`;
      const res = await tg("setWebhook", {
        url: webhookUrl,
        allowed_updates: ["message", "callback_query", "my_chat_member"],
      });
      return new Response(JSON.stringify({ webhookUrl, telegramResponse: res }, null, 2), {
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    // 2. حذف وب‌هوک
    if (request.method === "GET" && url.pathname === "/deleteWebhook") {
      const res = await tg("deleteWebhook");
      return new Response(JSON.stringify(res, null, 2), {
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    // 3. صفحه وضعیت ربات
    if (request.method === "GET") {
      const html = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head><meta charset="utf-8"><title>${esc(CONFIG.BOT_NAME)}</title>
<style>body{font-family:tahoma,sans-serif;background:#0f172a;color:#f8fafc;display:flex;justify-content:center;align-items:center;min-height:100vh;margin:0}
.card{background:#1e293b;padding:28px;border-radius:16px;max-width:460px;width:90%;box-shadow:0 10px 30px rgba(0,0,0,.4)}
a.btn{display:inline-block;margin-top:16px;padding:12px 20px;background:#10b981;color:#fff;text-decoration:none;border-radius:10px;font-weight:bold}</style>
</head>
<body><div class="card">
<h2>🛡 ربات مدیریت گروه ${esc(CONFIG.BOT_NAME)} فعال است</h2>
<p>وضعیت دیتابیس: <b>${db.isPersistent() ? "🟢 Cloudflare KV متصل" : "🟡 حافظه موقت (KV با نام DB متصل نیست)"}</b></p>
<p>برای اتصال ربات به تلگرام روی دکمه زیر کلیک کنید:</p>
<a class="btn" href="/setWebhook">🔗 ثبت خودکار وب‌هوک (Set Webhook)</a>
</div></body></html>`;
      return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }

    // 4. پردازش آپدیت‌های تلگرام
    if (request.method === "POST") {
      try {
        const update = await request.json();
        const work = (async () => {
          // ثبت خودکار گروه هنگام اضافه شدن ربات
          if (update.my_chat_member?.chat && ["group", "supergroup"].includes(update.my_chat_member.chat.type)) {
            const st = update.my_chat_member.new_chat_member?.status;
            const cid = update.my_chat_member.chat.id;
            if (st === "member" || st === "administrator") {
              await getGroup(db, cid, update.my_chat_member.chat.title || "گروه");
            }
          }

          if (update.message) {
            const ctype = update.message.chat?.type;
            if (ctype === "private") {
              await handlePrivateMessage(db, update.message);
            } else if (ctype === "group" || ctype === "supergroup") {
              await handleGroupMessage(db, update.message);
            }
          } else if (update.callback_query) {
            await handleCallback(db, update.callback_query);
          }
        })();
        ctx.waitUntil(work);
      } catch (err) {
        console.error("Update error:", err);
      }
      return new Response("OK", { status: 200 });
    }

    return new Response("Method Not Allowed", { status: 405 });
  },
};
