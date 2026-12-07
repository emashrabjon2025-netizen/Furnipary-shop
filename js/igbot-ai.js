// 🧠 Instagram bot — AI suhbat bo'limi (admin panel va /igbot panelida bir xil)
// mountAi(box, { api, save }) → render(S) funksiyasini qaytaradi
import { $, escapeHtml as esc, toast } from "./util.js";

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

MAHSULOTLAR:
- Yashik (tortma) tizimlari: LEGRABOX, TANDEMBOX, MERIVOBOX.
- Yo'naltiruvchilar (napravlyayushiy): MOVENTO, TANDEM — yumshoq yopiladi (BLUMOTION).
- Ko'tarma mexanizmlar (yuqori shkaflar uchun): AVENTOS HK, HF, HL, HS, HK-XS.
- Petlyalar: CLIP top BLUMOTION — yumshoq yopiladi.
- Bosib ochish: TIP-ON, elektr SERVO-DRIVE.

NARXLAR:
- [Narxlarni shu yerga yozing, masalan: Tandem 500 mm — 000 000 so'm]
- Narx yozilmagan mahsulot so'ralsa: aniq narxni hisoblab aytishimizni, buning uchun raqam qoldirishini so'ra.

QO'SHIMCHA:
- Ustalar (mebelchilar) uchun alohida shartlar bor — raqam qoldirsa menejer aytadi.`,
  furnipart: `KIM BIZ:
- FURNIPART premium — mebel furnitura va matraslar do'koni, Marg'ilon.
- Manzil: Farg'ona viloyati, Marg'ilon shahri, Marg'ilon sitiy ro'parasida (Marg'ilon aylanmasi, Sto Tex yonida).
- Telefon: +998 91 125 90 00. O'zbekiston bo'ylab dastavka bor.

MAHSULOTLAR VA KAFOLAT:
- Matraslar: 5 yil kafolat, buyurtma asosida ham tayyorlaymiz.
- Blum (rasmiy diler): 30 yillik kafolat. Higold: 10 yil kafolat.
- Divan qismlari (bosh, yon, oyoq tomonlari): porolonga 1 yil kafolat, ustanovka yo'q, to'lov jo'natishdan oldin to'liq.

NARXLAR:
- [Narxlarni shu yerga yozing]`,
};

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

  api("aiStatus").then((j) => {
    $("#aiNoKey", box).hidden = !!(j && j.key);
    box.dataset.key = j && j.key ? "1" : "";
    render(S);
  });

  function render(s) {
    S = s || {};
    const key = box.dataset.key === "1";
    const on = !!S.aiOn;
    $("#aiOn", box).checked = on;
    $("#aiState", box).textContent = on ? (key ? "YOQILGAN" : "KALIT KUTILMOQDA") : "O'CHIQ";
    $("#aiState", box).className = "pill " + (on && key ? "ok" : "late");
    if (!(document.activeElement && f.contains(document.activeElement)) && !f.dataset.dirty) f.aiPrompt.value = S.aiPrompt || "";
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

  const drawChat = () => {
    $("#aiChat", box).innerHTML = hist.length
      ? hist.map((h) => `<div class="ai-msg ${h.r === "u" ? "u" : "b"}">${esc(h.t)}${h.note ? `<small>${esc(h.note)}</small>` : ""}</div>`).join("")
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
    const j = await api("aiTest", { text, hist: prev.map(({ r, t }) => ({ r, t })), asks, prompt: f.aiPrompt.value });
    hist.pop();
    if (!j.ok) hist.push({ r: "b", t: "⚠ " + (j.reason || "xato") });
    else hist.push({ r: "b", t: j.reply, asked: j.askedPhone, note: [j.askedPhone ? "raqam so'radi" : "", j.handoff ? "🙋 operatorga o'tkazdi" : ""].filter(Boolean).join(" · ") });
    drawChat();
  });
  return render;
}
