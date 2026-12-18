// 🛒 Buyurtma: narxlar FAQAT serverda hisoblanadi. Brauzerdagi narx ishonchli emas (DevTools orqali o'zgartirilishi mumkin).
// Mijoz faqat mahsulot ID va miqdorini yuboradi; narx bazadagi (products) yoki katalogdagi narxdan olinadi.
//   POST /api/order {name, phone, address, comment, items:[{id, qty}]} → {ok, id, total, items}
const { list, create, body, clip, normPhone } = require("./_crm");

// Katalog (/catalog/*.json) — shop.js dagi bilan bir xil ro'yxat
const CAT = [
  require("../catalog/higold-oshxona.json"),
  require("../catalog/higold-garderob.json"),
  require("../catalog/shablonlar.json"),
  require("../catalog/drsleep.json"),
].flatMap((d) => (d && d.items) || []);

// shop.js dagi effectivePrice bilan bir xil: chegirma narxi asosiy narxdan past bo'lsa — o'sha
const effPrice = (p) => {
  const pr = Number(p.price);
  const sp = Number(p.salePrice);
  return sp > 0 && sp < pr ? sp : pr;
};

// shop.js dagi birlashtirish: baza (faol bo'lganlar) + bazada yo'q katalog mahsulotlari
async function products() {
  const db = await list("products");
  const seenIds = new Set(db.map((p) => p.id));
  const seenNames = new Set(db.map((p) => String(p.name || "").trim().toLowerCase()));
  const extra = CAT.filter((it) => !seenIds.has(it.id) && !seenNames.has(String(it.name || "").trim().toLowerCase())).map((it) => ({ salePrice: null, stock: null, active: true, ...it }));
  return [...db.filter((p) => p.active !== false), ...extra];
}

const fail = (res, reason) => res.status(400).json({ ok: false, reason });

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ ok: false, reason: "POST kerak" });
  try {
    const b = body(req);
    const name = clip(b.name, 60);
    const phone = normPhone(b.phone);
    if (name.length < 2) return fail(res, "Ismingizni yozing");
    if (!phone) return fail(res, "Telefon raqamni to'g'ri yozing");
    const raw = Array.isArray(b.items) ? b.items.slice(0, 50) : [];
    if (!raw.length) return fail(res, "Savat bo'sh");

    const prods = await products();
    const lines = [];
    for (const it of raw) {
      const id = String((it && it.id) || "");
      const qty = Math.floor(Number(it && it.qty));
      if (!id || !(qty >= 1 && qty <= 999)) return fail(res, "Miqdor noto'g'ri");
      const p = prods.find((x) => x.id === id);
      const price = p ? effPrice(p) : 0;
      if (!p || !(price > 0)) return fail(res, "Savatdagi mahsulot hozir sotuvda emas — savatni yangilang");
      lines.push({ id, name: clip(p.name, 200), price, qty });
    }
    const total = lines.reduce((s, l) => s + l.price * l.qty, 0);

    const id = await create("orders", {
      name,
      phone,
      address: clip(b.address, 120),
      comment: clip(b.comment, 500),
      items: lines,
      total,
      status: "Yangi",
      source: "site",
    });
    return res.status(200).json({ ok: true, id, total, items: lines });
  } catch (e) {
    return res.status(500).json({ ok: false, reason: "Server xatosi, qayta urinib ko'ring" });
  }
};
