// 🧠 Sun'iy intellekt (Google Gemini) — umumiy yordamchi.
// Vercel o'zgaruvchisi: GEMINI_API_KEY (aistudio.google.com → Get API key). Ixtiyoriy: GEMINI_MODEL.
const MODELS = () => [process.env.GEMINI_MODEL, "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-flash-latest"].filter(Boolean);
const hasAi = () => !!process.env.GEMINI_API_KEY;

// parts: [{text}|{inline_data:{mime_type,data}}], system: tizim ko'rsatmasi
async function gemini(parts, { system = "", json = false, temperature = 0.4, history = [] } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY yo'q");
  let last = "";
  // Google ba'zan "high demand" (503) qaytaradi — modellarni aylanib, 2 marta urinamiz
  const tries = [...MODELS(), ...MODELS()];
  for (let i = 0; i < tries.length; i++) {
    const model = tries[i];
    if (i === MODELS().length) await new Promise((r) => setTimeout(r, 1500));
    const body = {
      contents: [...history, { role: "user", parts }],
      generationConfig: {
        temperature,
        ...(json ? { responseMimeType: "application/json" } : {}),
        // tez javob uchun "o'ylash"ni kamaytiramiz
        ...(/^gemini-3/.test(model) ? { thinkingConfig: { thinkingLevel: "low" } } : /^gemini-2\.5-flash/.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
      },
    };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      last = (j.error && j.error.message) || "Gemini xato " + r.status;
      if ([404, 429, 500, 503].includes(r.status)) continue; // boshqa modelni sinaymiz
      throw new Error(last);
    }
    const txt = (((j.candidates || [])[0] || {}).content || { parts: [] }).parts.filter((p) => !p.thought).map((p) => p.text || "").join("").trim();
    if (!json) return { text: txt, model };
    try {
      return { data: JSON.parse(txt.replace(/^```(?:json)?\s*|\s*```$/g, "")), model };
    } catch (_) {
      throw new Error("AI javobini o'qib bo'lmadi");
    }
  }
  throw new Error(last || "AI javob bermadi");
}

// ---------- 📄 Prays-list (katalog) bo'yicha qidirish ----------
// Katalog qatorlari: "guruh ¦ artikul ¦ nomi ¦ narx". Mijoz savoliga mos 40 tagacha qator AI'ga beriladi.
const CYR = { а: "a", б: "b", в: "v", г: "g", ғ: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", қ: "k", л: "l", м: "m", н: "n", о: "o", ў: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ҳ: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya" };
const fold = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[а-яёғқўҳ]/g, (c) => CYR[c] ?? c)
    .replace(/[ʻʼ'`’‘"]/g, "")
    .replace(/q/g, "k")
    .replace(/x/g, "h")
    .replace(/yo/g, "e")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
// O'zbekcha so'zlar → prays-list (ruscha) atamalari
const SYN = { yashik: "yashik", tortma: "yashik", petlya: "petlya", petla: "petlya", ilmok: "petlya", kotarma: "podem", podyomnik: "podem", podemnik: "podem", mehanizm: "mehanizm", napravlyayush: "napravlyayush", relsa: "napravlyayush", ruchka: "ruchka", dastak: "ruchka", eshik: "dver", rang: "tsvet", oq: "beliy", kora: "cherniy", kulrang: "seriy", yumshok: "blumotion", ovozsiz: "blumotion" };
const STOP = new Set(["narx", "narhi", "narhi", "kanday", "nechpul", "puli", "kancha", "bormi", "bor", "kerak", "salom", "assalomu", "alaykum", "uchun", "va", "bilan", "mm", "sm", "dona", "ta", "skolko", "stoit", "est", "cena"]);
const SYNF = Object.fromEntries(Object.entries(SYN).map(([k, v]) => [fold(k), v]));
function terms(q) {
  const out = new Set();
  for (let w of fold(q).split(" ")) {
    if (!w || STOP.has(w) || w.length < 2) continue;
    if (SYNF[w]) w = SYNF[w];
    else for (const [k, v] of Object.entries(SYNF)) if (k.length >= 5 && w.startsWith(k.slice(0, 5))) w = v;
    out.add(/^\d+$/.test(w) ? w : w.slice(0, Math.max(4, Math.min(w.length, 7))));
  }
  return [...out];
}
function pickCatalog(rows, query, max = 40) {
  if (!Array.isArray(rows) || !rows.length) return [];
  const ts = terms(query);
  if (!ts.length) return [];
  const scored = [];
  for (const r of rows) {
    const f = " " + fold(r) + " ";
    let sc = 0;
    for (const t of ts) {
      if (/^\d+$/.test(t)) {
        if (f.includes(" " + t + " ") || f.includes(" " + t + "mm")) sc += t.length >= 3 ? 2 : 0.5;
      } else if (f.includes(" " + t + " ")) sc += 4; // butun so'z
      else if (f.includes(" " + t)) sc += t.length >= 5 ? 2.5 : 1.5;
      else if (f.includes(t)) sc += 0.5;
    }
    if (sc > 0) scored.push([sc, r]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  return scored.slice(0, max).map((x) => x[1]);
}

// Instagram Direct uchun suhbat javobi
// S: bot sozlamalari (aiPrompt — bilimlar, account), convo: igConvos hujjati, text: mijoz xabari
async function chatReply({ S, convo = {}, text, context = "", catalog = null }) {
  const lastUser = (convo.hist || []).filter((h) => h.r === "u").slice(-2).map((h) => h.t).join(" ");
  let found = catalog ? pickCatalog(catalog.rows, text) : [];
  if (catalog && found.length < 8) found = [...new Set([...found, ...pickCatalog(catalog.rows, lastUser + " " + text + " " + context, 40 - found.length)])];
  const asks = Number(convo.aiAsks) || 0;
  const maxAsks = 2;
  const phoneKnown = !!convo.phone;
  const system = `Sen @${S.account || "do'kon"} Instagram sahifasining sotuv bo'yicha maslahatchisisan. Mijoz bilan Direct'da yozishyapsan.

QOIDALAR:
- Mijoz qaysi tilda/yozuvda yozsa, shu tilda javob ber (o'zbek lotin, o'zbek kirill yoki rus). Odatiy holatda o'zbek lotin.
- Odam yozgandek, qisqa: 1–3 gap. Emoji ishlatma. Ro'yxat, yulduzcha, markdown ishlatma.
- Bir xabarda bittadan ortiq savol berma.
- FAQAT quyidagi BILIMLAR va suhbatdagi ma'lumotga tayan. Narx, mavjudlik, o'lcham, muddatni o'zingdan to'qima. Bilimlarda yo'q bo'lsa — "aniqlab aytaman" de va raqam so'ra yoki operatorga o'tkaz.
- Sen bot ekaningni aytma, lekin "men odamman" deb yolg'on ham gapirma; so'rashsa — "do'kon yordamchisiman" de.
- Oldingi javobingda raqam so'ragan bo'lsang, keyingi javobda yana so'rama — avval mijoz savoliga to'liq javob ber.
- Mijoz xarid qilmoqchi bo'lsa, narx so'rasa yoki aniq hisob kerak bo'lsa — telefon raqamini so'ra (raqam so'rash qoldi: ${phoneKnown ? 0 : Math.max(0, maxAsks - asks)} marta). ${phoneKnown ? "Mijozning raqami bizda bor — boshqa so'rama, 'tez orada qo'ng'iroq qilamiz' deyishing mumkin." : asks >= maxAsks ? "Raqamni boshqa SO'RAMA." : ""}
- Shikoyat, qaytarish, murakkab texnik savol, yoki mijoz "odam bilan gaplashmoqchiman" desa — handoff: true qil va "operatorimiz hozir javob beradi" mazmunida yoz.
- Mavzudan tashqari gaplarga muloyim, qisqa javob berib, mahsulotga qaytar.

BILIMLAR:
${String(S.aiPrompt || "").trim() || "(bilimlar kiritilmagan — faqat umumiy muloyim javob ber va raqam so'ra)"}
${catalog ? `\nPRAYS-LIST (${catalog.note || "narxlar"}) — mijoz savoliga mos qatorlar (guruh ¦ artikul ¦ nomi ¦ narx):\n${found.length ? found.join("\n") : "(mos qator topilmadi — mahsulotni aniqroq so'ra yoki raqam so'ra)"}\nNarx aytganda: prays-listdagi narxni valyutasi bilan ayt, bir nechta variant bo'lsa 2–3 tasini qisqa ayt yoki o'lchamini so'ra. Ro'yxatda yo'q narxni to'qima.\n` : ""}${context ? "\nSHU MIJOZ QIZIQQAN MAHSULOT HAQIDA YUBORILGAN MA'LUMOT:\n" + context : ""}

${!phoneKnown && asks >= maxAsks ? "MUHIM: raqam allaqachon 2 marta so'ralgan — bu javobda telefon raqam SO'RAMA, faqat savolga javob ber.\n" : ""}
JAVOB FORMATI (faqat JSON): {"reply":"mijozga yuboriladigan matn","askedPhone":true|false,"handoff":true|false}`;

  const history = (convo.hist || []).slice(-12).map((h) => ({ role: h.r === "u" ? "user" : "model", parts: [{ text: String(h.t || "") }] }));
  // Gemini tarix model xabari bilan boshlanmasligi kerak
  while (history.length && history[0].role !== "user") history.shift();
  const { data, model } = await gemini([{ text }], { system, json: true, temperature: 0.5, history });
  let reply = String((data && data.reply) || "").trim().slice(0, 900);
  return { reply, askedPhone: !!(data && data.askedPhone), handoff: !!(data && data.handoff), model };
}

module.exports = { gemini, chatReply, hasAi, pickCatalog, fold };
