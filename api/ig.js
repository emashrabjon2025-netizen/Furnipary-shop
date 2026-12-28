// 🤖 FURNIPART Instagram bot (ChatPlace o'rniga, o'zimizniki)
//
//  Izoh (komment) → izoh ostiga qisqa javob + Direct'ga ma'lumot va raqam so'rash
//  Direct'da raqam keldi → CRM'ga lid (operatorga navbat bilan) + Telegram xabar
//
//  Meta webhook manzili:  https://furnipart-shop.vercel.app/api/ig
//  Sozlamalar, token, kalit so'zlar — admin panel → "🤖 Instagram bot" bo'limi
//  Har bir Instagram akkaunt — ALOHIDA bot:
//   • "main" — FURNIPART'ning o'z boti (@furnipart.uz), admin panelda; lidlar CRM'ga tushadi.
//   • Mijoz botlari — /igbot paneli (login-parol). Bot id = Firebase UID. Sozlamalar igBots/<uid>,
//     token crmSettings/igtoken_<uid> (faqat server ko'radi), lidlar igLeads (faqat o'sha panelda),
//     jurnal igBotLogs/<uid>; igRules/igConvos ichida bot: "<uid>".
//  Webhook: /api/ig — xabar qaysi akkauntga kelganiga qarab kerakli bot topiladi.
//
//  Ixtiyoriy Vercel o'zgaruvchilari (panelda yozilgani bo'lmasa ishlatiladi):
//    IG_ACCESS_TOKEN, IG_VERIFY_TOKEN, IG_APP_SECRET

const crypto = require("crypto");
const { addLead, getOne, put, patch, create, list, findBy, today, esc, tg, clip, fs } = require("./_crm");
const { chatReply, hasAi, describeMedia } = require("./_ai");

const API_KEY = "AIzaSyDrbB7ppT6vSccAl1CLMdVhcmzg7Tyj1zU";
const ADMIN_UID = "B3O0Gn3vA3al6kmBZw5porxAEXC3";
// Ikki xil ulanish: "Instagram login" tokeni (IGAA… → graph.instagram.com, 60 kunlik)
// va yangi ilovalardagi "Unified login" tizim foydalanuvchisi tokeni (→ graph.facebook.com, muddatsiz)
const isIgToken = (t) => /^IG/.test(String(t || ""));
const hostFor = (t) => (isIgToken(t) ? "https://graph.instagram.com/v24.0" : "https://graph.facebook.com/v24.0");

const DEFAULTS = {
  enabled: false,
  replyAll: false,
  account: "furnipart.uz",
  commentReplies: ["Assalom alekum direktga yozdim", "Lichkezga yozdik tekshirib koring", "Mahsulot haqida malumotlar yozdik", "Direktingizni tekshiring, malumot yubordik", "Javobni lichkaga tashladik", "Narx va malumotlarni direktga yozdik", "Salom, sizga direktda yozdik", "Lichkani ochib koring, yozib qoydik", "Qiziqishingiz uchun rahmat, direktga yozdik", "Batafsil malumot lichkada", "Direktga qarang, hammasini yozdik", "Yozdik, direktni tekshirib qoying", "Assalomu alaykum, malumotlar lichkangizda", "Sizga xabar yubordik, direktni koring", "Javobni direktga yozdim, korib qoying"],
  defaultDm: "Assalomu alaykum! Mahsulot haqida ma'lumotlarni yuboramiz.",
  askPhone: "Yana ham to'liqroq ma'lumot olish uchun +998 91 125 90 00 raqamiga qo'ng'iroq qilib, bemalol so'rashingiz mumkin. Yoki o'zingizning telefon raqamingizni shu yerga qoldiring, o'zimiz sizga qo'ng'iroq qilamiz",
  askAgain: "Mahsulot haqida yana savollaringiz bo'lsa, bemalol shu yerga yozishingiz mumkin. Yoki pastdagi raqamga aloqaga chiqing:\n+998 91 125 90 00",
  thanks: "Rahmat! Raqamingizni oldik, tez orada siz bilan bog'lanamiz",
  known: "Raqamingiz bizda bor, tez orada siz bilan bog'lanamiz",
};

// Mijoz botlari uchun standart matnlar (FURNIPART raqamisiz — har kim o'zinikini yozadi)
const CLIENT_DEFAULTS = {
  ...DEFAULTS,
  account: "",
  askPhone: "Yana ham to'liqroq ma'lumot olish uchun telefon raqamingizni shu yerga qoldiring, o'zimiz sizga qo'ng'iroq qilamiz",
  askAgain: "Mahsulot haqida yana savollaringiz bo'lsa, bemalol shu yerga yozishingiz mumkin yoki telefon raqamingizni qoldiring",
};

// Meta ilovasi (FURNIPARTavtobot) — "Unified login" konfiguratsiyasi
const APP_ID = process.env.IG_APP_ID || "3449082571930208";
const PANEL_URL = "https://furnipart-shop.vercel.app/igbot";

// ---------- yordamchilar ----------
const norm = (s) => String(s || "").toLowerCase().replace(/[ʻʼ'`’‘"]/g, "").replace(/\s+/g, " ").trim();

// Kalit so'zni solishtirish uchun "yumshoq" shakl: kirill → lotin, q≈k, x≈h, o'≈o, g'≈g,
// belgilar olib tashlanadi. Shunda "paqir", "Paqir", "Пакир", "пакыр", "PAQIR!" — bir xil.
const CYR = { а: "a", б: "b", в: "v", г: "g", ғ: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", қ: "k", л: "l", м: "m", н: "n", о: "o", ў: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ҳ: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya" };
const fold = (s) =>
  " " +
  String(s || "")
    .toLowerCase()
    .replace(/[а-яёғқўҳ]/g, (c) => CYR[c] ?? c)
    .replace(/[ʻʼ'`’‘"]/g, "")
    .replace(/q/g, "k")
    .replace(/x/g, "h")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim() +
  " ";
// Izoh ostidagi javoblar: "koloda" usuli — ro'yxatdagi har bir variant bir marta ishlatilmaguncha
// takrorlanmaydi, yangi aylanish oldingi oxirgi javob bilan boshlanmaydi (Instagram spam deb bilmasin)
async function pickReply(list, bot) {
  list = (list || []).map((x) => String(x).trim()).filter(Boolean);
  if (!list.length) return "";
  if (list.length === 1) return list[0];
  const sig = sha(list.join("\n"));
  const st = (await getOne("crmSettings", docOf("igrot", bot)).catch(() => null)) || {};
  let deck = st.sig === sig && Array.isArray(st.deck) ? st.deck.filter((i) => i < list.length) : [];
  if (!deck.length) {
    // Ro'yxatdagi tartibda ketma-ket: 1, 2, 3 … 15, keyin yana 1 dan
    deck = list.map((_, i) => i);
  }
  const i = deck.shift();
  await put("crmSettings", docOf("igrot", bot), { sig, deck, last: i }, false).catch(() => {});
  return list[i];
}
const sha = (s) => crypto.createHash("sha1").update(String(s)).digest("hex");

// ---------- bot nomlari ----------
const cleanBot = (b) => (/^[A-Za-z0-9_-]{1,64}$/.test(String(b || "")) ? String(b) : "main");
const docOf = (base, bot) => (bot === "main" ? base : `${base}_${bot}`);
const convoKey = (bot, sid) => (bot === "main" ? String(sid) : `${bot}_${sid}`);
const ruleBot = (r) => r.bot || "main";

// Imzoni tekshirish uchun asl (o'zgarmagan) so'rov matni kerak.
// Oqim allaqachon o'qilgan bo'lsa — Vercel tayyorlagan req.body ishlatiladi (bunda imzo tekshirilmaydi).
function readStream(req) {
  return new Promise((resolve) => {
    if (req.readableEnded || typeof req.on !== "function") return resolve("");
    let data = "";
    const done = () => resolve(data);
    const t = setTimeout(done, 3000);
    req.setEncoding && req.setEncoding("utf8");
    req.on("data", (c) => (data += c));
    req.on("end", () => (clearTimeout(t), done()));
    req.on("error", () => (clearTimeout(t), done()));
  });
}
async function rawBody(req) {
  const raw = await readStream(req);
  if (raw) return { raw, exact: true };
  const b = req.body;
  if (Buffer.isBuffer(b)) return { raw: b.toString("utf8"), exact: true };
  if (typeof b === "string") return { raw: b, exact: true };
  return { raw: b ? JSON.stringify(b) : "", exact: false };
}

// Matndan O'zbekiston raqamini topadi: "90 123 45 67", "+998901234567", "998-90-123-45-67"
function findPhone(text) {
  const runs = String(text || "").match(/\+?\d[\d\s\-().]{7,20}\d/g) || [];
  for (const r of runs) {
    const d = r.replace(/\D/g, "");
    if (d.length === 9) return "+998" + d;
    if (d.length === 12 && d.startsWith("998")) return "+" + d;
  }
  return "";
}

// Eng uzun mos kelgan kalit so'zli qoida (aniqrog'i) tanlanadi; "*" — har qanday izoh
// So'z boshidan mos kelishi kerak: "matras" → "matrasni", "matras narxi" ✓; lekin "qir" → "paqir" ✗
// mediaId berilsa (izoh): avval SHU POSTGA bog'langan qoidalar, topilmasa — umumiy qoidalar.
// Boshqa postga bog'langan qoidalar hech qachon ishlamaydi. Direct'da (mediaId yo'q) — faqat umumiy qoidalar.
function matchRule(text, rules, mediaId) {
  if (mediaId) {
    const own = rules.filter((r) => postsOf(r).includes(String(mediaId)));
    const hit = own.length ? matchIn(text, own) : null;
    if (hit) return hit;
  }
  return matchIn(text, rules.filter((r) => !postsOf(r).length));
}
// Qoidaga bog'langan postlar: yangi — medias (bir nechta), eski — media (bitta)
const postsOf = (r) => (Array.isArray(r.medias) && r.medias.length ? r.medias.map(String) : r.media ? [String(r.media)] : []);
function matchIn(text, rules) {
  const t = fold(text);
  let best = null;
  let bestLen = -1;
  for (const r of rules) {
    for (const raw of String(r.keywords || "").split(",").map((x) => x.trim()).filter(Boolean)) {
      const star = raw === "*";
      const k = star ? "" : fold(raw).trim();
      if (!star && !k) continue;
      // Mahsulot nomi bor qoida umumiy so'zlardan ("narx", "qancha") doim ustun
      const len = star ? 0 : k.length + (String(r.product || "").trim() ? 1000 : 0);
      if ((star || t.includes(" " + k)) && len > bestLen) {
        best = r;
        bestLen = len;
      }
    }
  }
  return best;
}

async function log(kind, text, bot = "main") {
  try {
    const item = { kind, text: clip(text, 500), at: Date.now() };
    if (bot !== "main") {
      // Mijoz botlari: oxirgi 80 ta yozuv bitta hujjatda (panel egasi o'qiy oladi)
      const cur = (await getOne("igBotLogs", bot)) || {};
      await put("igBotLogs", bot, { bot, items: [item, ...(cur.items || [])].slice(0, 80) }, false);
      return;
    }
    await create("igLog", { ...item, day: today(), bot });
  } catch (e) {
    console.error("igLog", e.message);
  }
}

// Eski standart matnlar bazada qolgan bo'lsa — yangilari ishlatiladi
const OLD_TEXTS = {
  askPhone: "Ma'lumotni sizga yuborishimiz uchun raqamingizni tashlab bering",
  askAgain: ["Raqamingizni yozib yuboring, masalan 90 123 45 67", "To'liq ma'lumot berishimiz uchun telefon raqamingizni yozib qoldiring, masalan 90 123 45 67. Yoki o'zingiz +998 91 125 90 00 raqamiga qo'ng'iroq qilishingiz mumkin"],
};
// Sinov / to'lov muddati: paidUntil bo'lsa o'sha, bo'lmasa trialUntil. Muddat o'tsa bot ishlamaydi.
const TRIAL_DAYS = 10;
function planOf(me = {}) {
  const until = me.paidUntil || me.trialUntil || "";
  const ms = until ? Date.parse(until) : 0;
  const left = ms ? Math.ceil((ms - Date.now()) / 864e5) : null;
  return { plan: me.paidUntil ? "paid" : me.trialUntil ? "trial" : "", until, left, expired: !!ms && ms < Date.now() };
}

async function settings(bot = "main") {
  const main = (await getOne("crmSettings", "igbot")) || {};
  const own = bot === "main" ? main : (await getOne("igBots", bot)) || {};
  const S = { ...(bot === "main" ? DEFAULTS : CLIENT_DEFAULTS), ...own, bot };
  if (bot !== "main" && own.active === false) S.enabled = false; // admin to'xtatgan
  if (bot !== "main" && planOf(own).expired) S.enabled = false; // sinov yoki to'lov muddati tugagan
  // Bir xil Meta ilovasi bo'lsa — App Secret / Verify token asosiy botdan olinadi
  if (!S.appSecret && main.appSecret) S.appSecret = main.appSecret;
  if (!S.verifyToken && main.verifyToken) S.verifyToken = main.verifyToken;
  for (const [k, v] of Object.entries(OLD_TEXTS)) if ([].concat(v).includes(S[k])) S[k] = DEFAULTS[k];
  return S;
}

// ---------- Instagram API ----------
async function graph(path, token, { method = "GET", json } = {}) {
  const r = await fetch(`${hostFor(token)}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(json ? { "Content-Type": "application/json" } : {}) },
    body: json ? JSON.stringify(json) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error((j.error && j.error.message) || `HTTP ${r.status}`);
  return j;
}

// Uzoq muddatli token 60 kun yashaydi — har 7 kunda o'zi yangilanadi
async function refreshToken(token, bot = "main") {
  const r = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error((j.error && j.error.message) || `HTTP ${r.status}`);
  const now = new Date().toISOString();
  await put("crmSettings", docOf("igtoken", bot), { token: j.access_token, refreshedAt: now, expiresAt: new Date(Date.now() + (Number(j.expires_in) || 5184000) * 1000).toISOString() });
  return j.access_token;
}

async function getToken(bot = "main") {
  const t = (await getOne("crmSettings", docOf("igtoken", bot))) || {};
  if (!t.token) return bot === "main" ? process.env.IG_ACCESS_TOKEN || "" : "";
  const age = Date.now() - Date.parse(t.refreshedAt || t.savedAt || 0);
  if (isIgToken(t.token) && age > 7 * 864e5) {
    try {
      return await refreshToken(t.token, bot);
    } catch (e) {
      await log("xato", "Tokenni yangilab bo'lmadi: " + e.message, bot);
    }
  }
  return t.token;
}

// Token qaysi Instagram akkauntga tegishli: { id, username }
// want — kerakli akkaunt (username yoki id); taken — boshqa botlar band qilgan akkaunt ID'lari
async function whichAccount(token, want = "", taken = []) {
  if (isIgToken(token)) {
    const me = await graph("me?fields=user_id,username", token);
    return { id: String(me.user_id || me.id || ""), username: me.username || "" };
  }
  const j = await graph("me/assigned_instagram_accounts?fields=id,username", token);
  const all = j.data || [];
  if (!all.length) throw new Error("tokenga Instagram akkaunt biriktirilmagan (Meta'da Add account → Generate token)");
  const w = String(want || "").replace(/^@/, "").toLowerCase();
  const a =
    (w && all.find((x) => String(x.id) === w || String(x.username || "").toLowerCase() === w)) ||
    all.find((x) => !taken.includes(String(x.id))) ||
    all[0];
  let username = a.username || "";
  if (!username) username = (await graph(`${a.id}?fields=username`, token).catch(() => ({}))).username || "";
  return { id: String(a.id), username };
}
const subscribe = (acc, token) =>
  graph(`${isIgToken(token) ? "me" : acc.id}/subscribed_apps?subscribed_fields=comments,messages,messaging_postbacks`, token, { method: "POST" });

// ---------- rasmli karta ----------
const SITE = "https://furnipart-shop.vercel.app";
const imgUrl = (r) => `${SITE}/api/ig?img=${encodeURIComponent(r.id)}&v=${r.imgV || 0}`;
const cut = (t, n) => {
  t = String(t || "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1).trim() + "…" : t;
};
// Generic template: rasm + sarlavha + qisqa matn + tugmalar (Instagram cheklovi: 80 belgi, 3 tugma, tugma matni 20 belgi)
function card(rule, withInfoBtn) {
  const buttons = [];
  if (withInfoBtn) buttons.push({ type: "postback", title: cut(rule.btn || "Batafsil ma'lumot", 20), payload: "INFO:" + rule.id });
  if (/^https?:\/\//.test(rule.link || "")) buttons.push({ type: "web_url", title: cut(rule.linkBtn || "Saytda ko'rish", 20), url: rule.link });
  const el = { title: cut(rule.cardTitle || rule.product || "FURNIPART", 80), image_url: imgUrl(rule) };
  const sub = cut(rule.cardText || "", 80);
  if (sub) el.subtitle = sub;
  if (buttons.length) el.buttons = buttons;
  return { attachment: { type: "template", payload: { template_type: "generic", elements: [el] } } };
}
// Bot yuborgan xabarlarni belgilab qo'yamiz — "echo" kelganda bot yozganmi yoki odam (egasi) yozganmi bilish uchun
const markSent = (r) => (r && r.message_id ? put("igSeen", sha("sent:" + r.message_id), { at: Date.now() }).catch(() => {}).then(() => r) : r);
const sendMsg = (igId, recipient, message, token) => graph(`${igId}/messages`, token, { method: "POST", json: { recipient, message } }).then(markSent);

const replyComment = (cid, text, token) => graph(`${cid}/replies?message=${encodeURIComponent(text)}`, token, { method: "POST" });
const privateReply = (igId, cid, text, token) => graph(`${igId}/messages`, token, { method: "POST", json: { recipient: { comment_id: cid }, message: { text } } }).then(markSent);
// Bot yuborayotgan matnni OLDINDAN belgilaymiz — echo kelganda "bot yozgan" deb tanish uchun
const outKey = (igId, uid, text) => sha("out:" + igId + ":" + uid + ":" + String(text || "").trim());
const sendDm = (igId, uid, text, token) => put("igSeen", outKey(igId, uid, text), { at: Date.now() }).catch(() => {}).then(() => graph(`${igId}/messages`, token, { method: "POST", json: { recipient: { id: uid }, message: { text } } })).then(markSent);

// ---------- 🧠 AI suhbat ----------
// Prays-list: dvPhotos/aicat_<bot> (faqat server o'qiydi), 5 daqiqa xotirada saqlanadi
const catCache = {};
// 🖼 Rasm kutubxonasi: dvPhotos/aiimgs_<bot> = { items:[{id,name,url}] }; yuklangan rasm dvPhotos/aiimg_<bot>_<id>
const SITE_URL = "https://furnipart-shop.vercel.app";
const BLUM_SET = require("../img/blum/index.json");
const imgCache = {};
async function loadPhotos(bot) {
  const c = imgCache[bot];
  if (c && Date.now() - c.at < 300000) return c.v;
  const d = await getOne("dvPhotos", "aiimgs_" + bot).catch(() => null);
  let items = d && Array.isArray(d.items) ? d.items : null;
  if (!items) {
    // Kutubxona hali yaratilmagan Blum akkauntiga — tayyor Blum rasmlari
    const t = (await getOne("crmSettings", docOf("igtoken", bot)).catch(() => null)) || {};
    items = /blum/i.test(t.username || "") ? BLUM_SET : [];
  }
  const v = items.map((x) => ({ ...x, url: /^https?:/.test(x.url) ? x.url : SITE_URL + x.url }));
  imgCache[bot] = { at: Date.now(), v };
  return v;
}
async function aiImgAction(bot, x, res) {
  const doc = "aiimgs_" + bot;
  const curDoc = await getOne("dvPhotos", doc).catch(() => null);
  const cur = curDoc && Array.isArray(curDoc.items) ? curDoc.items : (await loadPhotos(bot)).map((i) => ({ ...i, url: i.url.replace(SITE_URL, "") }));
  const save = async (items) => {
    await put("dvPhotos", doc, { kind: "aiImgs", bot, items: items.slice(0, 200), at: Date.now() }, false);
    delete imgCache[bot];
    return res.status(200).json({ ok: true, items });
  };
  if (x.action === "aiImgs") return res.status(200).json({ ok: true, items: cur });
  if (x.action === "aiImgImport") {
    const have = new Set(cur.map((i) => i.id));
    return save([...cur, ...BLUM_SET.filter((i) => !have.has(i.id))]);
  }
  if (x.action === "aiImgEdit") {
    const id = String(x.id || "");
    const name = clip(x.name, 300);
    if (!name) return res.status(400).json({ ok: false, reason: "tavsif bo'sh bo'lmasin" });
    if (!cur.some((i) => i.id === id)) return res.status(404).json({ ok: false, reason: "rasm topilmadi" });
    return save(cur.map((i) => (i.id === id ? { ...i, name } : i)));
  }
  if (x.action === "aiImgDel") {
    const id = String(x.id || "");
    if (id.startsWith("u_")) await put("dvPhotos", `aiimg_${bot}_${id}`, { data: "" }, false).catch(() => {});
    return save(cur.filter((i) => i.id !== id));
  }
  if (x.action === "aiImgAdd") {
    const name = clip(x.name, 300);
    const m = /^data:image\/(jpeg|png);base64,/.test(String(x.data || ""));
    if (!name || !m) return res.status(400).json({ ok: false, reason: "Rasm va nomini kiriting" });
    if (String(x.data).length > 900000) return res.status(400).json({ ok: false, reason: "Rasm juda katta" });
    const id = "u_" + Date.now().toString(36);
    await put("dvPhotos", `aiimg_${bot}_${id}`, { kind: "aiImg", data: String(x.data) }, false);
    return save([...cur, { id, name, url: `/api/ig?aiimg=${encodeURIComponent(bot + "_" + id)}` }]);
  }
  return res.status(400).json({ ok: false });
}
// 📘 Texnik katalog: dvPhotos/aidoc_<bot>_0..N (har biri ≤ 700 KB)
const docCache = {};
async function loadDocs(bot) {
  const c = docCache[bot];
  if (c && Date.now() - c.at < 600000) return c.v;
  const meta = await getOne("dvPhotos", `aidoc_${bot}`).catch(() => null);
  let rows = [];
  for (let i = 0; i < ((meta && meta.parts) || 0); i++) {
    const d = await getOne("dvPhotos", `aidoc_${bot}_${i}`).catch(() => null);
    if (d && Array.isArray(d.rows)) rows = rows.concat(d.rows);
  }
  docCache[bot] = { at: Date.now(), v: rows };
  return rows;
}
async function aiDocAction(bot, x, res) {
  const meta = (await getOne("dvPhotos", `aidoc_${bot}`).catch(() => null)) || {};
  if (x.action === "aiDocDel") {
    for (let i = 0; i < (meta.parts || 0); i++) await put("dvPhotos", `aidoc_${bot}_${i}`, { rows: [] }, false).catch(() => {});
    await put("dvPhotos", `aidoc_${bot}`, { parts: 0, count: 0, at: Date.now() }, false);
    delete docCache[bot];
    return res.status(200).json({ ok: true });
  }
  // Fayl bo'lib-bo'lib keladi: {part, total, text}
  const part = Number(x.part) || 0;
  const total = Math.min(10, Number(x.total) || 1);
  const rows = String(x.text || "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 20).map((l) => l.slice(0, 1600));
  await put("dvPhotos", `aidoc_${bot}_${part}`, { kind: "aiDoc", rows }, false);
  const counts = { ...(meta.counts || {}), [part]: rows.length };
  const count = Object.entries(counts).filter(([k]) => Number(k) < total).reduce((a, [, v]) => a + v, 0);
  await put("dvPhotos", `aidoc_${bot}`, { parts: total, counts, count, note: clip(x.note || "", 200), at: Date.now() }, false);
  delete docCache[bot];
  return res.status(200).json({ ok: true, count });
}
async function loadCatalog(bot) {
  const c = catCache[bot];
  if (c && Date.now() - c.at < 300000) return c.v;
  const d = await getOne("dvPhotos", "aicat_" + bot).catch(() => null);
  const v = d && Array.isArray(d.rows) && d.rows.length ? { rows: d.rows, note: d.note || "" } : null;
  catCache[bot] = { at: Date.now(), v };
  return v;
}
const aiOn = (S) => !!(S.aiOn && hasAi());
// ❓ Savollar: bot bilmagan savollar va menejer javoblari (shablon) — igQuestions
const faqCache = {};
async function loadFaq(bot) {
  const c = faqCache[bot];
  if (c && Date.now() - c.at < 120000) return c.v;
  const v = (await findBy("igQuestions", "bot", bot).catch(() => []))
    .filter((x) => x.answer && x.faq !== false)
    .map((x) => ({ q: x.q, a: x.answer }));
  faqCache[bot] = { at: Date.now(), v };
  return v;
}
async function addQuestion(bot, sid, uname, text, why) {
  const open = (await findBy("igQuestions", "sid", sid).catch(() => [])).find((x) => x.bot === bot && x.status === "new" && x.q === clip(text, 500));
  if (open) return;
  await create("igQuestions", { bot, sid, username: uname || "", q: clip(text, 500), why, status: "new", answer: "", faq: true, at: Date.now() });
}

const HUMAN_PAUSE = 6 * 3600 * 1000; // egasi o'zi yozsa — AI 6 soat jim turadi
const addHist = (convo, r, t) => [...((convo && convo.hist) || []), { r, t: clip(t, 600), at: Date.now() }].slice(-16);

async function aiAnswer(igId, sid, text, convo, S, token, rules) {
  const bot = S.bot;
  const ck = convoKey(bot, sid);
  convo = convo || {};
  if (convo.ownerAt && Date.now() - convo.ownerAt < HUMAN_PAUSE) {
    await put("igConvos", ck, { bot, lastText: clip(text, 300), lastAt: Date.now(), hist: addHist(convo, "u", text) });
    return log("direct", `@${convo.username || sid}: "${clip(text, 80)}" → siz yozishyapsiz, AI jim`, bot);
  }
  if (convo.handoffAt && Date.now() - convo.handoffAt < HUMAN_PAUSE) {
    await put("igConvos", ck, { bot, lastText: clip(text, 300), lastAt: Date.now(), hist: addHist(convo, "u", text) });
    return log("direct", `@${convo.username || sid}: "${clip(text, 80)}" → operator kutilmoqda`, bot);
  }
  const uname = convo.username || (await username(sid, token));
  // Kalit so'z bo'lsa — o'sha mahsulot ma'lumoti AI'ga kontekst bo'ladi (rasmli karta birinchi marta yuboriladi)
  const rule = matchRule(text, rules) || rules.find((r) => r.id && r.id === convo.ruleId);
  if (rule && rule.img && rule.id && convo.ruleId !== rule.id) await sendMsg(igId, { id: sid }, card(rule, false), token).catch(() => {});
  let out;
  try {
    out = await chatReply({ S, convo, text, context: rule ? [rule.product, rule.dm].filter(Boolean).join(": ") : "", catalog: await loadCatalog(bot), photos: await loadPhotos(bot), docs: await loadDocs(bot), faq: await loadFaq(bot) });
  } catch (e) {
    await log("xato", "AI: " + e.message, bot);
    out = null;
  }
  if (!out || !out.reply) {
    // AI ishlamasa — oddiy bot kabi raqam so'raymiz (kuniga 1 marta)
    if (!convo.phone && convo.askedOn !== today()) {
      await sendDm(igId, sid, S.askAgain, token).catch(() => {});
      await put("igConvos", ck, { bot, username: uname, askedOn: today(), asks: (Number(convo.asks) || 0) + 1, lastText: clip(text, 300), lastAt: Date.now() });
    }
    return;
  }
  if (out.photo) await sendMsg(igId, { id: sid }, { attachment: { type: "image", payload: { url: out.photo.url } } }, token).catch((e) => log("xato", "Rasm yuborilmadi: " + e.message, bot));
  await sendDm(igId, sid, out.reply, token).catch((e) => log("xato", "AI javobi yuborilmadi: " + e.message, bot));
  let hist = addHist(convo, "u", text);
  hist = addHist({ hist }, "b", out.reply);
  if (out.askedPhone) hist[hist.length - 1].ask = true;
  await put("igConvos", ck, {
    bot,
    username: uname,
    ...(rule ? { product: rule.product || convo.product || "", ruleId: rule.id || convo.ruleId || "" } : {}),
    hist,
    aiAsks: (Number(convo.aiAsks) || 0) + (out.askedPhone ? 1 : 0),
    ...(out.handoff ? { handoffAt: Date.now() } : {}),
    step: convo.phone ? "done" : "ai",
    lastText: clip(text, 300),
    lastAt: Date.now(),
  });
  if (out.handoff) await addQuestion(bot, sid, uname, text, out.unknown ? "bilmadi" : "operator").catch((e) => log("xato", "Savol saqlanmadi: " + e.message, bot));
  if (out.handoff) {
    const msg = `${out.unknown ? "❓" : "🙋"} <b>@${esc(S.account || "")}</b>: ${esc(uname ? "@" + uname : "mijoz")} ${out.unknown ? "savol berdi, bot bilmadi — /bot → Savollar" : "operator so'rayapti"}\n💬 ${esc(clip(text, 200))}`;
    if (bot === "main") await tg(msg).catch(() => {});
  }
  return log(out.handoff ? "operator" : "ai", `@${uname || sid}: "${clip(text, 80)}" → ${out.photo ? "🖼 " + out.photo.id + " + " : ""}${clip(out.reply, 120)}${out.handoff ? " · 🙋 operator kerak" : ""}`, bot);
}

// Egasi Instagram'dan o'zi yozdi (echo, lekin bot yubormagan) → shu mijoz bilan AI to'xtaydi
async function onEcho(m, S) {
  const msg = m.message || {};
  const cid = String((m.recipient && m.recipient.id) || "");
  const from = String((m.sender && m.sender.id) || "");
  if (!cid || !msg.mid) return;
  if (msg.text && (await getOne("igSeen", outKey(from, cid, msg.text)).catch(() => null))) return; // bot yozgan matn
  if (!msg.text) return; // rasm/karta — bot yuborgan bo'lishi mumkin, e'tibor bermaymiz
  if (await getOne("igSeen", sha("sent:" + msg.mid)).catch(() => null)) return; // bot o'zi yuborgan
  await new Promise((res) => setTimeout(res, 1500)); // yuborish natijasi yozilishini kutamiz
  if (await getOne("igSeen", sha("sent:" + msg.mid)).catch(() => null)) return;
  const ck = convoKey(S.bot, cid);
  const convo = (await getOne("igConvos", ck)) || {};
  if (msg.text && (convo.hist || []).some((h) => h.r === "b" && h.t === clip(msg.text, 600))) return;
  await put("igConvos", ck, { bot: S.bot, ownerAt: Date.now(), hist: msg.text ? addHist(convo, "b", msg.text) : convo.hist || [] });
}

// Mijoz yuborgan rasm yoki video (Direct attachment) — bot uni ko'rishi uchun
const MEDIA_MAX = 15 * 1024 * 1024;
function mediaOf(msg) {
  const a = (Array.isArray(msg.attachments) ? msg.attachments : []).find((x) => x && (x.type === "image" || x.type === "video") && x.payload && x.payload.url);
  return a ? { type: a.type, url: String(a.payload.url) } : null;
}
async function fetchMedia(media) {
  const r = await fetch(media.url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("media " + r.status);
  if (Number(r.headers.get("content-length") || 0) > MEDIA_MAX) return null;
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > MEDIA_MAX) return null;
  const ct = (r.headers.get("content-type") || "").split(";")[0].trim();
  const mime = /^(image|video)\//.test(ct) ? ct : media.type === "video" ? "video/mp4" : "image/jpeg";
  return { buf, mime };
}
// Rasm/videoni AI ko'rib, qisqa tavsif qaytaradi; xato bo'lsa ham suhbat to'xtamaydi
async function describeFor(media, caption, bot) {
  try {
    const got = await fetchMedia(media);
    if (!got) return "fayl juda katta, ko'rib bo'lmadi";
    return (await describeMedia(got.buf, got.mime, caption)) || "tavsif chiqmadi";
  } catch (e) {
    await log("xato", "Media ko'rilmadi: " + e.message, bot);
    return "ko'rib bo'lmadi";
  }
}

async function username(uid, token) {
  try {
    const p = await graph(`${uid}?fields=username,name`, token);
    return p.username || p.name || "";
  } catch (_) {
    return "";
  }
}

// Bir hodisani ikki marta bajarmaslik uchun (Meta ba'zan qayta yuboradi)
async function seen(key) { // key ichida bot nomi bor
  const id = sha(key);
  if (await getOne("igSeen", id)) return true;
  await put("igSeen", id, { at: Date.now() });
  return false;
}

// ---------- izoh ----------
async function onComment(igId, v, S, token, rules) {
  const bot = S.bot;
  const cid = v.id;
  const from = v.from || {};
  const text = v.text || "";
  if (!cid || !from.id || String(from.id) === igId) return; // o'zimizning javoblarimiz
  if (await seen(bot + ":c" + cid)) return;
  const mediaId = (v.media && v.media.id) || "";
  let rule = matchRule(text, rules, mediaId) || (S.replyAll ? { id: "", product: "", dm: S.defaultDm } : null);
  // 🧠 AI yoqilgan, kalit so'z yo'q — izohga AI o'zi javob yozib, Direct'ga yuboradi
  if (!rule && aiOn(S) && String(text).replace(/[^\p{L}\p{N}]/gu, "").length >= 2) {
    try {
      let caption = "";
      if (mediaId) caption = ((await graph(`${mediaId}?fields=caption`, token).catch(() => ({}))) || {}).caption || "";
      const out = await chatReply({ S, convo: (await getOne("igConvos", convoKey(bot, from.id))) || {}, text: `(Instagram postga izoh yozdi): ${text}`, context: caption ? "Mijoz izoh yozgan post matni: " + clip(caption, 600) : "", catalog: await loadCatalog(bot), photos: [], docs: await loadDocs(bot) });
      if (out && out.reply) rule = { id: "", product: "", dm: out.reply, ai: true };
    } catch (e) {
      await log("xato", "AI (izoh): " + e.message, bot);
    }
  }
  if (!rule) return log("komment", `@${from.username || "?"}: "${text}" — kalit so'z topilmadi, javob berilmadi`, bot);

  const ck = convoKey(bot, from.id);
  const convo = (await getOne("igConvos", ck)) || {};
  const errs = [];

  // Qoidaning o'z izoh javoblari bo'lsa — o'shalardan (o'z navbati bilan), bo'lmasa umumiy 15 ta
  const own = Array.isArray(rule.replies) ? rule.replies.filter(Boolean) : [];
  let pub = own.length ? await pickReply(own, `${bot}_${rule.id}`) : await pickReply(S.commentReplies, bot);
  // Izoh yozgan odamni belgilaymiz: "@nikneym lichkezga yozdim"
  if (pub && from.username && S.mention !== false) pub = `@${from.username} ${pub}`;
  if (pub) await replyComment(cid, pub, token).catch((e) => errs.push("izohga javob: " + e.message));

  let dm = rule.dm || S.defaultDm;
  let asked = false;
  const gate = gateFor(rule, convo);
  let sent = false;
  let viaCard = false;
  // Rasm qo'yilgan bo'lsa — avval rasmli karta ("Batafsil ma'lumot" tugmasi bilan).
  // Tugma bosilganda (yoki mijoz biror narsa yozganda) to'liq matn + raqam so'rash yuboriladi.
  if (rule.img && rule.id) {
    await sendMsg(igId, { comment_id: cid }, card(rule, true), token)
      .then(() => (sent = viaCard = true))
      .catch((e) => errs.push("rasmli karta: " + e.message + " — oddiy matn yuborildi"));
  }
  if (!sent) {
    if (gate) {
      dm += gate.text;
    } else if (rule.ai) {
      // AI javobi — raqam so'rashni tizim keyinroq o'zi qiladi
    } else if (convo.phone) dm += "\n\n" + S.known;
    else if (convo.askedOn !== today()) {
      dm += "\n\n" + S.askPhone;
      asked = true;
    }
    sent = true;
    await put("igSeen", outKey(igId, String(from.id), dm), { at: Date.now() }).catch(() => {});
    await privateReply(igId, cid, dm, token).catch((e) => {
      sent = false;
      errs.push("Direct: " + e.message);
    });
  }

  await put("igConvos", ck, {
    bot,
    username: from.username || convo.username || "",
    product: rule.product || convo.product || "",
    ruleId: rule.id || "",
    step: viaCard ? "card" : gate ? (gate.done ? "done" : "ask_info") : convo.phone ? "done" : "ask_phone",
    ...(asked ? { askedOn: today(), asks: (Number(convo.asks) || 0) + 1 } : {}),
    lastText: clip(text, 300),
    lastAt: Date.now(),
    via: "komment",
    ...(aiOn(S) && sent && !viaCard ? { hist: addHist(addHist(convo, "u", `(postga izoh yozdi) ${text}`), "b", dm), aiAsks: (Number(convo.aiAsks) || 0) + (asked ? 1 : 0) } : {}),
  });
  if (rule.id) await patch("igRules", rule.id, { hits: fs.increment(1) }).catch(() => {});
  await log(errs.length ? "xato" : "komment", `@${from.username || "?"}: "${text}" → ${rule.product || "umumiy"}${postsOf(rule).length ? " [📌 post]" : ""}${sent ? (viaCard ? ", rasmli karta yuborildi" : ", Direct yuborildi") : ""}${errs.length ? " · " + errs.join(" · ") : ""}`, bot);
}

// Menejer savolga javob berdi: shablon sifatida saqlanadi, xohlasa mijozga Direct'da yuboriladi
async function qAction(bot, x, res) {
  if (x.action === "qAdd") {
    const q = clip(x.q, 500), a = clip(x.answer, 1500);
    if (!q || !a) return res.status(400).json({ ok: false, reason: "savol va javobni yozing" });
    await create("igQuestions", { bot, sid: "", username: "", q, answer: a, status: "answered", faq: true, at: Date.now(), answeredAt: Date.now(), manual: true });
    delete faqCache[bot];
    return res.status(200).json({ ok: true });
  }
  const d = await getOne("igQuestions", String(x.id || ""));
  if (!d || d.bot !== bot) return res.status(404).json({ ok: false, reason: "savol topilmadi" });
  if (x.action === "qDel") {
    const { del } = require("./_crm");
    await del("igQuestions", d.id);
    delete faqCache[bot];
    return res.status(200).json({ ok: true });
  }
  const answer = clip(x.answer, 1500);
  if (!answer) return res.status(400).json({ ok: false, reason: "javobni yozing" });
  let sent = "";
  if (x.send && d.sid) {
    try {
      const token = await getToken(bot);
      const t = (await getOne("crmSettings", docOf("igtoken", bot))) || {};
      const igId = t.userId || (await whichAccount(token)).id;
      await sendDm(igId, d.sid, answer, token);
      const ck = convoKey(bot, d.sid);
      const convo = (await getOne("igConvos", ck)) || {};
      await put("igConvos", ck, { bot, hist: addHist(convo, "b", answer), handoffAt: 0, lastAt: Date.now() });
      sent = "ok";
    } catch (e) {
      sent = e.message;
    }
  }
  await patch("igQuestions", d.id, { q: clip(x.q || d.q, 500), answer, status: "answered", faq: x.faq !== false, answeredAt: Date.now() });
  delete faqCache[bot];
  await log("sozlama", `❓ Savolga javob: "${clip(d.q, 60)}"${sent === "ok" ? " → mijozga yuborildi" : sent ? " · yuborilmadi: " + sent : ""}`, bot).catch(() => {});
  return res.status(200).json({ ok: true, sent });
}

// ---------- Direct menyusi (Ice breakers) ----------
// Mijoz birinchi marta Direct ochganda 4 tagacha tayyor savol-tugma. Bosilsa postback "IB:<n>" keladi.
const iceList = (S) => (Array.isArray(S.iceBreakers) ? S.iceBreakers : []).filter((x) => x && String(x.question || "").trim()).slice(0, 4);
async function pushIce(bot) {
  const S = await settings(bot);
  const t = (await getOne("crmSettings", docOf("igtoken", bot))) || {};
  const token = t.token || (bot === "main" ? process.env.IG_ACCESS_TOKEN || "" : "");
  if (!token) throw new Error("avval Instagram'ni ulang");
  const id = isIgToken(token) ? "me" : t.userId || (await whichAccount(token)).id;
  const items = iceList(S);
  if (!items.length) {
    await graph(`${id}/messenger_profile?platform=instagram`, token, { method: "DELETE", json: { fields: ["ice_breakers"] } });
    return 0;
  }
  const call_to_actions = items.map((x, i) => ({ question: clip(x.question, 80), payload: "IB:" + i }));
  await graph(`${id}/messenger_profile?platform=instagram`, token, { method: "POST", json: { platform: "instagram", ice_breakers: [{ call_to_actions, locale: "default" }] } });
  return items.length;
}

// Menyu tugmasi bosildi: bog'langan qoidaning kartasi + xabari, yoki o'z javobi; keyin raqam so'rash
async function onIce(igId, sid, idx, pb, S, token, rules) {
  const bot = S.bot;
  const item = iceList(S)[idx];
  if (!item) return;
  const ck = convoKey(bot, sid);
  const convo = (await getOne("igConvos", ck)) || {};
  if (!convo.username) convo.username = await username(sid, token);
  const rule = item.ruleId ? rules.find((r) => r.id === item.ruleId) : null;
  const why = `menyudan "${item.question}" ni tanladi`;
  if (rule) {
    await put("igConvos", ck, { bot, username: convo.username || "", product: rule.product || "", ruleId: rule.id, via: "menyu", lastText: clip(item.question, 300) });
    if (rule.img) await sendMsg(igId, { id: sid }, card(rule, false), token).catch((e) => log("xato", "Rasmli karta: " + e.message, bot));
    await patch("igRules", rule.id, { hits: fs.increment(1) }).catch(() => {});
    return sendDetails(igId, sid, convo, rule, S, token, why);
  }
  const ask = !convo.phone && convo.askedOn !== today();
  const text = (String(item.answer || "").trim() || S.defaultDm) + (convo.phone ? "\n\n" + S.known : ask ? "\n\n" + S.askPhone : "");
  await sendDm(igId, sid, text, token).catch((e) => log("xato", "Menyu javobi: " + e.message, bot));
  await put("igConvos", ck, {
    bot,
    username: convo.username || "",
    product: clip(item.question, 80),
    step: convo.phone ? "done" : "ask_phone",
    ...(ask ? { askedOn: today(), asks: (Number(convo.asks) || 0) + 1 } : {}),
    lastText: clip(item.question, 300),
    lastAt: Date.now(),
    via: "menyu",
  });
  return log("direct", `@${convo.username || sid}: ${why}`, bot);
}

// ---------- Gate: video faqat ism, telefon va shahar yozgandan keyin ----------
const GATE_ASK = "Videoni olish uchun ism, telefon raqam va manzilingizni bitta xabarda yozing. Masalan: Ali, 90 123 45 67, Margʻilon, Navoiy 12";
const GATE_AGAIN = "Iltimos, ism, telefon raqam va manzilni bitta xabarda yozing. Masalan: Ali, 90 123 45 67, Margʻilon, Navoiy 12";

// Jadvalga qator qo'shish (Apps Script veb-ilovasi). Sozlanmagan bo'lsa jim o'tadi.
async function sheetSave(row, bot) {
  const url = process.env.IG_SHEET_URL, token = process.env.IG_SHEET_TOKEN;
  if (!url || !token) return;
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, row }), redirect: "follow" });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error("jadval javobi: " + (j.error || r.status));
}

// Gate yoqilgan qoida: ma'lumot bor bo'lsa to'g'ridan-to'g'ri havola, yo'q bo'lsa so'rash matni
function gateFor(rule, convo) {
  if (!(rule && rule.gate && rule.videoUrl)) return null;
  if (convo && convo.phone && convo.name && convo.address) return { done: true, text: "\n\n" + rule.videoUrl };
  return { done: false, text: "\n\n" + GATE_ASK };
}

// Mijoz ism/telefon/shahar yozdi: saqlaydi va videoni yuboradi. Qayta so'ramaydi.
// Lid qayerdan kelgani: manba (YouTube, Mexanizm…) + qoida (kalit so'z · mahsulot)
function leadTag(rule) {
  const r = rule && rule.id ? rule : null;
  const kw = r ? clip(r.keywords || "", 120).split(",").map((x) => x.trim()).filter((x) => x && x !== "*").join(", ") : "";
  return {
    src: r ? clip(r.src || "", 60) : "",
    ruleId: r ? r.id : "",
    ruleName: r ? (kw || "har qanday izoh") + (r.product ? " · " + clip(r.product, 80) : "") : "Noma'lum qoida",
  };
}

async function gateReply(igId, sid, text, convo, ck, S, token, rules, bot) {
  const phone = findPhone(text);
  const rest = text.replace(/\+?\d[\d\s\-()]{6,}\d/g, " ").replace(/\s+/g, " ").trim();
  const parts = rest.split(/[,;\n]+/).map((x) => x.trim()).filter(Boolean);
  let name = "", address = "";
  if (parts.length >= 2) { name = parts[0]; address = parts.slice(1).join(", "); }
  else if (parts.length === 1) { const w = parts[0].split(" "); name = w[0]; address = w.slice(1).join(" "); }
  if (!phone || name.length < 2 || address.length < 5) {
    await sendDm(igId, sid, GATE_AGAIN, token).catch((e) => log("xato", "Gate qayta so'rash: " + e.message, bot));
    return true;
  }
  const rule = rules.find((r) => r.id === convo.ruleId);
  const uname = convo.username || "";
  const product = convo.product || (rule && rule.product) || "";
  const tag = leadTag(rule);
  if (bot !== "main") {
    await create("igLeads", { bot, phone, username: uname, name, address, product, ...tag, note: clip(convo.lastText || text, 300), status: "Yangi", day: today(), at: Date.now() });
  } else {
    const r = await addLead({ name, phone, interest: product, source: "Instagram", instagram: uname, account: S.account, note: `Instagram bot · manzil: ${address} · ${tag.src || "manba yo'q"}: ${tag.ruleName}` });
    await tg(`🤖 <b>@${esc(S.account)} bot</b> ma'lumot oldi: ${esc(name)} ${esc(phone)} · ${esc(address)}${product ? "\n🛏 " + esc(product) : ""}\n📺 ${esc(tag.src || "manba yo'q")} · ${esc(tag.ruleName)}${r.repeat ? "\n🔁 qayta murojaat" : ""}`).catch(() => {});
  }
  await sheetSave({ sana: new Date().toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" }), ism: name, telefon: phone, manzil: address, instagram: uname ? "@" + uname : "", mahsulot: product, bot: bot === "main" ? "FURNIPART" : bot }, bot).catch((e) => log("xato", "Jadval: " + e.message, bot));
  await put("igConvos", ck, { bot, username: uname, phone, name, address, step: "done", lastText: clip(text, 300), lastAt: Date.now() });
  const link = rule && rule.videoUrl ? rule.videoUrl : "";
  await sendDm(igId, sid, `Rahmat, ${name}! ${link ? "Videoni shu yerda ko'ring: " + link : "Tez orada aloqaga chiqamiz."}`, token).catch((e) => log("xato", "Gate havola: " + e.message, bot));
  return true;
}

// ---------- Direct ----------
// Karta tugmasi bosildi yoki mijoz kartadan keyin yozdi — to'liq matn + raqam so'rash
async function sendDetails(igId, sid, convo, rule, S, token, why) {
  const bot = S.bot;
  const ask = !convo.phone && convo.askedOn !== today();
  const gate = gateFor(rule, convo);
  const text = (rule.dm || S.defaultDm) + (gate ? gate.text : convo.phone ? "\n\n" + S.known : ask ? "\n\n" + S.askPhone : "");
  await sendDm(igId, sid, text, token).catch((e) => log("xato", "Batafsil xabar: " + e.message, bot));
  await put("igConvos", convoKey(bot, sid), {
    bot,
    step: gate ? (gate.done ? "done" : "ask_info") : convo.phone ? "done" : "ask_phone",
    ...(ask ? { askedOn: today(), asks: (Number(convo.asks) || 0) + 1 } : {}),
    lastAt: Date.now(),
  });
  return log("direct", `@${convo.username || sid}: ${why} → ${rule.product || "umumiy"} ma'lumoti yuborildi`, bot);
}

async function onMessage(igId, m, S, token, rules) {
  const bot = S.bot;
  const sid = String((m.sender && m.sender.id) || "");
  const msg = m.message || {};
  const pb = m.postback;
  if (msg.is_echo) return aiOn(S) ? onEcho(m, S) : undefined;
  if (!sid || sid === igId || msg.is_deleted) return;

  if (pb) {
    if (pb.mid && (await seen(bot + ":p" + pb.mid))) return;
    const ib = /^IB:(\d)$/.exec(String(pb.payload || ""));
    if (ib) return onIce(igId, sid, Number(ib[1]), pb, S, token, rules);
    const id = String(pb.payload || "").replace(/^INFO:/, "");
    const convo = (await getOne("igConvos", convoKey(bot, sid))) || {};
    const rule = rules.find((r) => r.id === id) || rules.find((r) => r.id === convo.ruleId);
    if (!rule) return;
    if (!convo.username) convo.username = await username(sid, token);
    await put("igConvos", convoKey(bot, sid), { bot, username: convo.username || "", product: rule.product || convo.product || "", ruleId: rule.id });
    return sendDetails(igId, sid, convo, rule, S, token, `"${pb.title || "Batafsil"}" tugmasini bosdi`);
  }

  const text = msg.text || "";
  const media = mediaOf(msg);
  if (!text && !media) return;
  if (msg.mid && (await seen(bot + ":m" + msg.mid))) return;

  const ck = convoKey(bot, sid);
  const convo = await getOne("igConvos", ck);
  if (convo && convo.step === "ask_info") {
    if (await gateReply(igId, sid, text, convo, ck, S, token, rules, bot)) return;
  }
  const phone = findPhone(text);

  if (phone) {
    if (convo && convo.phone === phone) return;
    const uname = (convo && convo.username) || (await username(sid, token));
    const product = (convo && convo.product) || (matchRule(text, rules) || {}).product || "";
    const tag = leadTag(rules.find((r) => r.id && r.id === (convo && convo.ruleId)) || matchRule(text, rules));
    if (bot !== "main") {
      // Mijoz boti: lid faqat o'sha panelda (FURNIPART CRM'iga tushmaydi)
      const old = (await findBy("igLeads", "phone", phone).catch(() => [])).find((l) => l.bot === bot);
      if (old) await patch("igLeads", old.id, { status: "Yangi", note: clip(`${old.note || ""} · ${today()}: qayta murojaat`, 500) });
      else await create("igLeads", { bot, phone, username: uname, product, ...tag, note: clip(convo && convo.lastText ? convo.lastText : text, 300), status: "Yangi", day: today(), at: Date.now() });
      await sendDm(igId, sid, S.thanks, token).catch((e) => log("xato", "Rahmat xabari: " + e.message, bot));
      await put("igConvos", ck, { bot, username: uname, phone, step: "done", lastText: clip(text, 300), lastAt: Date.now() });
      return log("lid", `${uname ? "@" + uname : sid}: ${phone}${product ? " · " + product : ""}${old ? " (qayta)" : ""}`, bot);
    }
    const r = await addLead({
      name: uname ? "@" + uname : "",
      phone,
      interest: product,
      source: "Instagram",
      instagram: uname,
      account: S.account,
      note: `Instagram bot${convo && convo.lastText ? ": " + clip(convo.lastText, 150) : ""} · ${tag.src || "manba yo'q"}: ${tag.ruleName}`,
    });
    await sendDm(igId, sid, S.thanks, token).catch((e) => log("xato", "Rahmat xabari: " + e.message, bot));
    await put("igConvos", ck, { bot, username: uname, phone, step: "done", leadId: r.id || "", lastText: clip(text, 300), lastAt: Date.now() });
    await tg(`🤖 <b>@${esc(S.account)} bot</b> raqam oldi: ${esc(uname ? "@" + uname : "mijoz")} ${esc(phone)}${product ? "\n🛏 " + esc(product) : ""}\n📺 ${esc(tag.src || "manba yo'q")} · ${esc(tag.ruleName)}${r.repeat ? "\n🔁 qayta murojaat" : ""}${r.operator ? "\n👤 " + esc(r.operator) : ""}`).catch(() => {});
    return log("lid", `${uname ? "@" + uname : sid}: ${phone}${product ? " · " + product : ""} → CRM${r.operator ? " (" + r.operator + ")" : ""}`, bot);
  }

  // 📷 Rasm/video: AI yoqilgan bo'lsa ko'rib, tavsifini suhbatga qo'shamiz
  if (media) {
    if (!aiOn(S)) {
      await log("direct", `@${(convo && convo.username) || sid}: ${media.type === "video" ? "video" : "rasm"} yubordi (AI o'chiq)`, bot);
      if (!text) return;
    } else {
      const desc = await describeFor(media, text, bot);
      const label = media.type === "video" ? "video" : "rasm";
      return aiAnswer(igId, sid, `[Mijoz ${label} yubordi: ${desc}]${text ? " " + text : ""}`, convo, S, token, rules);
    }
  }

  // 🧠 AI yoqilgan — mijoz bilan o'zi gaplashadi
  if (aiOn(S)) return aiAnswer(igId, sid, text, convo, S, token, rules);

  // Karta yuborilgan, mijoz tugmani bosmay yozdi — to'liq ma'lumotni yuboramiz
  if (convo && convo.step === "card") {
    const rule = rules.find((r) => r.id === convo.ruleId);
    await put("igConvos", ck, { lastText: clip(text, 300) });
    if (rule) return sendDetails(igId, sid, convo, rule, S, token, `"${text}" deb yozdi`);
  }

  // Raqam kutilyapti, lekin kelmadi — kuniga ko'pi bilan 1 marta, jami 2 martagacha qayta so'raymiz
  if (convo && convo.step === "ask_phone") {
    const can = convo.askedOn !== today() && (Number(convo.asks) || 0) < 2;
    if (can) await sendDm(igId, sid, S.askAgain, token).catch((e) => log("xato", "Qayta so'rash: " + e.message, bot));
    await put("igConvos", ck, { lastText: clip(text, 300), lastAt: Date.now(), ...(can ? { askedOn: today(), asks: (Number(convo.asks) || 0) + 1 } : {}) });
    return log("direct", `@${convo.username || sid}: "${text}"${can ? " → raqam qayta so'raldi" : " → operator javob beradi"}`, bot);
  }

  // To'g'ridan-to'g'ri Direct'ga kalit so'z yozdi
  const rule = matchRule(text, rules);
  if (rule && (!(convo && convo.phone) || (rule.gate && rule.videoUrl))) {
    const ask = !(convo && convo.askedOn === today());
    const gate = gateFor(rule, convo || {});
    const dm = (rule.dm || S.defaultDm) + (gate ? gate.text : ask ? "\n\n" + S.askPhone : "");
    if (rule.img && rule.id) await sendMsg(igId, { id: sid }, card(rule, false), token).catch((e) => log("xato", "Rasmli karta: " + e.message, bot));
    await sendDm(igId, sid, dm, token).catch((e) => log("xato", "Direct: " + e.message, bot));
    const uname = (convo && convo.username) || (await username(sid, token));
    await put("igConvos", ck, {
      bot,
      username: uname,
      product: rule.product || "",
      ruleId: rule.id || "",
      step: gate ? (gate.done ? "done" : "ask_info") : "ask_phone",
      ...(ask ? { askedOn: today(), asks: (Number(convo && convo.asks) || 0) + 1 } : {}),
      lastText: clip(text, 300),
      lastAt: Date.now(),
      via: "direct",
    });
    if (rule.id) await patch("igRules", rule.id, { hits: fs.increment(1) }).catch(() => {});
    return log("direct", `@${uname || sid}: "${text}" → ${rule.product || "umumiy"}`, bot);
  }
  if (convo) await put("igConvos", ck, { lastText: clip(text, 300), lastAt: Date.now() });
}

// Qaysi akkaunt qaysi botga tegishli: { igId: botId }
async function botMap() {
  const map = {};
  for (const d of await list("crmSettings")) {
    if (d.id === "igtoken" || String(d.id).startsWith("igtoken_")) {
      const bot = d.id === "igtoken" ? "main" : d.id.slice(8);
      if (d.userId) map[String(d.userId)] = bot;
    }
  }
  return map;
}

async function handle(b, forceBot) {
  const byAcc = {};
  for (const entry of b.entry || []) {
    const igId = String(entry.id || "");
    const ev = (byAcc[igId] = byAcc[igId] || []);
    for (const c of entry.changes || []) if (c.field === "comments" || c.field === "live_comments") ev.push(["c", c.value || {}]);
    for (const m of entry.messaging || []) ev.push(["m", m]);
  }
  const accs = Object.keys(byAcc).filter((k) => byAcc[k].length);
  if (!accs.length) return;
  const map = forceBot ? {} : await botMap();
  let allRules = null;
  for (const igId of accs) {
    const events = byAcc[igId];
    // ?bot= berilgan bo'lsa — o'sha bot; aks holda akkaunt ID bo'yicha; topilmasa — asosiy bot
    const bot = forceBot || map[igId] || "main";
    const S = await settings(bot);
    if (!S.enabled) {
      await log("o'chiq", `Bot o'chiq — ${events.length} ta hodisa e'tiborsiz qoldirildi`, bot);
      continue;
    }
    const token = await getToken(bot);
    if (!token) {
      await log("xato", "Instagram token yo'q — panelda tokenni saqlang", bot);
      continue;
    }
    allRules = allRules || (await list("igRules"));
    const rules = allRules.filter((r) => r.active !== false && ruleBot(r) === bot);
    for (const [t, v] of events) {
      try {
        if (t === "c") await onComment(igId, v, S, token, rules);
        else await onMessage(igId, v, S, token, rules);
      } catch (e) {
        console.error(e);
        await log("xato", e.message, bot);
      }
    }
  }
}

// ---------- admin panel so'rovlari ----------
async function isAdmin(idToken) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: String(idToken || "") }),
  });
  const j = await r.json().catch(() => ({}));
  return !!(j.users && j.users[0] && j.users[0].localId === ADMIN_UID);
}

async function aiCatalogAction(bot, x, res) {
  if (x.action === "aiCatalogDel") {
    await put("dvPhotos", "aicat_" + bot, { rows: [], note: "", at: Date.now() }, false);
    delete catCache[bot];
    return res.status(200).json({ ok: true });
  }
  const rows = String(x.text || "")
    .split(/\r?\n/)
    .map((l) => l.replace(/\t/g, " ¦ ").replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 3 && /\d/.test(l))
    .map((l) => l.slice(0, 400))
    .slice(0, 5000);
  if (!rows.length) return res.status(400).json({ ok: false, reason: "Faylda narxli qator topilmadi" });
  const size = rows.reduce((a, l) => a + l.length, 0);
  if (size > 850000) return res.status(400).json({ ok: false, reason: "Fayl juda katta (850 KB dan oshmasin)" });
  await put("dvPhotos", "aicat_" + bot, { kind: "aiCatalog", bot, rows, note: clip(x.note || "", 200), at: Date.now() }, false);
  delete catCache[bot];
  return res.status(200).json({ ok: true, count: rows.length });
}

// Panel: AI'ni sinab ko'rish (Instagram'ga hech narsa yuborilmaydi)
async function aiTest(bot, x, res) {
  if (!hasAi()) return res.status(200).json({ ok: false, noKey: true, reason: "Vercel'da GEMINI_API_KEY qo'shilmagan" });
  const S = { ...(await settings(bot)), ...(x.prompt !== undefined ? { aiPrompt: String(x.prompt || "") } : {}), ...(x.sales !== undefined ? { aiSales: String(x.sales || "") } : {}) };
  const hist = (Array.isArray(x.hist) ? x.hist : []).slice(-12).map((h) => ({ r: h.r === "b" ? "b" : "u", t: clip(h.t, 600), ask: !!h.asked }));
  try {
    const out = await chatReply({ S, convo: { hist, aiAsks: Number(x.asks) || 0 }, text: clip(x.text, 600), catalog: await loadCatalog(bot), photos: await loadPhotos(bot), docs: await loadDocs(bot), faq: await loadFaq(bot) });
    return res.status(200).json({ ok: true, ...out });
  } catch (e) {
    return res.status(200).json({ ok: false, reason: e.message });
  }
}

async function adminAction(a, res) {
  if (!(await isAdmin(a.idToken))) return res.status(401).json({ ok: false, reason: "admin sifatida qayta kiring" });
  const bot = cleanBot(a.bot);
  const tokDoc = docOf("igtoken", bot);
  if (a.action === "aiTest") return aiTest(bot, a, res);
  if (a.action === "aiStatus") return res.status(200).json({ ok: true, key: hasAi(), catalog: ((await loadCatalog(bot)) || { rows: [] }).rows.length, catNote: ((await loadCatalog(bot)) || {}).note || "", docs: ((await getOne("dvPhotos", "aidoc_" + bot).catch(() => null)) || {}).count || 0 });
  if (a.action === "aiCatalog" || a.action === "aiCatalogDel") return aiCatalogAction(bot, a, res);
  if (/^aiImg/.test(a.action || "")) return aiImgAction(bot, a, res);
  if (a.action === "aiDoc" || a.action === "aiDocDel") return aiDocAction(bot, a, res);

  if (a.action === "saveToken") {
    const token = String(a.token || "").trim();
    if (token.length < 20) return res.status(400).json({ ok: false, reason: "token juda qisqa" });
    // boshqa botlar ulagan akkauntlar — shu bot ularni olmasin
    const map = await botMap();
    const taken = Object.keys(map).filter((id) => map[id] !== bot);
    let me;
    try {
      me = await whichAccount(token, a.want || "", taken);
    } catch (e) {
      return res.status(400).json({ ok: false, reason: "Token ishlamadi: " + e.message });
    }
    if (taken.includes(me.id)) return res.status(400).json({ ok: false, reason: `@${me.username} allaqachon boshqa botga ulangan` });
    const now = new Date().toISOString();
    await put("crmSettings", tokDoc, { token, savedAt: now, refreshedAt: now, username: me.username, userId: me.id, kind: isIgToken(token) ? "instagram" : "unified" }, false);
    // CRM'da lidlar shu akkaunt nomi bilan tushadi
    if (bot !== "main" && me.username) await put("igBots", bot, { account: me.username, username: me.username }).catch(() => {});
    let sub = "ok";
    try {
      await subscribe(me, token);
    } catch (e) {
      sub = e.message;
    }
    await log("sozlama", `Token saqlandi: @${me.username}${sub === "ok" ? ", webhook obunasi yoqildi" : " · obuna xatosi: " + sub}`, bot);
    return res.status(200).json({ ok: true, username: me.username, subscribe: sub });
  }

  if (/^q(Answer|Add|Del)$/.test(a.action || "")) return qAction(bot, a, res);
  if (a.action === "ice") {
    try {
      const n = await pushIce(bot);
      await log("sozlama", n ? `Direct menyusi Instagram'ga yuborildi (${n} ta tugma)` : "Direct menyusi o'chirildi", bot);
      return res.status(200).json({ ok: true, count: n });
    } catch (e) {
      await log("xato", "Direct menyusi: " + e.message, bot).catch(() => {});
      return res.status(400).json({ ok: false, reason: e.message });
    }
  }

  if (a.action === "media") {
    try {
      const t = (await getOne("crmSettings", tokDoc)) || {};
      if (!t.token && bot === "main" && process.env.IG_ACCESS_TOKEN) t.token = process.env.IG_ACCESS_TOKEN;
      if (!t.userId && t.token && !isIgToken(t.token)) t.userId = (await whichAccount(t.token)).id;
      return res.status(200).json({ ok: true, items: await mediaList(t) });
    } catch (e) {
      return res.status(400).json({ ok: false, reason: e.message });
    }
  }

  if (a.action === "refresh") {
    const t = (await getOne("crmSettings", tokDoc)) || {};
    if (!t.token) return res.status(400).json({ ok: false, reason: "avval tokenni saqlang" });
    if (!isIgToken(t.token)) return res.status(200).json({ ok: true, note: "bu token muddatsiz, yangilash shart emas" });
    try {
      await refreshToken(t.token, bot);
      return res.status(200).json({ ok: true });
    } catch (e) {
      return res.status(400).json({ ok: false, reason: e.message });
    }
  }

  // status
  const out = { ok: true, webhook: "https://furnipart-shop.vercel.app/api/ig" };
  const t = (await getOne("crmSettings", tokDoc)) || {};
  out.savedAt = t.refreshedAt || t.savedAt || "";
  const token = t.token || (bot === "main" ? process.env.IG_ACCESS_TOKEN || "" : "");
  if (!token) {
    out.ok = false;
    out.token = "yo'q";
  } else {
    try {
      const me = t.userId ? { id: t.userId, username: t.username } : await whichAccount(token);
      await graph(isIgToken(token) ? "me?fields=user_id" : `${me.id}?fields=username`, token);
      out.token = isIgToken(token) ? "ishlayapti (60 kunlik, o'zi yangilanadi)" : "ishlayapti (muddatsiz)";
      out.username = me.username;
      try {
        const path = `${isIgToken(token) ? "me" : me.id}/subscribed_apps`;
        let f = ((await graph(path, token)).data || [{}])[0]?.subscribed_fields || [];
        if (!f.includes("messaging_postbacks")) {
          await subscribe(me, token).catch(() => {});
          f = ((await graph(path, token).catch(() => ({}))).data || [{}])[0]?.subscribed_fields || f;
        }
        out.subscribed = f.join(", ") || "yo'q";
      } catch (e) {
        out.subscribed = "tekshirib bo'lmadi: " + e.message;
      }
    } catch (e) {
      out.ok = false;
      out.token = "xato: " + e.message;
    }
  }
  return res.status(200).json(out);
}

// Akkauntning so'nggi postlari (panelda post tanlash uchun)
async function mediaList(t) {
  if (!t || !t.token) throw new Error("avval Instagram akkauntni ulang");
  const base = isIgToken(t.token) ? "me" : t.userId;
  const j = await graph(`${base}/media?fields=id,caption,media_type,media_product_type,thumbnail_url,media_url,permalink,timestamp&limit=30`, t.token);
  return (j.data || []).map((m) => ({
    id: String(m.id),
    caption: clip(m.caption || "", 140),
    type: m.media_product_type === "REELS" ? "Reels" : m.media_type === "CAROUSEL_ALBUM" ? "Karusel" : m.media_type === "VIDEO" ? "Video" : "Rasm",
    thumb: m.thumbnail_url || (m.media_type !== "VIDEO" ? m.media_url : "") || "",
    link: m.permalink || "",
    at: m.timestamp || "",
  }));
}

// ---------- /igbot paneli (mijoz botlari) ----------
async function uidOf(idToken) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: String(idToken || "") }),
  });
  const j = await r.json().catch(() => ({}));
  const u = (j.users && j.users[0]) || {};
  return c_email.set(u.localId, u.email || ""), u.localId || "";
}
const c_email = new Map();

// Saytdan o'zi ro'yxatdan o'tish: 10 kunlik sinov paneli + boshlang'ich kalit so'z
async function signup(uid, c, res) {
  if (await getOne("igBots", uid)) return res.status(200).json({ ok: true, existed: true });
  const name = clip(String(c.name || "").trim(), 80);
  const phone = String(c.phone || "").replace(/[^\d+]/g, "");
  const insta = clip(String(c.instagram || "").trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/.*$/, ""), 40);
  if (name.length < 2) return res.status(400).json({ ok: false, reason: "Ism yoki do'kon nomini yozing" });
  if (phone.replace(/\D/g, "").length < 9) return res.status(400).json({ ok: false, reason: "Telefon raqamni to'liq yozing" });
  const now = new Date();
  const trialUntil = new Date(now.getTime() + TRIAL_DAYS * 864e5).toISOString();
  await put("igBots", uid, {
    ...CLIENT_DEFAULTS,
    name, phone, instagram: insta, email: c_email.get(uid) || "",
    active: true, enabled: false, selfSignup: true,
    trialUntil, createdAt: now.toISOString(),
  }, false);
  await create("igRules", {
    bot: uid, active: true, hits: 0,
    keywords: "narx, narxi, qancha, info, malumot, ma'lumot",
    product: "",
    dm: "Assalomu alaykum! Qiziqishingiz uchun rahmat. Mahsulot haqida batafsil ma'lumot beramiz.",
  }).catch(() => {});
  await log("sozlama", `Panel ochildi — ${TRIAL_DAYS} kunlik sinov`, uid).catch(() => {});
  await tg(`🆕 <b>Komment Bot: yangi sinov</b>\n${esc(name)}\n📞 ${esc(phone)}${insta ? "\n📸 @" + esc(insta) : ""}\n✉️ ${esc(c_email.get(uid) || "")}\n⏳ ${TRIAL_DAYS} kun — ${trialUntil.slice(0, 10)} gacha`).catch(() => {});
  return res.status(200).json({ ok: true, trialUntil });
}

async function clientAction(c, res) {
  const uid = await uidOf(c.idToken);
  if (!uid) return res.status(401).json({ ok: false, reason: "qayta kiring" });
  if (c.action === "signup") return signup(uid, c, res);
  const me = await getOne("igBots", uid);
  if (!me) return res.status(403).json({ ok: false, reason: "sizga bot paneli ochilmagan" });
  if (me.active === false) return res.status(403).json({ ok: false, reason: "panelingiz vaqtincha to'xtatilgan — administratorga murojaat qiling" });
  const tokDoc = docOf("igtoken", uid);
  if (c.action === "aiTest") return aiTest(uid, c, res);
  if (c.action === "aiStatus") return res.status(200).json({ ok: true, key: hasAi(), catalog: ((await loadCatalog(uid)) || { rows: [] }).rows.length, catNote: ((await loadCatalog(uid)) || {}).note || "", docs: ((await getOne("dvPhotos", "aidoc_" + uid).catch(() => null)) || {}).count || 0 });
  if (c.action === "aiCatalog" || c.action === "aiCatalogDel") return aiCatalogAction(uid, c, res);
  if (/^aiImg/.test(c.action || "")) return aiImgAction(uid, c, res);
  if (c.action === "aiDoc" || c.action === "aiDocDel") return aiDocAction(uid, c, res);

  // Instagram bilan kirishdan qaytgan "code" → muddatsiz token
  if (c.action === "connect") {
    const main = (await getOne("crmSettings", "igbot")) || {};
    const secret = process.env.IG_APP_SECRET || main.appSecret;
    if (!secret) return res.status(500).json({ ok: false, reason: "administrator App Secret'ni saqlamagan" });
    const u = `https://graph.facebook.com/v24.0/oauth/access_token?client_id=${APP_ID}&redirect_uri=${encodeURIComponent(PANEL_URL)}&client_secret=${secret}&code=${encodeURIComponent(String(c.code || ""))}`;
    const r = await fetch(u);
    const j = await r.json().catch(() => ({}));
    if (!j.access_token) return res.status(400).json({ ok: false, reason: "Instagram ruxsati olinmadi: " + ((j.error && j.error.message) || r.status) });
    const token = j.access_token;
    const map = await botMap();
    const taken = Object.keys(map).filter((id) => map[id] !== uid);
    let acc;
    try {
      acc = await whichAccount(token, c.want || "", taken);
    } catch (e) {
      return res.status(400).json({ ok: false, reason: e.message });
    }
    if (taken.includes(acc.id)) return res.status(400).json({ ok: false, reason: `@${acc.username} allaqachon boshqa botga ulangan` });
    const now = new Date().toISOString();
    await put("crmSettings", tokDoc, { token, savedAt: now, refreshedAt: now, username: acc.username, userId: acc.id, kind: "unified" }, false);
    await put("igBots", uid, { username: acc.username, account: acc.username, connectedAt: now });
    let sub = "ok";
    await subscribe(acc, token).catch((e) => (sub = e.message));
    await log("sozlama", `@${acc.username} ulandi${sub === "ok" ? "" : " · obuna xatosi: " + sub}`, uid);
    return res.status(200).json({ ok: true, username: acc.username, subscribe: sub });
  }

  // Do'konning O'Z Meta ilovasi: App ID + App Secret + token (App Review kerak emas — ilova uning o'zi uchun)
  if (c.action === "ownApp") {
    const appId = String(c.appId || "").trim();
    const appSecret = String(c.appSecret || "").trim();
    const token = String(c.token || "").trim();
    if (!/^\d{5,25}$/.test(appId)) return res.status(400).json({ ok: false, reason: "App ID faqat raqamlardan iborat bo'ladi (Meta → Настройки приложения → Основное)" });
    if (!/^[a-f0-9]{32}$/i.test(appSecret)) return res.status(400).json({ ok: false, reason: "App Secret 32 belgili bo'ladi (0-9, a-f)" });
    if (token.length < 20) return res.status(400).json({ ok: false, reason: "Token juda qisqa — Meta'da \"Сгенерировать маркер\" ni bosib, to'liq nusxa oling" });
    const map = await botMap();
    const taken = Object.keys(map).filter((id) => map[id] !== uid);
    let acc;
    try {
      acc = await whichAccount(token, "", taken);
    } catch (e) {
      return res.status(400).json({ ok: false, reason: "Token ishlamadi: " + e.message });
    }
    if (taken.includes(acc.id)) return res.status(400).json({ ok: false, reason: `@${acc.username} allaqachon boshqa botga ulangan` });
    const now = new Date().toISOString();
    await put("crmSettings", tokDoc, { token, savedAt: now, refreshedAt: now, username: acc.username, userId: acc.id, kind: isIgToken(token) ? "instagram" : "unified", ownApp: true }, false);
    await put("crmSettings", docOf("igapp", uid), { appId, appSecret, savedAt: now }, false);
    const verifyToken = me.verifyToken || "bot-" + crypto.randomBytes(6).toString("hex");
    await put("igBots", uid, { username: acc.username, account: acc.username, connectedAt: now, ownApp: true, appId, verifyToken });
    let sub = "ok";
    await subscribe(acc, token).catch((e) => (sub = e.message));
    await log("sozlama", `O'z Meta ilovasi (${appId}) orqali @${acc.username} ulandi${sub === "ok" ? "" : " · obuna xatosi: " + sub}`, uid);
    return res.status(200).json({ ok: true, username: acc.username, subscribe: sub, callback: `${SITE}/api/ig?bot=${uid}`, verifyToken });
  }

  if (/^q(Answer|Add|Del)$/.test(c.action || "")) return qAction(uid, c, res);
  if (c.action === "ice") {
    try {
      const n = await pushIce(uid);
      await log("sozlama", n ? `Direct menyusi Instagram'ga yuborildi (${n} ta tugma)` : "Direct menyusi o'chirildi", uid);
      return res.status(200).json({ ok: true, count: n });
    } catch (e) {
      return res.status(400).json({ ok: false, reason: e.message });
    }
  }
  if (c.action === "media") {
    try {
      return res.status(200).json({ ok: true, items: await mediaList(await getOne("crmSettings", tokDoc)) });
    } catch (e) {
      return res.status(400).json({ ok: false, reason: e.message });
    }
  }

  if (c.action === "disconnect") {
    const { del } = require("./_crm");
    await del("crmSettings", tokDoc).catch(() => {});
    await del("crmSettings", docOf("igapp", uid)).catch(() => {});
    await put("igBots", uid, { username: "", enabled: false, ownApp: false });
    await log("sozlama", "Instagram akkaunt uzildi", uid);
    return res.status(200).json({ ok: true });
  }

  // status
  const t = (await getOne("crmSettings", tokDoc)) || {};
  const own = t.ownApp ? { ownApp: true, callback: `${SITE}/api/ig?bot=${uid}`, verifyToken: me.verifyToken || "" } : {};
  const P = planOf(me);
  if (!t.token) return res.status(200).json({ ok: true, connected: false, appId: APP_ID, ...P });
  try {
    const path = isIgToken(t.token) ? "me/subscribed_apps" : `${t.userId}/subscribed_apps`;
    await graph(isIgToken(t.token) ? "me?fields=user_id" : `${t.userId}?fields=username`, t.token);
    let fields = "";
    try {
      fields = (((await graph(path, t.token)).data || [{}])[0]?.subscribed_fields || []).join(", ");
    } catch (_) {}
    return res.status(200).json({ ok: true, connected: true, username: t.username, since: t.savedAt, appId: APP_ID, subscribed: fields, ...own, ...P });
  } catch (e) {
    return res.status(200).json({ ok: true, connected: false, error: e.message, appId: APP_ID, ...own, ...P });
  }
}

// ---------- kirish nuqtasi ----------
module.exports = async (req, res) => {
  const q = req.query || {};

  if (req.method === "GET") {
    // Meta webhook tasdiqlash
    if (q["hub.mode"] === "subscribe") {
      const vb = cleanBot(q.bot);
      let want = process.env.IG_VERIFY_TOKEN || "";
      if (!want) want = (await settings(vb).catch(() => ({}))).verifyToken || "";
      if (want && q["hub.verify_token"] === want) return res.status(200).send(String(q["hub.challenge"] || ""));
      await log("xato", "Webhook tasdiqlanmadi: Verify token mos kelmadi", vb);
      return res.status(403).send("verify token noto'g'ri");
    }
    // Holat tekshiruvi (mijoz ismlari/matnlari ko'rsatilmaydi)
    if (q.diag === "1") {
      const out = [];
      const toks = (await list("crmSettings")).filter((d) => d.id === "igtoken" || String(d.id).startsWith("igtoken_"));
      for (const t of toks) {
        const bot = t.id === "igtoken" ? "main" : t.id.slice(8);
        const S = await settings(bot).catch(() => ({}));
        let logs = [];
        if (bot === "main") logs = (await list("igLog").catch(() => [])).filter((l) => (l.bot || "main") === "main").sort((x, y) => (y.at || 0) - (x.at || 0)).slice(0, 12);
        else logs = (((await getOne("igBotLogs", bot).catch(() => null)) || {}).items || []).slice(0, 12);
        const cat = await getOne("dvPhotos", "aicat_" + bot).catch(() => null);
        out.push({
          bot: bot === "main" ? "main" : bot.slice(0, 6) + "…",
          username: t.username || "",
          kind: t.kind || "",
          token: !!t.token,
          enabled: !!S.enabled,
          aiOn: !!S.aiOn,
          replies: (S.commentReplies || []).length,
          reply1: String((S.commentReplies || [])[0] || "").slice(0, 40),
          aiPrompt: String(S.aiPrompt || "").length,
          catalog: (cat && cat.rows && cat.rows.length) || 0,
          docs: (((await getOne("dvPhotos", "aidoc_" + bot).catch(() => null)) || {}).count) || 0,
          logs: logs.map((l) => ({ at: new Date(l.at || 0).toISOString().slice(5, 16), kind: l.kind, text: ["xato", "o'chiq", "sozlama", "ai", "operator"].includes(l.kind) ? String(l.text || "").replace(/@[\w.]+/g, "@…").slice(0, 160) : "" })),
        });
      }
      const hooks = (((await getOne("dvPhotos", "igdiag").catch(() => null)) || {}).items || []).map((h) => ({ ...h, at: new Date(h.at).toISOString().slice(5, 19) }));
      const ids = Object.fromEntries(toks.map((t) => [String(t.userId || "").slice(-6), t.username]));
      return res.status(200).json({ ok: true, ai: hasAi(), ids, bots: out, hooks });
    }
    if (q.aiimg) {
      const k = String(q.aiimg).replace(/[^A-Za-z0-9_-]/g, "");
      const i = k.lastIndexOf("_u_");
      const d = i > 0 ? await getOne("dvPhotos", `aiimg_${k.slice(0, i)}_${k.slice(i + 1)}`).catch(() => null) : null;
      const m = d && /^data:(image\/[a-z]+);base64,(.+)$/.exec(d.data || "");
      if (!m) return res.status(404).send("rasm yo'q");
      res.setHeader("Content-Type", m[1]);
      res.setHeader("Cache-Control", "public, max-age=86400");
      return res.status(200).send(Buffer.from(m[2], "base64"));
    }
    if (q.img) {
      const r = await getOne("igRules", String(q.img)).catch(() => null);
      const m = r && /^data:(image\/[a-z]+);base64,(.+)$/.exec(r.img || "");
      if (!m) return res.status(404).send("rasm yo'q");
      res.setHeader("Content-Type", m[1]);
      res.setHeader("Cache-Control", "public, max-age=86400");
      return res.status(200).send(Buffer.from(m[2], "base64"));
    }
    return res.status(200).json({ ok: true, bot: "FURNIPART Instagram bot" });
  }
  if (req.method !== "POST") return res.status(405).end();

  const { raw, exact } = await rawBody(req);
  let b = {};
  try {
    b = JSON.parse(raw || "{}");
  } catch (_) {
    return res.status(400).json({ ok: false });
  }

  if (b.admin) return adminAction(b.admin, res).catch((e) => res.status(500).json({ ok: false, reason: e.message }));
  if (b.client) return clientAction(b.client, res).catch((e) => res.status(500).json({ ok: false, reason: e.message }));

  // Meta imzosini tekshirish. ?bot= bo'lsa — o'sha botning App Secret'i,
  // bo'lmasa — saqlangan App Secret'lardan biri mos kelishi kerak (har bot alohida Meta ilovada bo'lishi mumkin)
  const forceBot = q.bot ? cleanBot(q.bot) : "";
  let secrets = [];
  if (process.env.IG_APP_SECRET) secrets.push(process.env.IG_APP_SECRET);
  if (forceBot && forceBot !== "main") secrets.push(((await getOne("crmSettings", docOf("igapp", forceBot)).catch(() => null)) || {}).appSecret);
  if (forceBot) secrets.push((await settings(forceBot).catch(() => ({}))).appSecret);
  else
    secrets.push(((await getOne("crmSettings", "igbot").catch(() => null)) || {}).appSecret);
  secrets = [...new Set(secrets.filter(Boolean))];
  if (secrets.length && !exact) console.warn("ig: asl so'rov matni yo'q — imzo tekshirilmadi");
  if (secrets.length && exact) {
    const got = String(req.headers["x-hub-signature-256"] || "");
    const ok = secrets.some((sec) => {
      const want = "sha256=" + crypto.createHmac("sha256", sec).update(raw, "utf8").digest("hex");
      return got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
    });
    if (!ok) {
      await log("xato", "Meta imzosi mos kelmadi — App Secret to'g'riligini tekshiring", forceBot || "main");
      return res.status(401).json({ ok: false });
    }
  }
  if (b.object !== "instagram") return res.status(200).json({ ok: true, skip: true });

  // Tekshiruv uchun: oxirgi 25 ta webhook qisqacha (kimga, qanday turdagi hodisa) — matnsiz
  try {
    const sum = (b.entry || []).map((e) => ({
      id: String(e.id || "").slice(-6),
      c: (e.changes || []).map((c) => c.field).join(","),
      m: (e.messaging || []).map((m) => (m.message ? (m.message.is_echo ? "echo" : "msg") : m.postback ? "pb" : m.read ? "read" : Object.keys(m).filter((k) => !["sender", "recipient", "timestamp"].includes(k)).join("+"))).join(","),
    }));
    const cur = (await getOne("dvPhotos", "igdiag").catch(() => null)) || {};
    await put("dvPhotos", "igdiag", { items: [{ at: Date.now(), bot: forceBot || "", e: sum }, ...(cur.items || [])].slice(0, 25) }, false);
  } catch (_) {}
  try {
    await handle(b, forceBot);
  } catch (e) {
    console.error(e);
    await log("xato", e.message);
  }
  return res.status(200).send("EVENT_RECEIVED");
};
