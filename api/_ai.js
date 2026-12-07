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

// Instagram Direct uchun suhbat javobi
// S: bot sozlamalari (aiPrompt — bilimlar, account), convo: igConvos hujjati, text: mijoz xabari
async function chatReply({ S, convo = {}, text, context = "" }) {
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
${context ? "\nSHU MIJOZ QIZIQQAN MAHSULOT HAQIDA YUBORILGAN MA'LUMOT:\n" + context : ""}

${!phoneKnown && asks >= maxAsks ? "MUHIM: raqam allaqachon 2 marta so'ralgan — bu javobda telefon raqam SO'RAMA, faqat savolga javob ber.\n" : ""}
JAVOB FORMATI (faqat JSON): {"reply":"mijozga yuboriladigan matn","askedPhone":true|false,"handoff":true|false}`;

  const history = (convo.hist || []).slice(-12).map((h) => ({ role: h.r === "u" ? "user" : "model", parts: [{ text: String(h.t || "") }] }));
  // Gemini tarix model xabari bilan boshlanmasligi kerak
  while (history.length && history[0].role !== "user") history.shift();
  const { data, model } = await gemini([{ text }], { system, json: true, temperature: 0.5, history });
  let reply = String((data && data.reply) || "").trim().slice(0, 900);
  return { reply, askedPhone: !!(data && data.askedPhone), handoff: !!(data && data.handoff), model };
}

module.exports = { gemini, chatReply, hasAi };
