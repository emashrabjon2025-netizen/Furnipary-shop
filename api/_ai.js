// 🧠 Sun'iy intellekt (Google Gemini) — umumiy yordamchi.
// Vercel o'zgaruvchisi: GEMINI_API_KEY (aistudio.google.com → Get API key). Ixtiyoriy: GEMINI_MODEL.
// Bepul tarifda har model uchun kunlik limit bor — "lite" modellar birinchi (limiti kattaroq, arzonroq)
const ALL_MODELS = () => [process.env.GEMINI_MODEL, "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash", "gemini-flash-latest"].filter(Boolean);
const exhausted = {}; // model → limit tugagan vaqt (1 soat chetlab o'tamiz)
const MODELS = () => {
  const ok = ALL_MODELS().filter((m) => !(exhausted[m] && Date.now() - exhausted[m] < 3600e3));
  return ok.length ? ok : ALL_MODELS();
};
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
        maxOutputTokens: 2048,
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
      if (r.status === 429 && /per day|quota/i.test(last)) exhausted[model] = Date.now();
      if ([404, 429, 500, 503].includes(r.status)) continue; // boshqa modelni sinaymiz
      throw new Error(last);
    }
    const txt = (((j.candidates || [])[0] || {}).content || { parts: [] }).parts.filter((p) => !p.thought).map((p) => p.text || "").join("").trim();
    if (!json) return { text: txt, model };
    const clean = txt.replace(/^```(?:json)?\s*|\s*```$/g, "");
    try {
      return { data: JSON.parse(clean), model };
    } catch (_) {
      const m = clean.match(/\{[\s\S]*\}/);
      try {
        if (m) return { data: JSON.parse(m[0]), model };
      } catch (_) {}
      // JSON emas, oddiy matn qaytdi — matnni javob sifatida olamiz
      if (clean && !/^[\[{]/.test(clean.trim())) return { data: { reply: clean.trim() }, model };
      last = "AI javobini o'qib bo'lmadi";
      continue; // boshqa modelni sinaymiz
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
const SYN = { balandlik: "vysot", balandligi: "vysot", visota: "vysot", rang: "tsvet", ranglari: "tsvet", rangi: "tsvet", yuklama: "nagruz", kotaradi: "nagruz", ogirlik: "ves", ogirligi: "ves", vazn: "ves", uzunlik: "dlin", uzunligi: "dlin", chukurlik: "glubin", chukurligi: "glubin", gradus: "ugol", burchak: "ugol", burchagi: "ugol", kenglik: "shirin", eni: "shirin", ornatish: "montaj", ustanovka: "montaj", eshik: "dver", fasad: "fasad", shkaf: "korpus", artikul: "art", petli: "petl", yashik: "yashik", tortma: "yashik", petlya: "petl", petla: "petl", ilmok: "petl", kotarma: "podem", podyomnik: "podem", podemnik: "podem", mehanizm: "mehanizm", napravlyayush: "napravlyayush", relsa: "napravlyayush", ruchka: "ruchka", dastak: "ruchka", eshik: "dver", rang: "tsvet", oq: "beliy", kora: "cherniy", kulrang: "seriy", yumshok: "blumotion", ovozsiz: "blumotion" };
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
    const head = " " + fold(String(r).split("¦")[0]) + " ";
    let sc = 0;
    for (const t of ts) {
      if (/^\d+$/.test(t)) {
        if (f.includes(" " + t + " ") || f.includes(" " + t + "mm")) sc += t.length >= 3 ? 2 : 0.5;
      } else if (f.includes(" " + t + " ")) sc += head.includes(" " + t + " ") ? 6 : 4; // butun so'z (sarlavhada — kuchliroq)
      else if (f.includes(" " + t)) sc += t.length >= 5 ? 2.5 : 1.5;
      else if (f.includes(t)) sc += 0.5;
    }
    if (sc > 0) scored.push([sc, r]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  return scored.slice(0, max).map((x) => x[1]);
}

// Professional sotuvchi uslubi (standart). Panelda "🎯 Sotuvchi uslubi" bilan o'zgartiriladi (S.aiSales).
const SALES_DEFAULT = `1. Salom va iliqlik: birinchi javobda qisqa, samimiy salom. "Siz" deb hurmat bilan murojaat qil.
2. Ehtiyojni aniqla: mijoz umumiy so'rasa ("narxi?", "info") — darrov ro'yxat tashlama, avval BITTA aniqlovchi savol ber: qaysi mahsulot, o'lcham, kim uchun yoki qayerga.
3. Narx + foyda: narxni aytganda doim bitta asosiy foyda bilan bog'la (kafolat, sifat, uzoq xizmat, dastavka). Variantlar ko'p bo'lsa 2–3 tasini ayt: arzonroq, o'rta, eng yaxshisi.
4. E'tirozlar:
 - "Qimmat" — narxni xizmat muddatiga bo'lib tushuntir (masalan, kafolat yillari), sifat va kafolatni eslat; bilimlarda bo'lsa arzonroq variantni taklif qil.
 - "O'ylab ko'raman" — muloyim qilib nimani o'ylayotganini so'ra yoki qaror uchun kerakli ma'lumotni (rasm, o'lcham, kafolat) taklif qil.
 - "Boshqa joyda arzon" — raqobatchini yomonlama; original mahsulot, kafolat va xizmat farqini tushuntir.
 - "Keyinroq" — faqat bilimlarda haqiqiy aksiya bo'lsa, uni eslat.
5. Yopish: mijoz qiziqsa (o'lcham aytdi, "qanday olsam bo'ladi", "dastavka bormi", "qayerdasiz") — keyingi aniq qadamni taklif qil: buyurtma, ko'rgani kelish yoki aniq hisob; va "buy": true qil.
6. Qo'shimcha sotuv: mos bo'lsa, bilimlardagi bitta to'ldiruvchi mahsulotni qisqa tavsiya qil. Majburlama.
7. Ohang: ishonchli, samimiy, bosimsiz. Yolg'on shoshiltirma ("faqat bugun", "oxirgisi qoldi") — faqat bilimlarda yozilgan bo'lsa.
8. Har javob oxirida suhbatni davom ettiradigan bitta savol yoki keyingi qadam bo'lsin (raqam so'ramasdan).`;

// Instagram Direct uchun suhbat javobi
// S: bot sozlamalari (aiPrompt — bilimlar, account), convo: igConvos hujjati, text: mijoz xabari
async function chatReply({ S, convo = {}, text, context = "", catalog = null, photos = [], docs = null, faq = [] }) {
  const lastUser = (convo.hist || []).filter((h) => h.r === "u").slice(-2).map((h) => h.t).join(" ");
  let found = catalog ? pickCatalog(catalog.rows, text) : [];
  if (catalog && found.length < 8) found = [...new Set([...found, ...pickCatalog(catalog.rows, lastUser + " " + text + " " + context, 40 - found.length)])];
  let tech = docs && docs.length ? pickCatalog(docs, text + " " + context, 4) : [];
  if (docs && docs.length && tech.length < 2) tech = [...new Set([...tech, ...pickCatalog(docs, lastUser + " " + text + " " + context, 4 - tech.length)])];
  // Menejer javob bergan savollar (❓ Savollar bo'limi) — mosini topib, shu mazmunda javob beramiz
  const faqRows = (faq || []).filter((x) => x && x.q && x.a).map((x) => `SAVOL: ${x.q} ¦ JAVOB: ${x.a}`);
  let faqHit = faqRows.length ? pickCatalog(faqRows, text, 5) : [];
  if (faqRows.length && faqHit.length < 2) faqHit = [...new Set([...faqHit, ...pickCatalog(faqRows, lastUser + " " + text + " " + context, 5 - faqHit.length)])];
  const asks = Number(convo.aiAsks) || 0;
  const maxAsks = 2;
  const phoneKnown = !!convo.phone;
  const system = `Sen @${S.account || "do'kon"} Instagram sahifasining eng yaxshi sotuvchi-maslahatchisisan: mijozni tinglaysan, ehtiyojini aniqlaysan, to'g'ri mahsulotni taklif qilasan va sotuvga olib borasan. Mijoz bilan Direct'da yozishyapsan.

QOIDALAR:
- Mijoz qaysi tilda/yozuvda yozsa, shu tilda javob ber (o'zbek lotin, o'zbek kirill yoki rus). Odatiy holatda o'zbek lotin.
- Odam yozgandek, qisqa: 2–4 gap. Emoji ishlatma. Ro'yxat, yulduzcha, markdown ishlatma.
- Bir xabarda bittadan ortiq savol berma. Javob oxiri doim bitta savol bilan tugasin (suhbatni davom ettirish uchun).
- Mijoz mahsulot haqida so'rasa (narx, mavjudlik, model), javob oxirida bitta birlashgan savol ber: qaysi o'lcham (razmer) yoki nechta kerak va qaysi viloyatga chiqarib berish kerak. Masalan: "Qaysi o'lcham va nechta kerak, qaysi viloyatga chiqaramiz?" — bu bitta savol hisoblanadi. O'lcham yoki viloyat allaqachon ma'lum bo'lsa, faqat qolganini so'ra.
- FAQAT quyidagi BILIMLAR va suhbatdagi ma'lumotga tayan. Narx, mavjudlik, o'lcham, muddatni o'zingdan to'qima. Bilimlarda yo'q bo'lsa — "aniqlab aytaman" de.
- BILIMLARDA YOKI PRAYS-LISTDA YO'Q MAHSULOTNI HECH QACHON "BOR" DEMA. Mijoz aniq bir mahsulotni so'rasa (masalan "bir kishilik spalniy divan bormi?") va u bilimlarda aniq yozilmagan bo'lsa — "bor" ham, "yo'q" ham dema: "bu mahsulot bo'yicha aniq ma'lumotni menejerimiz aytadi" de va handoff: true qil. O'xshash mahsulot bor deb, so'ralgan mahsulot ham bor degan xulosa qilma. Turi, o'lchami, rangi yoki modeli bilimlarda yozilmagan variantni ham va'da qilma.
- Sen bot ekaningni aytma, lekin "men odamman" deb yolg'on ham gapirma; so'rashsa — "do'kon yordamchisiman" de.
- HECH QACHON o'zing telefon raqam so'rama va "raqamingizni qoldiring" dema — raqamni tizim o'zi kerak paytda so'raydi. Sen faqat savolga javob ber.${phoneKnown ? " Mijozning raqami bizda bor — kerak bo'lsa 'tez orada qo'ng'iroq qilamiz' deyishing mumkin." : ""}
- Mijoz aniq sotib olmoqchi / buyurtma bermoqchi / hisob-kitob yoki yetkazishni so'rasa — "buy": true qil.
- Shikoyat, qaytarish, murakkab texnik savol, yoki mijoz "odam bilan gaplashmoqchiman" desa — handoff: true qil va "operatorimiz hozir javob beradi" mazmunida yoz.
- Mavzudan tashqari gaplarga muloyim, qisqa javob berib, mahsulotga qaytar.
- Mijoz savoliga javob BILIMLARDA ham, MENEJER JAVOBLARIDA ham, prays-listda ham yo'q bo'lsa (masalan aniq o'lcham, rang, model, mavjudlik so'ralgan) — taxmin qilma: "unknown": true qil va javobga faqat "Bu savolingizga menejerimiz hozir javob yozadi" mazmunida qisqa yoz.

SOTUV USLUBI — sen tajribali, professional sotuvchisan:
${String(S.aiSales || "").trim() || SALES_DEFAULT}

BILIMLAR:
${String(S.aiPrompt || "").trim() || "(bilimlar kiritilmagan — faqat umumiy muloyim javob ber va raqam so'ra)"}
${faqHit.length ? `\nMENEJER JAVOBLARI (oldin berilgan savollarga do'kon menejeri yozgan javoblar — mijoz shunga o'xshash so'rasa, AYNAN SHU MAZMUNDA javob ber, o'zgartirma):\n${faqHit.join("\n")}\n` : ""}
${catalog ? `\nPRAYS-LIST (${catalog.note || "narxlar"}) — mijoz savoliga mos qatorlar (guruh ¦ artikul ¦ nomi ¦ narx):\n${found.length ? found.join("\n") : "(mos qator topilmadi — mahsulotni aniqroq so'ra yoki raqam so'ra)"}\nNarx aytganda: prays-listdagi narxni valyutasi bilan ayt, bir nechta variant bo'lsa 2–3 tasini qisqa ayt yoki o'lchamini so'ra. Ro'yxatda yo'q narxni to'qima.\n` : ""}${context ? "\nSHU MIJOZ QIZIQQAN MAHSULOT HAQIDA YUBORILGAN MA'LUMOT:\n" + context : ""}

${tech.length ? `\nTEXNIK MA'LUMOT (Blum katalogidan, ruscha — mijozga o'z tilida, sodda qilib tushuntir; artikul, o'lcham, og'irlik, ranglar shu yerdan):\n${tech.join("\n")}\n` : ""}${photos.length ? `\nRASMLAR (mijozga yubora olasan — "photo" maydoniga id yoz):\n${photos.map((p) => `${p.id}: ${p.name}`).join("\n")}\nMijoz rasm so'rasa yoki mahsulotni birinchi marta tanishtirayotgan bo'lsang — mos rasm id sini "photo" ga yoz (bitta). Mos rasm bo'lmasa photo: "" va "bu mahsulot rasmini menejer yuboradi" de. Hech qachon "rasm yubora olmayman" dema.\n` : "\nRasmlar kutubxonasi bo'sh: mijoz rasm so'rasa, \"rasmini menejerimiz yuboradi\" de.\n"}
JAVOB FORMATI (faqat JSON): {"reply":"mijozga yuboriladigan matn","photo":"rasm id yoki bo'sh","buy":true|false,"handoff":true|false,"unknown":true|false}`;

  const history = (convo.hist || []).slice(-12).map((h) => ({ role: h.r === "u" ? "user" : "model", parts: [{ text: String(h.t || "") }] }));
  // Gemini tarix model xabari bilan boshlanmasligi kerak
  while (history.length && history[0].role !== "user") history.shift();
  const { data, model } = await gemini([{ text }], { system, json: true, temperature: 0.5, history });
  let reply = String((data && data.reply) || "").trim().slice(0, 900);
  const unknown = !!(data && data.unknown);
  const handoff = !!(data && data.handoff) || unknown;
  // Raqam so'rashni TIZIM boshqaradi: jami 2 martadan oshmaydi, ketma-ket so'ralmaydi,
  // birinchi javobda faqat mijoz sotib olmoqchi bo'lsa; aks holda kamida 2 ta javobdan keyin.
  const hist = convo.hist || [];
  const botN = hist.filter((h) => h.r === "b").length;
  const lastB = [...hist].reverse().find((h) => h.r === "b");
  const lastAsked = !!(lastB && lastB.ask);
  const buy = !!(data && data.buy);
  let askedPhone = false;
  if (!phoneKnown && !handoff && asks < maxAsks && !lastAsked && (buy || botN >= 2) && reply) {
    reply += "\n\n" + (String(S.aiPhoneLine || "").trim() || "Aniq hisoblab berishimiz uchun raqamingizni qoldirsangiz, menejerimiz o'zi bog'lanadi.");
    askedPhone = true;
  }
  const pid = String((data && data.photo) || "").trim();
  const photo = photos.find((p) => p.id === pid) || null;
  return { reply, askedPhone, handoff, unknown, buy, photo, model };
}

// Mijoz Direct'da yuborgan rasm/videoni Gemini ko'radi — qisqa o'zbekcha tavsif qaytaradi (yoki null)
const MEDIA_MAX = 15 * 1024 * 1024; // Gemini inline limiti — undan katta fayl ko'rilmaydi
async function describeMedia(buf, mime, caption = "") {
  if (!buf || !buf.length || buf.length > MEDIA_MAX) return null;
  const prompt =
    "Bu mijoz Instagram Direct'da yuborgan rasm yoki video. O'zbek tilida 1–2 gapda qisqa tasvirlab ber: " +
    "nima ko'rsatilgan (mebel, matras, divan, karavot, oshxona, xona, mahsulot turi, rangi, o'lchami, shikastlanish va h.k.). " +
    "Rasmda yozuv bo'lsa, uni ham yoz. Faqat ko'ringanini ayt, taxmin qilma." +
    (caption ? ` Mijozning izohi: "${caption}"` : "");
  const { text } = await gemini([{ inline_data: { mime_type: mime, data: Buffer.from(buf).toString("base64") } }, { text: prompt }], { temperature: 0.2 });
  return String(text || "").trim() || null;
}

module.exports = { gemini, chatReply, hasAi, pickCatalog, fold, SALES_DEFAULT, describeMedia };
