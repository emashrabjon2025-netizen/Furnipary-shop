// 🔷 Blum savdo paneli (/blum) — mebelchilar cheklari: kim nima oldi, oylik hisob, Blum chegirma pog'onasi.
// Barcha o'qish/yozish shu server orqali (Firestore qoidalarini yangilash shart emas).
// Ma'lumot "dvPhotos" kolleksiyasida kind maydoni bilan saqlanadi:
//   kind:"blumCheck"  — chek (tovarlar ro'yxati bilan)
//   kind:"blumBuyer"  — mebelchi (ism, telefon)
//   bph_<chekId>      — chek rasmi (data URL)
// Kirish: Authorization: Bearer <Firebase idToken> — admin, matras sotuvchisi yoki operator (faol).
//
//   GET  /api/blum?op=init&ym=2026-12      → mebelchilar + shu oy cheklari + kurs
//   GET  /api/blum?op=buyer&id=..           → mebelchining barcha cheklari
//   GET  /api/blum?op=photo&id=<chekId>     → chek rasmi
//   POST /api/blum {op:"save", check:{..}, photo?:"data:image/jpeg;base64,.."}
//   POST /api/blum {op:"del", id}
//   POST /api/blum {op:"buyer", buyer:{id?,name,phone,note}}  /  {op:"delBuyer", id}
//   POST /api/blum {op:"rate", usd}
//   POST /api/blum {op:"ocr", image:"data:image/jpeg;base64,.."} → GEMINI_API_KEY bo'lsa chekni o'qiydi
const { fs, db, getOne, put, del, idToken, normPhone, clip, today } = require("./_crm");

const API_KEY = "AIzaSyDrbB7ppT6vSccAl1CLMdVhcmzg7Tyj1zU";
const ADMIN_UID = "B3O0Gn3vA3al6kmBZw5porxAEXC3";
const COL = "dvPhotos";

async function uidOf(tok) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ idToken: String(tok || "") }),
  });
  const j = await r.json().catch(() => ({}));
  const u = j.users && j.users[0];
  return u ? { uid: u.localId, email: u.email || "" } : null;
}

async function who(req) {
  const tok = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "") || String((req.query || {}).t || "");
  const u = await uidOf(tok);
  if (!u) return null;
  if (u.uid === ADMIN_UID) return { ...u, name: "Admin", admin: true };
  for (const col of ["crmMatras", "crmOperators"]) {
    const p = await getOne(col, u.uid).catch(() => null);
    if (p && p.active !== false) return { ...u, name: p.name || u.email, admin: false };
  }
  return null;
}

const plain = (v) => (v && typeof v.toDate === "function" ? v.toDate().toISOString() : v);
const docOf = (d) => {
  const o = { id: d.id };
  Object.entries(d.data()).forEach(([k, v]) => (o[k] = plain(v)));
  return o;
};
async function where(...conds) {
  await idToken();
  const q = fs.query(fs.collection(db, COL), ...conds.map(([f, v]) => fs.where(f, "==", v)));
  return (await fs.getDocs(q)).docs.map(docOf);
}
const n = (v) => {
  const x = Number(String(v ?? "").replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(x) ? Math.round(x * 100) / 100 : 0;
};
const newId = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function readJson(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) return Promise.resolve(req.body);
  if (typeof req.body === "string") return Promise.resolve(JSON.parse(req.body || "{}"));
  return new Promise((resolve, reject) => {
    const parts = [];
    req.on("data", (c) => parts.push(c));
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(parts).toString() || "{}"));
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

function cleanItems(items) {
  return (Array.isArray(items) ? items : [])
    .map((i) => {
      const qty = n(i.qty) || 1;
      const price = n(i.price);
      const sum = n(i.sum) || Math.round(qty * price);
      return { name: clip(i.name, 120), qty, unit: clip(i.unit || "dona", 10), price, sum, blum: !!i.blum };
    })
    .filter((i) => i.name || i.sum)
    .slice(0, 200);
}

async function upsertBuyer(b, me) {
  const name = clip(b.name, 80);
  const phone = normPhone(b.phone) || clip(b.phone, 20);
  if (!name && !phone) return null;
  if (b.id) {
    const ex = await getOne(COL, b.id);
    if (ex && ex.kind === "blumBuyer") {
      const upd = { name: name || ex.name, updatedAt: Date.now() };
      if (phone) upd.phone = phone;
      if (b.note !== undefined) upd.note = clip(b.note, 300);
      await put(COL, b.id, upd);
      return { ...ex, ...upd };
    }
  }
  const all = await where(["kind", "blumBuyer"]);
  const key = (s) => String(s || "").toLowerCase().replace(/[^a-zа-яё0-9ўқғҳ]/gi, "");
  const found = (phone && all.find((x) => x.phone && x.phone === phone)) || (name && all.find((x) => key(x.name) === key(name)));
  if (found) {
    if (phone && !found.phone) await put(COL, found.id, { phone });
    return { ...found, phone: found.phone || phone };
  }
  const id = newId("blb_");
  const doc = { kind: "blumBuyer", name, phone, note: clip(b.note, 300), createdAt: Date.now(), updatedAt: Date.now(), by: me.name };
  await put(COL, id, doc, false);
  return { id, ...doc };
}

const OCR_PROMPT = `Bu do'kon cheki (o'zbek/rus, kirill yoki lotin). Faqat JSON qaytar:
{"client":"Мижоз qatoridagi ism","checkNo":"","date":"YYYY-MM-DD","time":"HH:MM","items":[{"name":"Номланиши — chekdagidek, bir qatorga","qty":son,"unit":"шт/м/кг","price":son,"sum":son}],"total":son,"discount":son,"oldDebt":son,"totalDebt":son}
Raqamlardagi bo'shliqlarni olib tashla (35 000 → 35000). Topilmagan maydonni 0 yoki "" qil. Hech qanday izoh yozma.`;

async function ocr(image) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { ok: false, noKey: true };
  const m = String(image || "").match(/^data:(image\/[a-z]+);base64,(.+)$/);
  if (!m) return { ok: false, reason: "rasm yo'q" };
  const models = [process.env.GEMINI_MODEL, "gemini-2.5-flash", "gemini-2.0-flash"].filter(Boolean);
  let last = "";
  for (const model of models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: OCR_PROMPT }, { inline_data: { mime_type: m[1], data: m[2] } }] }],
        generationConfig: { temperature: 0, responseMimeType: "application/json" },
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      last = (j.error && j.error.message) || "Gemini xato " + r.status;
      if (r.status === 404) continue;
      return { ok: false, reason: last };
    }
    const txt = (((j.candidates || [])[0] || {}).content || { parts: [] }).parts.map((p) => p.text || "").join("");
    try {
      const data = JSON.parse(txt.replace(/^```(json)?|```$/g, "").trim());
      return { ok: true, via: model, data: { ...data, items: cleanItems(data.items) } };
    } catch (_) {
      return { ok: false, reason: "javobni o'qib bo'lmadi" };
    }
  }
  return { ok: false, reason: last };
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  try {
    const q = req.query || {};
    if (req.method === "GET" && q.op === "ping") return res.status(200).json({ ok: true, ocr: !!process.env.GEMINI_API_KEY });
    const me = await who(req);
    if (!me) return res.status(401).json({ ok: false, reason: "Kirish huquqi yo'q yoki muddati tugagan — qayta kiring" });

    if (req.method === "GET") {
      if (q.op === "init") {
        const ym = /^\d{4}-\d{2}$/.test(q.ym || "") ? q.ym : today().slice(0, 7);
        const [buyers, checks, set, tgt] = await Promise.all([
          where(["kind", "blumBuyer"]),
          where(["kind", "blumCheck"], ["ym", ym]),
          getOne("crmSettings", "blum").catch(() => null),
          getOne("crmSettings", "target").catch(() => null),
        ]);
        return res.status(200).json({ ok: true, me: { name: me.name, admin: me.admin }, ym, buyers, checks, usd: Number((set && set.usd) || (tgt && tgt.usdRate)) || 12800, ocr: !!process.env.GEMINI_API_KEY });
      }
      if (q.op === "buyer") return res.status(200).json({ ok: true, checks: await where(["kind", "blumCheck"], ["buyerId", String(q.id || "")]) });
      if (q.op === "photo") {
        const p = await getOne(COL, "bph_" + String(q.id || ""));
        return res.status(200).json({ ok: true, photo: (p && p.data) || "" });
      }
      return res.status(400).json({ ok: false, reason: "op?" });
    }

    const b = await readJson(req);
    if (b.op === "ocr") return res.status(200).json(await ocr(b.image));
    if (b.op === "rate") {
      await put("crmSettings", "blum", { usd: n(b.usd), updatedAt: Date.now() });
      return res.status(200).json({ ok: true });
    }
    if (b.op === "buyer") {
      const buyer = await upsertBuyer(b.buyer || {}, me);
      return res.status(200).json({ ok: !!buyer, buyer });
    }
    if (b.op === "delBuyer") {
      if (!me.admin) return res.status(403).json({ ok: false, reason: "Faqat admin o'chira oladi" });
      const used = await where(["kind", "blumCheck"], ["buyerId", String(b.id)]);
      if (used.length) return res.status(400).json({ ok: false, reason: `Bu mebelchida ${used.length} ta chek bor — avval cheklarni o'chiring` });
      await del(COL, String(b.id));
      return res.status(200).json({ ok: true });
    }
    if (b.op === "del") {
      const ex = await getOne(COL, String(b.id));
      if (!ex || ex.kind !== "blumCheck") return res.status(404).json({ ok: false, reason: "topilmadi" });
      if (!me.admin && ex.byUid !== me.uid) return res.status(403).json({ ok: false, reason: "Faqat o'zingiz kiritgan chekni o'chira olasiz" });
      await del(COL, ex.id);
      await del(COL, "bph_" + ex.id).catch(() => {});
      return res.status(200).json({ ok: true });
    }
    if (b.op === "save") {
      const c = b.check || {};
      const items = cleanItems(c.items);
      if (!items.length) return res.status(400).json({ ok: false, reason: "Kamida bitta tovar yozing" });
      const buyer = await upsertBuyer({ id: c.buyerId, name: c.buyerName, phone: c.phone }, me);
      if (!buyer) return res.status(400).json({ ok: false, reason: "Mebelchi ismini yozing" });
      const date = /^\d{4}-\d{2}-\d{2}$/.test(c.date || "") ? c.date : today();
      const total = items.reduce((a, i) => a + i.sum, 0);
      const blumSum = items.filter((i) => i.blum).reduce((a, i) => a + i.sum, 0);
      const id = c.id && String(c.id).startsWith("blc_") ? c.id : newId("blc_");
      const ex = c.id ? await getOne(COL, id) : null;
      const discount = n(c.discount);
      const data = {
        kind: "blumCheck",
        buyerId: buyer.id,
        buyerName: buyer.name,
        phone: buyer.phone || "",
        date,
        ym: date.slice(0, 7),
        time: clip(c.time, 5),
        checkNo: clip(c.checkNo, 30),
        items,
        total,
        blumSum,
        discount,
        payable: Math.max(0, total - discount),
        pay: clip(c.pay, 20),
        note: clip(c.note, 400),
        hasPhoto: !!(b.photo || (ex && ex.hasPhoto)),
        updatedAt: Date.now(),
      };
      if (!ex) Object.assign(data, { createdAt: Date.now(), byUid: me.uid, by: me.name });
      else if (!me.admin && ex.byUid !== me.uid) return res.status(403).json({ ok: false, reason: "Faqat o'zingiz kiritgan chekni o'zgartira olasiz" });
      await put(COL, id, data, !ex ? false : true);
      if (b.photo && String(b.photo).length < 950000) await put(COL, "bph_" + id, { kind: "blumPhoto", data: String(b.photo), at: Date.now() }, false);
      return res.status(200).json({ ok: true, id, buyer, check: { id, ...data } });
    }
    return res.status(400).json({ ok: false, reason: "op?" });
  } catch (e) {
    return res.status(500).json({ ok: false, reason: e.message });
  }
};
