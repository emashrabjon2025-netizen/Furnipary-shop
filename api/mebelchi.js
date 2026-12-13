// 📇 Mebelchilar bazasi (/mebelchilar) — mebelchilarning ism va telefoni, bilimga qiziqishi.
// Ma'lumot "mebelchiBase" kolleksiyasida. Blum paneli bilan aralashmaydi.
// Kirish: Authorization: Bearer <Firebase idToken> — admin yoki faol operator/matras sotuvchisi.
//
//   GET  /api/mebelchi?op=list                       → hamma yozuvlar
//   POST /api/mebelchi {op:"save", item:{id?,name,phone,interest,note}}
//   POST /api/mebelchi {op:"del", id}
const { getOne, list, create, patch, del, normPhone, clip, today, idToken } = require("./_crm");

const API_KEY = "AIzaSyDrbB7ppT6vSccAl1CLMdVhcmzg7Tyj1zU";
const ADMIN_UID = "B3O0Gn3vA3al6kmBZw5porxAEXC3";
const COL = "mebelchiBase";
const INTEREST = ["ha", "yoq", "noma'lum"];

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
  const tok = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const u = await uidOf(tok);
  if (!u) return null;
  if (u.uid === ADMIN_UID) return { ...u, name: "Admin" };
  for (const col of ["crmMatras", "crmOperators"]) {
    const p = await getOne(col, u.uid).catch(() => null);
    if (p && p.active !== false) return { ...u, name: p.name || u.email };
  }
  return null;
}

const plain = (v) => (v && typeof v.toDate === "function" ? v.toDate().toISOString() : v);
const clean = (x) => {
  const o = {};
  Object.entries(x || {}).forEach(([k, v]) => (o[k] = plain(v)));
  return o;
};

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const me = await who(req).catch(() => null);
  if (!me) return res.status(401).json({ ok: false, reason: "Kirish yo'q" });
  const q = req.query || {};
  const b = req.method === "POST" ? req.body || {} : {};
  try {
    if (req.method === "GET" && q.op === "list") {
      await idToken();
      const rows = (await list(COL)).map((d) => ({ id: d.id, ...clean(d) })).sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
      return res.status(200).json({ ok: true, rows, admin: me.name === "Admin" });
    }
    if (req.method !== "POST") return res.status(405).json({ ok: false, reason: "Noto'g'ri so'rov" });

    if (b.op === "save") {
      const it = b.item || {};
      const name = clip(it.name, 80);
      const phone = normPhone(it.phone);
      if (!name) return res.status(400).json({ ok: false, reason: "Ismini kiriting" });
      if (!phone) return res.status(400).json({ ok: false, reason: "Telefon noto'g'ri (masalan 90 123 45 67)" });
      const interest = INTEREST.includes(it.interest) ? it.interest : "noma'lum";
      const note = clip(it.note, 300);
      const rows = await list(COL);
      const dup = rows.find((r) => r.phone === phone && r.id !== it.id);
      if (dup) return res.status(400).json({ ok: false, reason: `Bu raqam bazada bor: ${dup.name || ""}` });
      if (it.id) {
        await patch(COL, String(it.id), { name, phone, interest, note });
        return res.status(200).json({ ok: true, id: String(it.id) });
      }
      const id = await create(COL, { name, phone, interest, note, day: today(), at: new Date().toISOString(), addedBy: me.name });
      return res.status(200).json({ ok: true, id });
    }
    if (b.op === "del") {
      if (!b.id) return res.status(400).json({ ok: false, reason: "ID yo'q" });
      await del(COL, String(b.id));
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ ok: false, reason: "Noma'lum amal" });
  } catch (e) {
    return res.status(500).json({ ok: false, reason: e.message || "Server xatosi" });
  }
};
