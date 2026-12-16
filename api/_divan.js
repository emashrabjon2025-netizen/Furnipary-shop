// 🛋 Divan boti: egasi botga mahsulot vidyosini yuboradi → navbatga tushadi (caption = mahsulot ma'lumoti).
// Pastdagi tugmalardan biri (har kuni / har hafta / 3 kunda bir marta) jadvalni belgilaydi.
// api/divan.js (GitHub Actions, har 30 daqiqada) jadval vaqti kelganda navbatdagi vidyoni kanalga yuboradi.
// Ma'lumot: vidyolar dvPhotos da (kind:"divanVideo"), jadval crmSettings/divan da — qoidalarni yangilash shart emas.
const { getOne, put, patch, create, tg, esc, clip, db, idToken, fs } = require("./_crm");

const CHANNEL = process.env.TELEGRAM_CHANNEL || "@Furnipart_uz";
const POST_HOUR = 11; // Toshkent vaqti bilan yuborish soati
const TZ = 5 * 3600e3;
const DAY = 864e5;
const MODES = {
  "📅 Har kuni": { days: 1, name: "har kuni" },
  "📅 Har hafta": { days: 7, name: "har hafta" },
  "📅 3 kunda bir marta": { days: 3, name: "3 kunda bir marta" },
};
const KEYBOARD = {
  keyboard: [[{ text: "📅 Har kuni" }, { text: "📅 Har hafta" }], [{ text: "📅 3 kunda bir marta" }], [{ text: "🕐 Soatni belgilash" }, { text: "📊 Holat" }]],
  resize_keyboard: true,
  is_persistent: true,
};

const pad = (n) => String(n).padStart(2, "0");
const tashkentDate = (ms) => new Date(ms + TZ).toISOString().slice(0, 10);
// ms dan keyingi eng yaqin POST_HOUR:00 (Toshkent) — UTC+05:00 aniq ko'rsatilgan
function nextSlot(afterMs, hour = POST_HOUR) {
  let t = Date.parse(`${tashkentDate(afterMs)}T${pad(hour)}:00:00+05:00`);
  if (t <= afterMs) t = Date.parse(`${tashkentDate(afterMs + DAY)}T${pad(hour)}:00:00+05:00`);
  return t;
}
// Saqlangan yuborish soati (0–23); yo'q bo'lsa POST_HOUR
const hourOf = (st) => (Number.isInteger(st && st.postHour) && st.postHour >= 0 && st.postHour <= 23 ? st.postHour : POST_HOUR);
const fmt = (ms) => {
  const d = new Date(ms + TZ).toISOString();
  return `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)} ${d.slice(11, 16)}`;
};

async function botApi(method, payload) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return { ok: false, description: "TELEGRAM_BOT_TOKEN sozlanmagan" };
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload || {}),
  });
  return r.json().catch(() => ({ ok: false, description: "Telegram javob bermadi" }));
}

// Navbatdagi (yuborilmagan) vidyolar, eng eskisi birinchi
async function queue() {
  await idToken();
  const snap = await fs.getDocs(fs.query(fs.collection(db, "dvPhotos"), fs.where("kind", "==", "divanVideo")));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((v) => !v.posted)
    .sort((a, b) => (a.addedAt || 0) - (b.addedAt || 0));
}

const videoOf = (m) => {
  if (m.video && m.video.file_id) return m.video.file_id;
  if (m.document && /^video\//.test(m.document.mime_type || "") && m.document.file_id) return m.document.file_id;
  return null;
};

async function addVideo(m) {
  const caption = clip(m.caption || "", 1000);
  await create("dvPhotos", { kind: "divanVideo", file_id: videoOf(m), caption, addedAt: Date.now(), posted: false });
  const n = (await queue()).length;
  return `✅ Navbatga qo'shildi. Navbatda: <b>${n}</b> ta.` + (caption ? `\n📝 ${esc(clip(caption, 120))}` : "\n⚠️ Matn yo'q — kanalga faqat video boradi. Keyingi safar matnni video bilan birga yuboring.");
}

async function setMode(label) {
  const mode = MODES[label];
  const now = Date.now();
  const prev = (await getOne("crmSettings", "divan")) || {};
  const st = { ...prev, days: mode.days, mode: mode.name, nextAt: nextSlot(now, hourOf(prev)), setAt: now, awaitHour: false };
  await put("crmSettings", "divan", st);
  const n = (await queue()).length;
  return `🗓 Jadval: <b>${mode.name}</b>.\nKeyingi yuborish: <b>${fmt(st.nextAt)}</b> (Toshkent)\nNavbatda: <b>${n}</b> ta video` + (n ? "" : "\n⚠️ Navbat bo'sh — vidyo yuboring.");
}

async function status() {
  const st = (await getOne("crmSettings", "divan")) || {};
  const n = (await queue()).length;
  if (!st.days) return `📊 Jadval hali tanlanmagan. Pastdagi tugmalardan birini bosing.\nNavbatda: <b>${n}</b> ta video`;
  return `📊 Jadval: <b>${st.mode}</b>\nSoat: <b>${pad(hourOf(st))}:00</b> (Toshkent)\nKeyingi yuborish: <b>${fmt(st.nextAt)}</b>\nNavbatda: <b>${n}</b> ta video`;
}

// Egasining shaxsiy chatidan kelgan xabarni qayta ishlaydi. true qaytarsa — boshqa oqimlar ishlamaydi.
async function divanMessage(m) {
  const chat = m.chat.id;
  const say = (text) => tg(text, { chat_id: chat, reply_markup: KEYBOARD });
  if (videoOf(m)) {
    await say(await addVideo(m));
    return true;
  }
  const t = String(m.text || "").trim();
  if (MODES[t]) {
    await say(await setMode(t));
    return true;
  }
  if (t === "🕐 Soatni belgilash") {
    const st = (await getOne("crmSettings", "divan")) || {};
    await put("crmSettings", "divan", { awaitHour: true });
    await say(`🕐 Hozirgi soat: <b>${pad(hourOf(st))}:00</b> (Toshkent).\nYangi soatni yozing (0 dan 23 gacha), masalan: <b>14</b>`);
    return true;
  }
  const st0 = (await getOne("crmSettings", "divan")) || {};
  if (st0.awaitHour && /^\d{1,2}$/.test(t)) {
    const h = Number(t);
    if (h > 23) {
      await say("⚠️ Soat 0 dan 23 gacha bo'lishi kerak. Qayta yozing, masalan: <b>14</b>");
      return true;
    }
    const next = { ...st0, postHour: h, awaitHour: false };
    if (st0.days) next.nextAt = nextSlot(Date.now(), h);
    await put("crmSettings", "divan", next);
    await say(`✅ Yuborish soati: <b>${pad(h)}:00</b> (Toshkent).` + (st0.days ? `\nKeyingi yuborish: <b>${fmt(next.nextAt)}</b>` : "\nJadvalni tugmalardan birini bosib tanlang."));
    return true;
  }
  if (t === "📊 Holat") {
    await say(await status());
    return true;
  }
  if (t === "/start" || t === "/menu" || t === "/divan") {
    await say("🛋 <b>Divan bot</b>\nMahsulot vidyosini shu yerga yuboring (matnini caption qilib). Pastdagi tugma bilan kanalga yuborish jadvalini tanlang.\n\n" + (await status()));
    return true;
  }
  return false;
}

// Jadval vaqti kelganda navbatdagi vidyoni kanalga yuboradi
async function tick() {
  const st = (await getOne("crmSettings", "divan")) || {};
  if (!st.days || !st.nextAt) return { ok: true, skip: "jadval tanlanmagan" };
  if (Date.now() < st.nextAt) return { ok: true, skip: "vaqti emas", nextAt: fmt(st.nextAt) };
  const q = await queue();
  if (!q.length) return { ok: true, skip: "navbat bo'sh" };
  const v = q[0];
  // Ikki marta yuborilmasin deb, avval jadvalni qisqa muddatga bloklaymiz
  await put("crmSettings", "divan", { ...st, nextAt: Date.now() + 10 * 60e3 });
  const r = await botApi("sendVideo", { chat_id: CHANNEL, video: v.file_id, caption: v.caption || "", supports_streaming: true });
  if (!r.ok) {
    await put("crmSettings", "divan", { ...st });
    await tg(`⚠️ Kanalga video yuborilmadi: ${esc(r.description || "xato")}`).catch(() => {});
    return { ok: false, reason: r.description };
  }
  await patch("dvPhotos", v.id, { posted: true, postedAt: Date.now(), messageId: r.result && r.result.message_id });
  const next = nextSlot(st.nextAt + st.days * DAY - 60e3, hourOf(st));
  await put("crmSettings", "divan", { ...st, nextAt: next, lastAt: Date.now() });
  await tg(`🎬 Kanalga yuborildi. Navbatda qoldi: <b>${q.length - 1}</b> ta. Keyingi: <b>${fmt(next)}</b>`).catch(() => {});
  return { ok: true, posted: v.id, next: fmt(next) };
}

module.exports = { divanMessage, tick };
