// 🤖 FURNIPART Instagram bot (ChatPlace o'rniga, o'zimizniki)
//
//  Izoh (komment) → izoh ostiga qisqa javob + Direct'ga ma'lumot va raqam so'rash
//  Direct'da raqam keldi → CRM'ga lid (operatorga navbat bilan) + Telegram xabar
//
//  Meta webhook manzili:  https://furnipart-shop.vercel.app/api/ig
//  Sozlamalar, token, kalit so'zlar — admin panel → "🤖 Instagram bot" bo'limi
//  (Firestore: crmSettings/igbot, crmSettings/igtoken, igRules, igConvos, igLog, igSeen)
//
//  Ixtiyoriy Vercel o'zgaruvchilari (panelda yozilgani bo'lmasa ishlatiladi):
//    IG_ACCESS_TOKEN, IG_VERIFY_TOKEN, IG_APP_SECRET

const crypto = require("crypto");
const { addLead, getOne, put, patch, create, list, today, esc, tg, clip, fs } = require("./_crm");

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

// ---------- yordamchilar ----------
const norm = (s) => String(s || "").toLowerCase().replace(/[ʻʼ'`’‘"]/g, "").replace(/\s+/g, " ").trim();
// Izoh ostidagi javoblar: "koloda" usuli — ro'yxatdagi har bir variant bir marta ishlatilmaguncha
// takrorlanmaydi, yangi aylanish oldingi oxirgi javob bilan boshlanmaydi (Instagram spam deb bilmasin)
async function pickReply(list) {
  list = (list || []).map((x) => String(x).trim()).filter(Boolean);
  if (!list.length) return "";
  if (list.length === 1) return list[0];
  const sig = sha(list.join("\n"));
  const st = (await getOne("crmSettings", "igrot").catch(() => null)) || {};
  let deck = st.sig === sig && Array.isArray(st.deck) ? st.deck.filter((i) => i < list.length) : [];
  if (!deck.length) {
    deck = list.map((_, i) => i);
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    if (deck[0] === st.last) deck.push(deck.shift());
  }
  const i = deck.shift();
  await put("crmSettings", "igrot", { sig, deck, last: i }, false).catch(() => {});
  return list[i];
}
const sha = (s) => crypto.createHash("sha1").update(String(s)).digest("hex");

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
function matchRule(text, rules) {
  const t = norm(text);
  let best = null;
  let bestLen = -1;
  for (const r of rules) {
    for (const k of String(r.keywords || "").split(",").map(norm).filter(Boolean)) {
      const len = k === "*" ? 0 : k.length;
      if ((k === "*" || t.includes(k)) && len > bestLen) {
        best = r;
        bestLen = len;
      }
    }
  }
  return best;
}

async function log(kind, text, extra = {}) {
  try {
    await create("igLog", { kind, text: clip(text, 500), at: Date.now(), day: today(), ...extra });
  } catch (e) {
    console.error("igLog", e.message);
  }
}

// Eski standart matnlar bazada qolgan bo'lsa — yangilari ishlatiladi
const OLD_TEXTS = {
  askPhone: "Ma'lumotni sizga yuborishimiz uchun raqamingizni tashlab bering",
  askAgain: ["Raqamingizni yozib yuboring, masalan 90 123 45 67", "To'liq ma'lumot berishimiz uchun telefon raqamingizni yozib qoldiring, masalan 90 123 45 67. Yoki o'zingiz +998 91 125 90 00 raqamiga qo'ng'iroq qilishingiz mumkin"],
};
async function settings() {
  const S = { ...DEFAULTS, ...((await getOne("crmSettings", "igbot")) || {}) };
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
async function refreshToken(token) {
  const r = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error((j.error && j.error.message) || `HTTP ${r.status}`);
  const now = new Date().toISOString();
  await put("crmSettings", "igtoken", { token: j.access_token, refreshedAt: now, expiresAt: new Date(Date.now() + (Number(j.expires_in) || 5184000) * 1000).toISOString() });
  return j.access_token;
}

async function getToken() {
  const t = (await getOne("crmSettings", "igtoken")) || {};
  if (!t.token) return process.env.IG_ACCESS_TOKEN || "";
  const age = Date.now() - Date.parse(t.refreshedAt || t.savedAt || 0);
  if (isIgToken(t.token) && age > 7 * 864e5) {
    try {
      return await refreshToken(t.token);
    } catch (e) {
      await log("xato", "Tokenni yangilab bo'lmadi: " + e.message);
    }
  }
  return t.token;
}

// Token qaysi Instagram akkauntga tegishli: { id, username }
async function whichAccount(token) {
  if (isIgToken(token)) {
    const me = await graph("me?fields=user_id,username", token);
    return { id: String(me.user_id || me.id || ""), username: me.username || "" };
  }
  const j = await graph("me/assigned_instagram_accounts?fields=id,username", token);
  const a = (j.data || [])[0];
  if (!a) throw new Error("tokenga Instagram akkaunt biriktirilmagan (Meta'da Add account → Generate token)");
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
const sendMsg = (igId, recipient, message, token) => graph(`${igId}/messages`, token, { method: "POST", json: { recipient, message } });

const replyComment = (cid, text, token) => graph(`${cid}/replies?message=${encodeURIComponent(text)}`, token, { method: "POST" });
const privateReply = (igId, cid, text, token) => graph(`${igId}/messages`, token, { method: "POST", json: { recipient: { comment_id: cid }, message: { text } } });
const sendDm = (igId, uid, text, token) => graph(`${igId}/messages`, token, { method: "POST", json: { recipient: { id: uid }, message: { text } } });

async function username(uid, token) {
  try {
    const p = await graph(`${uid}?fields=username,name`, token);
    return p.username || p.name || "";
  } catch (_) {
    return "";
  }
}

// Bir hodisani ikki marta bajarmaslik uchun (Meta ba'zan qayta yuboradi)
async function seen(key) {
  const id = sha(key);
  if (await getOne("igSeen", id)) return true;
  await put("igSeen", id, { at: Date.now() });
  return false;
}

// ---------- izoh ----------
async function onComment(igId, v, S, token, rules) {
  const cid = v.id;
  const from = v.from || {};
  const text = v.text || "";
  if (!cid || !from.id || String(from.id) === igId) return; // o'zimizning javoblarimiz
  if (await seen("c" + cid)) return;
  const rule = matchRule(text, rules) || (S.replyAll ? { id: "", product: "", dm: S.defaultDm } : null);
  if (!rule) return log("komment", `@${from.username || "?"}: "${text}" — kalit so'z topilmadi, javob berilmadi`);

  const convo = (await getOne("igConvos", String(from.id))) || {};
  const errs = [];

  const pub = await pickReply(S.commentReplies);
  if (pub) await replyComment(cid, pub, token).catch((e) => errs.push("izohga javob: " + e.message));

  let dm = rule.dm || S.defaultDm;
  let asked = false;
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
    if (convo.phone) dm += "\n\n" + S.known;
    else if (convo.askedOn !== today()) {
      dm += "\n\n" + S.askPhone;
      asked = true;
    }
    sent = true;
    await privateReply(igId, cid, dm, token).catch((e) => {
      sent = false;
      errs.push("Direct: " + e.message);
    });
  }

  await put("igConvos", String(from.id), {
    username: from.username || convo.username || "",
    product: rule.product || convo.product || "",
    ruleId: rule.id || "",
    step: viaCard ? "card" : convo.phone ? "done" : "ask_phone",
    ...(asked ? { askedOn: today(), asks: (Number(convo.asks) || 0) + 1 } : {}),
    lastText: clip(text, 300),
    lastAt: Date.now(),
    via: "komment",
  });
  if (rule.id) await patch("igRules", rule.id, { hits: fs.increment(1) }).catch(() => {});
  await log(errs.length ? "xato" : "komment", `@${from.username || "?"}: "${text}" → ${rule.product || "umumiy"}${sent ? (viaCard ? ", rasmli karta yuborildi" : ", Direct yuborildi") : ""}${errs.length ? " · " + errs.join(" · ") : ""}`);
}

// ---------- Direct ----------
// Karta tugmasi bosildi yoki mijoz kartadan keyin yozdi — to'liq matn + raqam so'rash
async function sendDetails(igId, sid, convo, rule, S, token, why) {
  const ask = !convo.phone && convo.askedOn !== today();
  const text = (rule.dm || S.defaultDm) + (convo.phone ? "\n\n" + S.known : ask ? "\n\n" + S.askPhone : "");
  await sendDm(igId, sid, text, token).catch((e) => log("xato", "Batafsil xabar: " + e.message));
  await put("igConvos", sid, {
    step: convo.phone ? "done" : "ask_phone",
    ...(ask ? { askedOn: today(), asks: (Number(convo.asks) || 0) + 1 } : {}),
    lastAt: Date.now(),
  });
  return log("direct", `@${convo.username || sid}: ${why} → ${rule.product || "umumiy"} ma'lumoti yuborildi`);
}

async function onMessage(igId, m, S, token, rules) {
  const sid = String((m.sender && m.sender.id) || "");
  const msg = m.message || {};
  const pb = m.postback;
  if (!sid || sid === igId || msg.is_echo || msg.is_deleted) return;

  if (pb) {
    if (pb.mid && (await seen("p" + pb.mid))) return;
    const id = String(pb.payload || "").replace(/^INFO:/, "");
    const convo = (await getOne("igConvos", sid)) || {};
    const rule = rules.find((r) => r.id === id) || rules.find((r) => r.id === convo.ruleId);
    if (!rule) return;
    if (!convo.username) convo.username = await username(sid, token);
    await put("igConvos", sid, { username: convo.username || "", product: rule.product || convo.product || "", ruleId: rule.id });
    return sendDetails(igId, sid, convo, rule, S, token, `"${pb.title || "Batafsil"}" tugmasini bosdi`);
  }

  const text = msg.text || "";
  if (!text) return;
  if (msg.mid && (await seen("m" + msg.mid))) return;

  const convo = await getOne("igConvos", sid);
  const phone = findPhone(text);

  if (phone) {
    if (convo && convo.phone === phone) return;
    const uname = (convo && convo.username) || (await username(sid, token));
    const product = (convo && convo.product) || (matchRule(text, rules) || {}).product || "";
    const r = await addLead({
      name: uname ? "@" + uname : "",
      phone,
      interest: product,
      source: "Instagram",
      instagram: uname,
      account: S.account,
      note: `Instagram bot${convo && convo.lastText ? ": " + clip(convo.lastText, 150) : ""}`,
    });
    await sendDm(igId, sid, S.thanks, token).catch((e) => log("xato", "Rahmat xabari: " + e.message));
    await put("igConvos", sid, { username: uname, phone, step: "done", leadId: r.id || "", lastText: clip(text, 300), lastAt: Date.now() });
    await tg(`🤖 <b>Instagram bot</b> raqam oldi: ${esc(uname ? "@" + uname : "mijoz")} ${esc(phone)}${product ? "\n🛏 " + esc(product) : ""}${r.repeat ? "\n🔁 qayta murojaat" : ""}${r.operator ? "\n👤 " + esc(r.operator) : ""}`).catch(() => {});
    return log("lid", `${uname ? "@" + uname : sid}: ${phone}${product ? " · " + product : ""} → CRM${r.operator ? " (" + r.operator + ")" : ""}`);
  }

  // Karta yuborilgan, mijoz tugmani bosmay yozdi — to'liq ma'lumotni yuboramiz
  if (convo && convo.step === "card") {
    const rule = rules.find((r) => r.id === convo.ruleId);
    await put("igConvos", sid, { lastText: clip(text, 300) });
    if (rule) return sendDetails(igId, sid, convo, rule, S, token, `"${text}" deb yozdi`);
  }

  // Raqam kutilyapti, lekin kelmadi — kuniga ko'pi bilan 1 marta, jami 2 martagacha qayta so'raymiz
  if (convo && convo.step === "ask_phone") {
    const can = convo.askedOn !== today() && (Number(convo.asks) || 0) < 2;
    if (can) await sendDm(igId, sid, S.askAgain, token).catch((e) => log("xato", "Qayta so'rash: " + e.message));
    await put("igConvos", sid, { lastText: clip(text, 300), lastAt: Date.now(), ...(can ? { askedOn: today(), asks: (Number(convo.asks) || 0) + 1 } : {}) });
    return log("direct", `@${convo.username || sid}: "${text}"${can ? " → raqam qayta so'raldi" : " → operator javob beradi"}`);
  }

  // To'g'ridan-to'g'ri Direct'ga kalit so'z yozdi
  const rule = matchRule(text, rules);
  if (rule && !(convo && convo.phone)) {
    const ask = !(convo && convo.askedOn === today());
    const dm = (rule.dm || S.defaultDm) + (ask ? "\n\n" + S.askPhone : "");
    if (rule.img && rule.id) await sendMsg(igId, { id: sid }, card(rule, false), token).catch((e) => log("xato", "Rasmli karta: " + e.message));
    await sendDm(igId, sid, dm, token).catch((e) => log("xato", "Direct: " + e.message));
    const uname = (convo && convo.username) || (await username(sid, token));
    await put("igConvos", sid, {
      username: uname,
      product: rule.product || "",
      ruleId: rule.id || "",
      step: "ask_phone",
      ...(ask ? { askedOn: today(), asks: (Number(convo && convo.asks) || 0) + 1 } : {}),
      lastText: clip(text, 300),
      lastAt: Date.now(),
      via: "direct",
    });
    if (rule.id) await patch("igRules", rule.id, { hits: fs.increment(1) }).catch(() => {});
    return log("direct", `@${uname || sid}: "${text}" → ${rule.product || "umumiy"}`);
  }
  if (convo) await put("igConvos", sid, { lastText: clip(text, 300), lastAt: Date.now() });
}

async function handle(b) {
  const S = await settings();
  const events = [];
  for (const entry of b.entry || []) {
    const igId = String(entry.id || "");
    for (const c of entry.changes || []) if (c.field === "comments" || c.field === "live_comments") events.push(["c", igId, c.value || {}]);
    for (const m of entry.messaging || []) events.push(["m", igId, m]);
  }
  if (!events.length) return;
  if (!S.enabled) return log("o'chiq", `Bot o'chiq — ${events.length} ta hodisa e'tiborsiz qoldirildi`);
  const token = await getToken();
  if (!token) return log("xato", "Instagram token yo'q — panelda tokenni saqlang");
  const rules = (await list("igRules")).filter((r) => r.active !== false);
  for (const [t, igId, v] of events) {
    try {
      if (t === "c") await onComment(igId, v, S, token, rules);
      else await onMessage(igId, v, S, token, rules);
    } catch (e) {
      console.error(e);
      await log("xato", e.message);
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

async function adminAction(a, res) {
  if (!(await isAdmin(a.idToken))) return res.status(401).json({ ok: false, reason: "admin sifatida qayta kiring" });

  if (a.action === "saveToken") {
    const token = String(a.token || "").trim();
    if (token.length < 20) return res.status(400).json({ ok: false, reason: "token juda qisqa" });
    let me;
    try {
      me = await whichAccount(token);
    } catch (e) {
      return res.status(400).json({ ok: false, reason: "Token ishlamadi: " + e.message });
    }
    const now = new Date().toISOString();
    await put("crmSettings", "igtoken", { token, savedAt: now, refreshedAt: now, username: me.username, userId: me.id, kind: isIgToken(token) ? "instagram" : "unified" }, false);
    let sub = "ok";
    try {
      await subscribe(me, token);
    } catch (e) {
      sub = e.message;
    }
    await log("sozlama", `Token saqlandi: @${me.username}${sub === "ok" ? ", webhook obunasi yoqildi" : " · obuna xatosi: " + sub}`);
    return res.status(200).json({ ok: true, username: me.username, subscribe: sub });
  }

  if (a.action === "refresh") {
    const t = (await getOne("crmSettings", "igtoken")) || {};
    if (!t.token) return res.status(400).json({ ok: false, reason: "avval tokenni saqlang" });
    if (!isIgToken(t.token)) return res.status(200).json({ ok: true, note: "bu token muddatsiz, yangilash shart emas" });
    try {
      await refreshToken(t.token);
      return res.status(200).json({ ok: true });
    } catch (e) {
      return res.status(400).json({ ok: false, reason: e.message });
    }
  }

  // status
  const out = { ok: true, webhook: "https://furnipart-shop.vercel.app/api/ig" };
  const t = (await getOne("crmSettings", "igtoken")) || {};
  out.savedAt = t.refreshedAt || t.savedAt || "";
  const token = t.token || process.env.IG_ACCESS_TOKEN || "";
  if (!token) {
    out.ok = false;
    out.token = "yo'q";
  } else {
    try {
      const me = await whichAccount(token);
      out.token = isIgToken(token) ? "ishlayapti (60 kunlik, o'zi yangilanadi)" : "ishlayapti (muddatsiz)";
      out.username = me.username;
      try {
        const s = await graph(`${isIgToken(token) ? "me" : me.id}/subscribed_apps`, token);
        let f = (s.data && s.data[0] && s.data[0].subscribed_fields) || [];
        if (!f.includes("messaging_postbacks")) {
          await subscribe(me, token).catch(() => {});
          f = ((await graph(`${isIgToken(token) ? "me" : me.id}/subscribed_apps`, token).catch(() => ({}))).data || [{}])[0].subscribed_fields || f;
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

// ---------- kirish nuqtasi ----------
module.exports = async (req, res) => {
  const q = req.query || {};

  if (req.method === "GET") {
    // Meta webhook tasdiqlash
    if (q["hub.mode"] === "subscribe") {
      let want = process.env.IG_VERIFY_TOKEN || "";
      if (!want) want = (await settings().catch(() => ({}))).verifyToken || "";
      if (want && q["hub.verify_token"] === want) return res.status(200).send(String(q["hub.challenge"] || ""));
      await log("xato", "Webhook tasdiqlanmadi: Verify token mos kelmadi");
      return res.status(403).send("verify token noto'g'ri");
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

  // Meta imzosini tekshirish (App Secret saqlangan bo'lsa)
  const S = await settings().catch(() => DEFAULTS);
  const secret = process.env.IG_APP_SECRET || S.appSecret || "";
  if (secret && !exact) console.warn("ig: asl so'rov matni yo'q — imzo tekshirilmadi");
  if (secret && exact) {
    const got = String(req.headers["x-hub-signature-256"] || "");
    const want = "sha256=" + crypto.createHmac("sha256", secret).update(raw, "utf8").digest("hex");
    const ok = got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
    if (!ok) {
      await log("xato", "Meta imzosi mos kelmadi — App Secret to'g'riligini tekshiring");
      return res.status(401).json({ ok: false });
    }
  }
  if (b.object !== "instagram") return res.status(200).json({ ok: true, skip: true });

  try {
    await handle(b);
  } catch (e) {
    console.error(e);
    await log("xato", e.message);
  }
  return res.status(200).send("EVENT_RECEIVED");
};
