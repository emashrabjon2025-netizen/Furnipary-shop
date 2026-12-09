// 🧠 Instagram bot — AI suhbat bo'limi (admin panel va /igbot panelida bir xil)
// mountAi(box, { api, save }) → render(S) funksiyasini qaytaradi
import { $, escapeHtml as esc, toast, compressImage } from "./util.js";

const TEMPLATES = {
  blum: `KIM BIZ:
- Blum Fergana — FURNIPART premium do'koni. Farg'ona vodiysi bo'yicha Blum rasmiy dileri.
- Manzil: Farg'ona viloyati, Marg'ilon shahri, Marg'ilon sitiy ro'parasida (Marg'ilon aylanmasi, Sto Tex yonida).
- Telefon: +998 91 125 90 00
- Ish vaqti: [masalan 09:00–19:00, har kuni]

KAFOLAT VA YETKAZISH:
- Blum mahsulotlariga 30 yillik kafolat — mebelingizdan ham uzoq yashaydi.
- O'zbekiston bo'ylab dastavka bor.

CHEGIRMALAR (xarid summasiga qarab):
- 100$ dan −5%, 500$ dan −7%, 800$ dan −9%, 1000$ dan −11%.

NARXLAR:
- Aniq narxlar "Prays-list" faylida (pastda yuklangan). Narxlar AQSH dollarida ($), dona/komplekt uchun.
- Mijoz mahsulot turini aniq aytmasa (qaysi petlya, qaysi uzunlik, qaysi rang) — avval aniqlashtir, keyin narx ayt.
- "dan boshlab" narxlar (taxminiy yo'nalish uchun):
  - Petlyalar: CLIP top oddiy 1,20$ dan; CLIP top BLUMOTION (yumshoq yopiladigan) 3,10$ dan.
  - Yo'naltiruvchilar: TANDEM (yashirin) 12$ dan; MOVENTO (yumshoq yopiladigan, to'liq chiqadigan) 33$ dan; STANDARD roliklik 4,20$ dan.
  - Yashik tizimlari (komplekt): TANDEMBOX ~39$ dan, MERIVOBOX ~48$ dan, LEGRABOX ~52$ dan. TIP-ON BLUMOTION (ruchkasiz, bosib ochiladigan) varianti qimmatroq.
  - Ko'tarma mexanizmlar AVENTOS: HK-XS 18,57$ dan, HK-S 28,46$ dan, HK top 51,60$ dan, HS ~106$ dan, HL ~110$ dan, HF ~112$ dan.
  - SERVO-DRIVE (elektr ochish), ORGA-LINE / AMBIA-LINE (yashik ichi bo'lgichlar), SPACE TWIN (kargo) — prays-listda.

MAHSULOTLAR (qisqacha):
- Petlyalar CLIP top / CLIP top BLUMOTION: накладная (to'liq ustiga), полунакладная (yarim), вкладная (ichiga); burchaklari 95°–170°.
- Yashiklar: LEGRABOX (eng premium, ingichka), MERIVOBOX, TANDEMBOX (antaro, plus, intivo), METABOX.
- Yo'naltiruvchilar: MOVENTO, TANDEM, STANDARD.
- Ko'tarma mexanizmlar: AVENTOS HK top, HK-S, HK-XS, HL, HS, HF.
- Bosib ochish: TIP-ON, TIP-ON BLUMOTION, elektr SERVO-DRIVE.

TANLASH BO'YICHA MASLAHAT (mijozga sodda tushuntir):
- Ko'tarma mexanizm (AVENTOS) shkaf balandligi (KH) va fasad og'irligiga (ruchka bilan) qarab tanlanadi. Mijozdan shkaf balandligi, eni va fasad materialini so'ra.
  - HK-XS va HK-S — kichik, yengil fasadli yuqori shkaflar, fasad yuqoriga burilib ochiladi.
  - HK top — eng ko'p ishlatiladigan, fasad burilib yuqoriga ochiladi, o'rta va katta fasadlar uchun.
  - HL top — fasad tik holatda yuqoriga ko'tariladi, shkaf balandligi 300–580 mm.
  - HS top — fasad yuqoriga ko'tarilib shkaf ustiga chiqadi, 350–800 mm.
  - HF top — ikki qismli (buklanadigan) fasad, baland shkaflar uchun, 480–1200 mm.
  - HKi — mexanizm shkaf yon devori ichiga yashiriladi.
  - Ruchkasiz ochish uchun TIP-ON, elektr bilan ochish uchun SERVO-DRIVE varianti bor.
- Petlyalar: CLIP top BLUMOTION yumshoq yopiladi (amortizator ichida), oddiy CLIP top amortizatorsiz. Turi eshik qanday turishiga qarab: nakladnoy (eshik korpus devorini to'liq yopadi), polunakladnoy (bitta devorga ikki eshik), vkladnoy (eshik korpus ichida). Ochilish burchaklari 95°, 107°, 110°, 155°, 170° va boshqalar.
- Yashiklar: LEGRABOX — eng premium, ingichka tekis devorli; MERIVOBOX — zamonaviy, ko'p variantli; TANDEMBOX (antaro, plus, intivo) — ishonchli klassika. Uzunligi shkaf ichki chuqurligiga qarab tanlanadi (odatda 270–650 mm). Yuklama 40 yoki 70 kg variantlari bor.
- Yashirin yo'naltiruvchilar (yog'och yashik uchun): MOVENTO (to'liq chiqadi, yumshoq yopiladi, 40/60 kg), TANDEM (30 kg, qisman yoki to'liq chiqish).
- Texnik savollar (artikul, o'lcham, rang, montaj) uchun "TEXNIK MA'LUMOT" qismiga qara. Aniq bo'lmasa, mijozdan o'lchamlarini so'rab, menejerga o'tkaz.

QO'SHIMCHA:
- Ustalar (mebelchilar) uchun alohida shartlar bor — raqam qoldirsa menejer aytadi.`,
  furnipart: `KIM BIZ:
- FURNIPART premium — mebel furnitura va matraslar do'koni, Marg'ilon.
- Manzil: Farg'ona viloyati, Marg'ilon shahri, Marg'ilon sitiy ro'parasida (Marg'ilon aylanmasi, Sto Tex yonida).
- Telefon: +998 91 125 90 00.
- DASTAVKA: Farg'ona vodiysi bo'ylab (Farg'ona, Marg'ilon, Andijon, Namangan) dastavka bepul. Lekin shoshilinch (srochniy) alohida mashina bilan olib bormaymiz: masalan Andijonga buyurtma o'sha tomonga boradigan boshqa mijozlarning buyurtmalari bilan birga olib boriladi, aniq kunini menejer aytadi. Mijoz 'bugun kerak', 'tez olib kelasizlarmi' desa — buni ochiq ayt, va'da berma. Boshqa viloyatlarga O'zbekiston bo'ylab dastavka bor, shartini menejer aniqlab aytadi.

MAHSULOTLAR VA KAFOLAT:
- Matraslar: 5 yil kafolat, buyurtma asosida ham tayyorlaymiz.
- Blum (rasmiy diler): 30 yillik kafolat. Higold: 10 yil kafolat.
- Divan qismlari (bosh, yon, oyoq tomonlari): porolonga 1 yil kafolat, ustanovka yo'q, to'lov jo'natishdan oldin to'liq.

NARXLAR:
- [Narxlarni shu yerga yozing]`,
};

// 🎯 Professional sotuvchi uslubi — serverdagi standart bilan bir xil (api/_ai.js SALES_DEFAULT)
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

export function mountAi(box, { api, save }) {
  let S = {};
  let hist = [];
  box.innerHTML = `
    <h2>🧠 AI suhbat <span class="pill" id="aiState"></span></h2>
    <p class="muted small">Yoqilsa, Direct'da mijoz nima yozsa — bot o'zi, odamdek javob beradi: faqat pastdagi <b>bilimlar</b>dan foydalanadi, narxni o'zidan to'qimaydi, kerak bo'lsa raqam so'raydi (ko'pi bilan 2 marta). Raqam kelsa — lid avtomatik tushadi. Siz Instagram'dan o'zingiz yozsangiz, o'sha mijozga bot 6 soat jim turadi.</p>
    <p class="danger small" id="aiNoKey" hidden>⚠ AI kaliti ulanmagan: Vercel → Settings → Environment Variables → <code>GEMINI_API_KEY</code> qo'shib, Redeploy qiling (kalit: aistudio.google.com → Get API key, bepul). Kalitsiz bot oddiy rejimda ishlaydi.</p>
    <label class="switch"><input type="checkbox" id="aiOn" /> AI suhbat yoqilgan</label>
    <form id="aiForm" class="pform">
      <label>Bilimlar — bot shu ma'lumotlar asosida javob beradi
        <textarea name="aiPrompt" rows="16" maxlength="12000" placeholder="Kim biz, manzil, kafolat, dastavka, mahsulotlar, narxlar…"></textarea></label>
      <div class="ai-tpl">
        <span class="muted small">Namuna:</span>
        <button type="button" class="btn btn-line btn-sm" data-tpl="blum">🔷 Blum</button>
        <button type="button" class="btn btn-line btn-sm" data-tpl="furnipart">FURNIPART</button>
      </div>
      <button class="btn btn-yellow" type="submit">💾 Bilimlarni saqlash</button>
    </form>
    <form id="aiSalesForm" class="pform ai-cat">
      <b>🎯 Sotuvchi uslubi</b>
      <small class="muted">Bot qanday sotishi: ehtiyojni aniqlash, narx + foyda, e'tirozlarga javob ("qimmat", "o'ylab ko'raman"), sotuvni yopish, qo'shimcha taklif. Standart — professional sotuvchi skripti; xohlasangiz o'zingizga moslang.</small>
      <textarea name="aiSales" rows="14" maxlength="6000"></textarea>
      <div class="ai-tpl">
        <button class="btn btn-yellow btn-sm" type="submit">💾 Saqlash</button>
        <button type="button" class="btn btn-line btn-sm" id="aiSalesReset">↺ Standartga qaytarish</button>
      </div>
    </form>
    <div class="ai-cat">
      <b>📄 Prays-list</b> <span class="pill" id="aiCatState">yo'q</span>
      <small class="muted">Narxlar fayli (.txt yoki .csv, har qatorda bitta mahsulot va narxi). Bot mijoz so'ragan mahsulotni shu ro'yxatdan topib, narxini aytadi.</small>
      <label>Narxlar haqida izoh (valyuta, qaysi narx)<input id="aiCatNote" maxlength="200" placeholder="Masalan: narxlar AQSH dollarida ($), Blum prays-listi" /></label>
      <div class="ai-tpl">
        <label class="btn btn-dark btn-sm file-btn">⬆ Fayl yuklash<input type="file" id="aiCatFile" accept=".txt,.csv,text/plain,text/csv" hidden /></label>
        <button type="button" class="btn btn-line btn-sm" id="aiCatDel" hidden>🗑 O'chirish</button>
      </div>
    </div>
    <div class="ai-cat">
      <b>📘 Texnik katalog</b> <span class="pill" id="aiDocState">…</span>
      <small class="muted">Katalog matni (.txt, har qatorda bitta bo'lim). Bot o'lcham, artikul, og'irlik, rang, qaysi mexanizm qaysi shkafga mosligi kabi savollarga shundan javob topadi.</small>
      <div class="ai-tpl">
        <label class="btn btn-dark btn-sm file-btn">⬆ Katalog yuklash<input type="file" id="aiDocFile" accept=".txt,text/plain" hidden /></label>
        <button type="button" class="btn btn-line btn-sm" id="aiDocDel" hidden>🗑 O'chirish</button>
      </div>
    </div>
    <div class="ai-cat">
      <b>🖼 Rasmlar</b> <span class="pill" id="aiImgState">…</span>
      <small class="muted">Bot mijoz so'raganda yoki mahsulotni tanishtirganda shu rasmlardan mosini yuboradi. Nomiga mahsulot nomini aniq yozing.</small>
      <div id="aiImgs" class="ai-imgs"></div>
      <div class="ai-tpl">
        <button type="button" class="btn btn-line btn-sm" id="aiImgBlum">🔷 Blum rasmlarini qo'shish (22 ta)</button>
      </div>
      <form id="aiImgForm" class="ai-send">
        <input name="name" maxlength="300" placeholder="Rasm nomi, masalan: Tandem 500 to'liq chiqadigan" />
        <label class="btn btn-dark file-btn">📷<input type="file" name="f" accept="image/*" hidden /></label>
      </form>
    </div>
    <div class="ai-test">
      <b>💬 Sinab ko'rish</b> <small class="muted">(Instagram'ga hech narsa yuborilmaydi — mijoz o'rniga yozing)</small>
      <div id="aiChat" class="ai-chat"></div>
      <form id="aiTestForm" class="ai-send">
        <input name="t" placeholder="Masalan: tandem narxi qancha?" autocomplete="off" />
        <button class="btn btn-dark" type="submit">➤</button>
      </form>
      <button type="button" class="btn btn-line btn-sm" id="aiClear">Tozalash</button>
    </div>`;
  const f = $("#aiForm", box);

  const catState = (j) => {
    const n = Number(j && j.catalog) || 0;
    $("#aiCatState", box).textContent = n ? `${n} ta qator` : "yuklanmagan";
    $("#aiCatState", box).className = "pill " + (n ? "ok" : "late");
    $("#aiCatDel", box).hidden = !n;
    if (j && j.catNote && !$("#aiCatNote", box).value) $("#aiCatNote", box).value = j.catNote;
  };
  const docState = (n) => {
    $("#aiDocState", box).textContent = n ? `${n} ta bo'lim` : "yuklanmagan";
    $("#aiDocState", box).className = "pill " + (n ? "ok" : "late");
    $("#aiDocDel", box).hidden = !n;
  };
  $("#aiDocFile", box).addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 6e6) return toast("Fayl juda katta (6 MB gacha)", "err");
    const lines = (await f.text()).split(/\r?\n/).filter((l) => l.trim());
    // ~600 KB lik bo'laklarga bo'lamiz (Firestore hujjat chegarasi)
    const parts = [];
    let cur = [], size = 0;
    for (const l of lines) {
      const b = new Blob([l]).size + 1;
      if (size + b > 600000 && cur.length) parts.push(cur), (cur = []), (size = 0);
      cur.push(l);
      size += b;
    }
    if (cur.length) parts.push(cur);
    if (parts.length > 10) return toast("Fayl juda katta", "err");
    let last = null;
    for (let i = 0; i < parts.length; i++) {
      $("#aiDocState", box).textContent = `⏳ ${i + 1}/${parts.length}…`;
      last = await api("aiDoc", { part: i, total: parts.length, text: parts[i].join("\n") });
      if (!last.ok) return toast(last.reason || "Yuklanmadi", "err"), docState(0);
    }
    toast(`✅ Katalog yuklandi: ${last.count} ta bo'lim`);
    docState(last.count);
  });
  $("#aiDocDel", box).addEventListener("click", async () => {
    if (!confirm("Texnik katalog o'chirilsinmi?")) return;
    const j = await api("aiDocDel");
    if (j.ok) toast("Katalog o'chirildi"), docState(0);
  });
  api("aiStatus").then((j) => {
    docState(Number(j && j.docs) || 0);
    $("#aiNoKey", box).hidden = !!(j && j.key);
    box.dataset.key = j && j.key ? "1" : "";
    catState(j);
    render(S);
  });
  $("#aiCatFile", box).addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 900000) return toast("Fayl juda katta", "err");
    const text = await f.text();
    $("#aiCatState", box).textContent = "⏳ yuklanmoqda…";
    const j = await api("aiCatalog", { text, note: $("#aiCatNote", box).value.trim() || "narxlar AQSH dollarida ($)" });
    if (!j.ok) return toast(j.reason || "Yuklanmadi", "err"), catState({ catalog: 0 });
    toast(`✅ Prays-list yuklandi: ${j.count} ta qator`);
    catState({ catalog: j.count });
  });
  $("#aiCatDel", box).addEventListener("click", async () => {
    if (!confirm("Prays-list o'chirilsinmi?")) return;
    const j = await api("aiCatalogDel");
    if (j.ok) toast("Prays-list o'chirildi"), catState({ catalog: 0 });
  });

  function render(s) {
    S = s || {};
    const key = box.dataset.key === "1";
    const on = !!S.aiOn;
    $("#aiOn", box).checked = on;
    $("#aiState", box).textContent = on ? (key ? "YOQILGAN" : "KALIT KUTILMOQDA") : "O'CHIQ";
    $("#aiState", box).className = "pill " + (on && key ? "ok" : "late");
    if (!(document.activeElement && f.contains(document.activeElement)) && !f.dataset.dirty) f.aiPrompt.value = S.aiPrompt || "";
    const sf = $("#aiSalesForm", box);
    if (!(document.activeElement && sf.contains(document.activeElement)) && !sf.dataset.dirty) sf.aiSales.value = String(S.aiSales || "").trim() || SALES_DEFAULT;
  }

  f.aiPrompt.addEventListener("input", () => (f.dataset.dirty = "1"));
  $("#aiOn", box).addEventListener("change", async (e) => {
    const on = e.target.checked;
    if (on && !f.aiPrompt.value.trim()) {
      e.target.checked = false;
      return toast("Avval bilimlarni yozing (namunadan foydalanishingiz mumkin)", "err");
    }
    await save({ aiOn: on, ...(f.dataset.dirty ? { aiPrompt: f.aiPrompt.value.trim() } : {}) });
    delete f.dataset.dirty;
    toast(on ? "🧠 AI suhbat yoqildi" : "AI suhbat o'chirildi");
  });
  box.addEventListener("click", (e) => {
    const t = e.target.closest("[data-tpl]");
    if (!t) return;
    if (f.aiPrompt.value.trim() && !confirm("Yozilgan bilimlar namunaga almashtirilsinmi?")) return;
    f.aiPrompt.value = TEMPLATES[t.dataset.tpl];
    f.dataset.dirty = "1";
    toast("Namuna qo'yildi — [qavs] ichidagilarni o'zingiznikiga almashtiring va saqlang");
  });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    await save({ aiPrompt: f.aiPrompt.value.trim() });
    delete f.dataset.dirty;
    toast("✅ Bilimlar saqlandi");
  });

  const sf = $("#aiSalesForm", box);
  sf.aiSales.addEventListener("input", () => (sf.dataset.dirty = "1"));
  sf.addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = sf.aiSales.value.trim();
    await save({ aiSales: v === SALES_DEFAULT.trim() ? "" : v });
    delete sf.dataset.dirty;
    toast("🎯 Sotuvchi uslubi saqlandi");
  });
  $("#aiSalesReset", box).addEventListener("click", async () => {
    if (!confirm("Standart professional sotuvchi uslubiga qaytarilsinmi?")) return;
    sf.aiSales.value = SALES_DEFAULT;
    await save({ aiSales: "" });
    delete sf.dataset.dirty;
    toast("Standart uslub qo'yildi");
  });

  // ---------- rasmlar ----------
  let imgs = [];
  const drawImgs = () => {
    $("#aiImgState", box).textContent = imgs.length ? `${imgs.length} ta` : "yo'q";
    $("#aiImgState", box).className = "pill " + (imgs.length ? "ok" : "late");
    $("#aiImgs", box).innerHTML = imgs
      .map(
        (i) => `<figure data-imgid="${esc(i.id)}"><img src="${esc(i.url)}" alt="" loading="lazy" /><figcaption>${esc(i.name)}</figcaption>
        <button type="button" class="img-edit" data-imgedit="${esc(i.id)}" aria-label="Tavsifni tahrirlash">✏️ Tahrirlash</button>
        <button type="button" data-imgdel="${esc(i.id)}" aria-label="O'chirish">✕</button></figure>`
      )
      .join("");
  };
  api("aiImgs").then((j) => {
    imgs = (j && j.items) || [];
    drawImgs();
  });
  $("#aiImgBlum", box).addEventListener("click", async () => {
    const j = await api("aiImgImport");
    if (!j.ok) return toast(j.reason || "Qo'shilmadi", "err");
    imgs = j.items;
    drawImgs();
    toast("✅ Blum rasmlari qo'shildi");
  });
  // ✏️ Rasm tagidagi tavsifni tahrirlash (bot mijozga rasmni shu tavsif bo'yicha tanlaydi)
  $("#aiImgs", box).addEventListener("click", async (e) => {
    const ed = e.target.closest("[data-imgedit]") || (e.target.closest("figcaption") && e.target.closest("figure[data-imgid]"));
    if (ed && !e.target.closest(".img-form")) {
      const id = ed.dataset.imgedit || ed.dataset.imgid;
      const fig = $(`figure[data-imgid="${CSS.escape(id)}"]`, box);
      const it = imgs.find((x) => x.id === id);
      if (!fig || !it || fig.querySelector(".img-form")) return;
      fig.classList.add("editing");
      fig.insertAdjacentHTML("beforeend", `<form class="img-form"><textarea name="name" rows="4" maxlength="300">${esc(it.name || "")}</textarea><div class="img-btns"><button type="submit" class="btn btn-dark btn-sm">💾</button><button type="button" class="btn btn-line btn-sm" data-imgcancel>✕</button></div></form>`);
      const ta = fig.querySelector("textarea");
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
      return;
    }
    if (e.target.closest("[data-imgcancel]")) return drawImgs();
  });
  $("#aiImgs", box).addEventListener("submit", async (e) => {
    const fm = e.target.closest(".img-form");
    if (!fm) return;
    e.preventDefault();
    const id = fm.closest("figure").dataset.imgid;
    const name = fm.name.value.trim();
    if (!name) return toast("Tavsif bo'sh bo'lmasin", "err");
    const j = await api("aiImgEdit", { id, name });
    if (!j.ok) return toast(j.reason || "Saqlanmadi", "err");
    imgs = j.items;
    drawImgs();
    toast("✅ Tavsif saqlandi");
  });
  $("#aiImgs", box).addEventListener("click", async (e) => {
    const b = e.target.closest("[data-imgdel]");
    if (!b || !confirm("Rasm o'chirilsinmi?")) return;
    const j = await api("aiImgDel", { id: b.dataset.imgdel });
    if (j.ok) (imgs = j.items), drawImgs();
  });
  $("#aiImgForm", box).f.addEventListener("change", async (e) => {
    const fm = $("#aiImgForm", box);
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const name = fm.name.value.trim();
    if (!name) return toast("Avval rasm nomini yozing", "err");
    let data;
    try {
      data = await compressImage(file, 1080, 0.8);
    } catch (err) {
      return toast(err.message, "err");
    }
    const j = await api("aiImgAdd", { name, data });
    if (!j.ok) return toast(j.reason || "Yuklanmadi", "err");
    imgs = j.items;
    fm.name.value = "";
    drawImgs();
    toast("✅ Rasm qo'shildi");
  });
  $("#aiImgForm", box).addEventListener("submit", (e) => e.preventDefault());

  const drawChat = () => {
    $("#aiChat", box).innerHTML = hist.length
      ? hist.map((h) => `${h.img ? `<div class="ai-msg b ai-pic"><img src="${esc(h.img)}" alt="" /></div>` : ""}<div class="ai-msg ${h.r === "u" ? "u" : "b"}">${esc(h.t)}${h.note ? `<small>${esc(h.note)}</small>` : ""}</div>`).join("")
      : `<p class="muted small">Mijoz bo'lib savol yozing — bot qanday javob berishini ko'rasiz.</p>`;
    $("#aiChat", box).scrollTop = 1e6;
  };
  drawChat();
  $("#aiClear", box).addEventListener("click", () => ((hist = []), drawChat()));
  $("#aiTestForm", box).addEventListener("submit", async (e) => {
    e.preventDefault();
    const inp = e.target.t;
    const text = inp.value.trim();
    if (!text) return;
    inp.value = "";
    const prev = hist.slice();
    hist.push({ r: "u", t: text });
    hist.push({ r: "b", t: "…" });
    drawChat();
    const asks = prev.filter((h) => h.asked).length;
    const j = await api("aiTest", { text, hist: prev.map(({ r, t, asked }) => ({ r, t, asked: !!asked })), asks, prompt: f.aiPrompt.value, sales: $("#aiSalesForm", box).aiSales.value });
    hist.pop();
    if (!j.ok) hist.push({ r: "b", t: "⚠ " + (j.reason || "xato") });
    else hist.push({ r: "b", t: j.reply, asked: j.askedPhone, img: j.photo ? j.photo.url : "", note: [j.askedPhone ? "raqam so'radi" : "", j.handoff ? "🙋 operatorga o'tkazdi" : ""].filter(Boolean).join(" · ") });
    drawChat();
  });
  return render;
}
