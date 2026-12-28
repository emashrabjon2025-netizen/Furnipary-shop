// Admin: 🤖 Instagram bot (izoh → Direct → raqam → CRM). Server qismi: api/ig.js
import { ADMIN_UIDS } from "./config.js";
import { toast, compressImage } from "./util.js";
import { mountAi } from "./igbot-ai.js?v=8";
import { postPicker, postBadge } from "./igbot-post.js";
import { firebaseConfig } from "./config.js";
import { db, auth, collection, doc, getDoc, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot, query, orderBy, serverTimestamp, onAuthStateChanged } from "./firebase.js";
import { limit } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const pad = (n) => String(n).padStart(2, "0");
const when = (ms) => {
  if (!ms) return "";
  const d = new Date(Number(ms));
  const today = new Date().toDateString() === d.toDateString();
  return (today ? "" : `${pad(d.getDate())}.${pad(d.getMonth() + 1)} `) + `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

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

// Birinchi marta uchun namuna qoidalar (keyin panelda o'zgartirasiz)
const SAMPLES = [
  {
    keywords: "matras, матрас, matrass",
    product: "Matras",
    dm: "Assalomu alaykum! Matraslarimizga 5 yil kafolat beriladi, kerakli o'lchamda buyurtma asosida ham tayyorlab beramiz. O'zbekiston bo'ylab dastavka bor.",
  },
  {
    keywords: "blum, блюм",
    product: "Blum mexanizm",
    dm: "Assalomu alaykum! Biz Vodiy bo'yicha Blum rasmiy dileri. Blum mahsulotlariga 30 yillik kafolat, mebelingizdan ham uzoq yashaydi. O'zbekiston bo'ylab dastavka bor.",
  },
  {
    keywords: "higold, хиголд",
    product: "Higold mexanizm",
    dm: "Assalomu alaykum! Higold oshxona va garderob mexanizmlariga 10 yil kafolat beriladi. O'zbekiston bo'ylab dastavka bor.",
  },
  {
    keywords: "narx, narxi, qancha, нарх, цена, info, malumot, ma'lumot",
    product: "",
    dm: "Assalomu alaykum! Narxlar va mahsulot haqidagi ma'lumotlarni yuboramiz. O'zbekiston bo'ylab dastavka bor.",
  },
];

let S = { ...DEFAULTS };
const DLV_LINE = "DASTAVKA: Farg'ona vodiysi bo'ylab (Farg'ona, Marg'ilon, Andijon, Namangan) dastavka bepul. Lekin shoshilinch (srochniy) alohida mashina bilan olib bormaymiz: masalan Andijonga buyurtma o'sha tomonga boradigan boshqa mijozlarning buyurtmalari bilan birga olib boriladi, aniq kunini menejer aytadi. Mijoz 'bugun kerak', 'tez olib kelasizlarmi' desa — buni ochiq ayt, va'da berma. Boshqa viloyatlarga O'zbekiston bo'ylab dastavka bor, shartini menejer aniqlab aytadi.";

// 📋 Direct menyusi — FURNIPART asosiy mahsulotlari (qoida topilsa unga bog'lanadi, bo'lmasa o'z javobi)
const ICE_DEFAULTS = [
  { question: "🛏 Matras narxlari", match: /matras|матрас/i, answer: "Matraslarimiz 5 yil kafolat bilan. Istalgan o'lchamda buyurtma asosida ham tayyorlaymiz. O'zbekiston bo'ylab dastavka bor." },
  { question: "🔩 Blum furnitura", match: /blum|блюм/i, answer: "Biz Vodiy bo'yicha Blum rasmiy dilerimiz. Blum mahsulotlariga 30 yillik kafolat — mebelingizdan ham uzoq yashaydi. Xarid summasiga qarab chegirma: 100$ dan −5%, 500$ dan −7%, 800$ dan −9%, 1000$ dan −11%." },
  { question: "🍳 Higold oshxona mexanizmlari", match: /higold|хиголд/i, answer: "Higold oshxona mexanizmlari — 10 yil kafolat bilan. Qaysi mexanizm kerakligini yozing, rasm va narxini yuboramiz." },
  { question: "🛋 Divan (karavot) qismlari", match: /divan|karavot|диван/i, answer: "Divan (karavot) qismlarini o'zimiz tayyorlaymiz: faqat bosh tomoni yoki to'liq to'plam (bosh + yon + oyoq tomonlari). Porolonga 1 yil kafolat." },
];
function iceItems() {
  if (Array.isArray(S.iceBreakers) && S.iceBreakers.length) return S.iceBreakers;
  return ICE_DEFAULTS.map((d) => {
    const r = rules.find((x) => d.match.test(`${x.product || ""} ${x.keywords || ""}`));
    return { question: d.question, ruleId: r ? r.id : "", answer: d.answer };
  });
}
function renderIce() {
  const f = $("#iceForm");
  if (!f || (document.activeElement && f.contains(document.activeElement))) return;
  const items = iceItems();
  const opts = (sel) => `<option value="">— o'z javobi (pastda) —</option>` + rules.map((r) => `<option value="${esc(r.id)}"${r.id === sel ? " selected" : ""}>${esc(r.product || String(r.keywords || "").slice(0, 40) || "qoida")}${r.img ? " 🖼" : ""}</option>`).join("");
  $("#iceRows").innerHTML = [0, 1, 2, 3]
    .map((i) => {
      const it = items[i] || {};
      return `<fieldset class="ice-row" style="border:1px solid #e5e5e5;border-radius:12px;padding:10px 12px;margin:0 0 10px">
        <legend class="small muted">Tugma ${i + 1}</legend>
        <label>Tugma matni (80 belgigacha; bo'sh qoldirsangiz chiqmaydi)<input name="q${i}" maxlength="80" value="${esc(it.question || "")}" /></label>
        <label>Bosilganda yuboriladi<select name="r${i}">${opts(it.ruleId || "")}</select></label>
        <label>O'z javobi (qoida tanlanmasa)<textarea name="a${i}" rows="2">${esc(it.answer || "")}</textarea></label>
      </fieldset>`;
    })
    .join("");
  const saved = Array.isArray(S.iceBreakers) && S.iceBreakers.length;
  $("#iceState").textContent = S.iceSentAt ? `· Instagram'da: ${S.iceCount || 0} ta tugma` : saved ? "· saqlangan, yuborilmagan" : "· namuna";
}
let formImg = null;
let picker = null; // 📌 post tanlash // null — o'zgarmadi, "" — olib tashlandi, "data:..." — yangi rasm
let formImgOld = "";
let rules = [];
let unsub = [];

// Forma ichidagi rasm ko'rinishi; initial=true — bazadagi holat (o'zgarish emas)
function setPreview(url, initial = false) {
  if (initial) {
    formImg = null;
    formImgOld = url;
  } else formImg = url;
  const show = initial ? url : url;
  const img = $("#igImgPrev");
  img.hidden = !show;
  if (show) img.src = show;
  else img.removeAttribute("src");
  $("#igImgDel").hidden = !show;
}

async function api(action, extra = {}) {
  const idToken = await auth.currentUser.getIdToken();
  const r = await fetch("/api/ig", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ admin: { idToken, action, ...extra } }) });
  return r.json().catch(() => ({ ok: false, reason: "server javob bermadi" }));
}

const saveS = (data) => setDoc(doc(db, "crmSettings", "igbot"), data, { merge: true });

let renderAi = null;
function renderSettings() {
  renderIce();
  if (!renderAi) renderAi = mountAi($("#igAiBox"), { api: (action, x = {}) => api(action, { bot: "main", ...x }), save: saveS });
  renderAi(S);
  $("#igEnabled").checked = !!S.enabled;
  $("#igState").textContent = S.enabled ? "YOQILGAN" : "O'CHIQ";
  $("#igState").className = "pill " + (S.enabled ? "ok" : "late");
  $("#igState2").textContent = S.enabled ? "Bot yoqilgan" : "Bot o'chiq";
  $("#igState2").className = "pill " + (S.enabled ? "ok" : "late");
  $("#igVerify").textContent = S.verifyToken || "…";
  $("#igSecretState").textContent = S.appSecret ? "saqlangan ✓" : "saqlanmagan";
  const f = $("#igTextForm");
  if (document.activeElement && f.contains(document.activeElement)) return; // yozayotgan paytda ustidan yozmaymiz
  f.commentReplies.value = (S.commentReplies || []).join("\n");
  const n = (S.commentReplies || []).filter(Boolean).length;
  $("#igReplyCount").innerHTML = n >= 10 ? `${n} ta variant — ketma-ket takrorlanmaydi ✓` : `<span class="danger">${n} ta variant — kamida 10 ta yozing, aks holda Instagram spam deb bilishi mumkin</span>`;
  ["askPhone", "askAgain", "thanks", "known", "defaultDm", "account"].forEach((k) => (f[k].value = S[k] || ""));
  f.replyAll.checked = !!S.replyAll;
}

// 🔤 Kalit so'zlar: filtr, qidiruv, guruhlar (📌 postlar / 🔤 umumiy), ixcham kartalar
let kwTab = "all";
let kwQ = "";
const kwList = (r) => String(r.keywords || "").split(",").map((x) => x.trim()).filter((x) => x && x !== "*");
const hasPosts = (r) => (Array.isArray(r.medias) && r.medias.length > 0) || !!r.media;
function kwCard(r) {
  const kws = kwList(r);
  const any = String(r.keywords || "").split(",").map((x) => x.trim()).includes("*");
  const title = r.product || kws.slice(0, 3).join(", ") || (any ? "Har qanday izoh" : "Qoida");
  const posts = hasPosts(r) ? (Array.isArray(r.medias) && r.medias.length ? r.medias.length : 1) : 0;
  const hits = Number(r.hits) || 0;
  const chips = [
    ...(posts ? [`<span class="post">📌 ${posts === 1 ? esc((r.mediaInfo && r.mediaInfo[0] && r.mediaInfo[0].type) || r.mediaType || "Post") : posts + " ta post"}</span>`] : []),
    ...(any ? [`<span class="post">har qanday izoh</span>`] : []),
    ...(r.img ? [`<span class="img">🖼 karta</span>`] : []),
    ...kws.slice(0, 6).map((k) => `<span>${esc(k)}</span>`),
    ...(kws.length > 6 ? [`<span>+${kws.length - 6}</span>`] : []),
  ].join("");
  return `<div class="kw-card ${r.active === false ? "off" : ""}">
    ${(() => {
      const th = r.img || (r.mediaInfo && r.mediaInfo[0] && r.mediaInfo[0].thumb) || r.mediaThumb || "";
      return th ? `<img class="kw-thumb" src="${esc(th)}" alt="" />` : `<div class="kw-thumb">${posts ? "📌" : "🔤"}</div>`;
    })()}
    <div class="kw-main">
      <div class="kw-title"><b>${esc(title)}</b><span class="kw-hits ${hits >= 10 ? "hot" : ""}">${hits} marta</span></div>
      <div class="kw-chips">${chips}</div>
      <p class="kw-dm">${esc(r.dm || "")}</p>
    </div>
    <div class="kw-act">
      <label class="switch small grow"><input type="checkbox" data-ig-active="${r.id}" ${r.active === false ? "" : "checked"}> ${r.active === false ? "o'chiq" : "faol"}</label>
      <button type="button" class="btn btn-line btn-sm" data-ig-edit="${r.id}">✏️ O'zgartirish</button>
      <button type="button" class="btn btn-red btn-sm" data-ig-del="${r.id}" aria-label="O'chirish">🗑</button>
    </div>
  </div>`;
}
function renderRules() {
  renderIce();
  renderReport();
  const box = $("#igRules");
  if (!rules.length) {
    $("#kwTabs").innerHTML = "";
    box.innerHTML = `<p class="muted small">Hali kalit so'z yo'q.</p><button type="button" class="btn btn-yellow btn-sm" id="igSeed">Namuna qoidalarni qo'shish (matras, Blum, Higold, narx)</button>`;
    return;
  }
  const n = { all: rules.length, post: rules.filter(hasPosts).length, kw: rules.filter((r) => !hasPosts(r)).length, off: rules.filter((r) => r.active === false).length };
  const tabs = [["all", "Hammasi"], ["post", "📌 Postlar"], ["kw", "🔤 Kalit so'zlar"], ["off", "⏸ O'chiq"]];
  $("#kwTabs").innerHTML = tabs.filter(([k]) => k === "all" || n[k]).map(([k, t]) => `<button type="button" data-kw-tab="${k}" class="${kwTab === k ? "on" : ""}">${t} · ${n[k]}</button>`).join("");
  const q = kwQ.toLowerCase();
  let list = rules.filter((r) => (kwTab === "post" ? hasPosts(r) : kwTab === "kw" ? !hasPosts(r) : kwTab === "off" ? r.active === false : true));
  if (q) list = list.filter((r) => `${r.keywords || ""} ${r.product || ""} ${r.dm || ""} ${r.cardTitle || ""}`.toLowerCase().includes(q));
  // faollar oldin, keyin ko'p ishlaganlari yuqorida
  const sort = (a, b) => (a.active === false) - (b.active === false) || (Number(b.hits) || 0) - (Number(a.hits) || 0);
  const posts = list.filter(hasPosts).sort(sort);
  const general = list.filter((r) => !hasPosts(r)).sort(sort);
  const group = (title, hint, arr) => (arr.length ? `<div class="kw-group"><span>${title} · ${arr.length}</span><span>${hint}</span></div>` + arr.map(kwCard).join("") : "");
  box.innerHTML =
    group("📌 Post qoidalari", "faqat tanlangan postlarda, ustun turadi", posts) + group("🔤 Umumiy kalit so'zlar", "barcha postlar va Direct", general) ||
    `<div class="kw-empty">Hech narsa topilmadi${q ? ` — «${esc(kwQ)}»` : ""}</div>`;
}
function openRuleForm(title) {
  $("#kwFormBox").hidden = false;
  $("#kwFormTitle").textContent = title;
  $("#kwFormBox").scrollIntoView({ behavior: "smooth", block: "start" });
}
function closeRuleForm() {
  const f = $("#igRuleForm");
  f.reset();
  $("#kwFormBox").hidden = true;
}

// ---------- ChatPlace uslubidagi yon menyu ----------
const SECS = { auto: "⚡ Avtomatizatsiyalar", kw: "🔤 Kalit so'zlar", savol: "❓ Savollar", hisobot: "📊 Hisobot", nomer: "📞 Nomerlar", videolar: "🎬 Videolar bo'yicha", ulanish: "🔌 Instagramga ulanish", jurnal: "📜 Jurnal", ai: "🧠 AI suhbat", panels: "👥 Bot panellari" };
let sec = "auto";
try {
  sec = SECS[localStorage.getItem("igxSec")] ? localStorage.getItem("igxSec") : "auto";
} catch (_) {}
function showSec(name) {
  sec = SECS[name] ? name : "auto";
  try {
    localStorage.setItem("igxSec", sec);
  } catch (_) {}
  $$("#igxNav [data-sec]").forEach((b) => b.classList.toggle("on", b.dataset.sec === sec));
  $$(".igx-main > .panel[data-sec]").forEach((p) => (p.hidden = !p.dataset.sec.split(" ").includes(sec)));
  $("#igxTitle").textContent = SECS[sec];
  // Avtomatizatsiyalar = postga bog'langan qoidalar, Kalit so'zlar = umumiy qoidalar
  if (sec === "auto" || sec === "kw") {
    kwTab = sec === "auto" ? "post" : "kw";
    $("#kwHead").textContent = sec === "auto" ? "📌 Post avtomatizatsiyalari" : "🔤 Kalit so'zlar";
    $("#kwTabs").hidden = true;
    $("#kwNew").textContent = sec === "auto" ? "➕ Post uchun avtomatizatsiya" : "➕ Yangi kalit so'z";
    renderRules();
  }
}

// ❓ Savollar
let qs = [];
let qQ = "";
function renderQs() {
  const fresh = qs.filter((q) => q.status === "new").sort((a, b) => (b.at || 0) - (a.at || 0));
  const faq = qs.filter((q) => q.status === "answered").sort((a, b) => (b.answeredAt || 0) - (a.answeredAt || 0));
  $("#qBadge").hidden = !fresh.length;
  $("#qBadge").textContent = fresh.length;
  $("#qNewCount").textContent = fresh.length ? `· ${fresh.length} ta` : "";
  $("#qFaqCount").textContent = `· ${faq.length} ta`;
  const box = $("#qNew");
  if (!(document.activeElement && box.contains(document.activeElement)))
    box.innerHTML = fresh.length
      ? fresh
          .map(
            (q) => `<form class="q-card new" data-q="${esc(q.id)}">
        <div class="q-meta"><span>${q.username ? "@" + esc(q.username) : "Mijoz"} · ${q.why === "operator" ? "🙋 operator so'radi" : "🤖 bot bilmadi"}</span><span>${when(q.at)}</span></div>
        <div class="q-q">«${esc(q.q)}»</div>
        <textarea name="answer" rows="3" maxlength="1500" placeholder="Javobingiz…"></textarea>
        <div class="q-opts">
          <label class="switch small"><input type="checkbox" name="send" ${q.sid ? "checked" : "disabled"}> Mijozga Direct'da yuborish</label>
          <label class="switch small"><input type="checkbox" name="faq" ${q.why === "operator" ? "" : "checked"}> Shablon sifatida saqlash</label>
        </div>
        <div class="btn-row"><button class="btn btn-dark btn-sm" type="submit">✅ Javob berish</button><button class="btn btn-line btn-sm" type="button" data-q-del="${esc(q.id)}">🗑</button></div>
      </form>`
          )
          .join("")
      : `<div class="kw-empty">Javobsiz savol yo'q 👍</div>`;
  const ql = qQ.toLowerCase();
  const list = faq.filter((q) => !ql || `${q.q} ${q.answer}`.toLowerCase().includes(ql));
  const fb = $("#qFaq");
  if (!(document.activeElement && fb.contains(document.activeElement)))
    fb.innerHTML = list.length
      ? list
          .map(
            (q) => `<form class="q-card" data-q="${esc(q.id)}" data-faq="1">
        <div class="q-meta"><span>${q.manual ? "✍️ qo'lda qo'shilgan" : q.username ? "@" + esc(q.username) : ""}${q.faq === false ? " · shablon emas" : ""}</span><span>${when(q.answeredAt || q.at)}</span></div>
        <input name="q" class="q-q" value="${esc(q.q)}" maxlength="500" />
        <textarea name="answer" rows="2" maxlength="1500">${esc(q.answer || "")}</textarea>
        <div class="q-opts"><label class="switch small"><input type="checkbox" name="faq" ${q.faq === false ? "" : "checked"}> Bot shu javobni ishlatsin</label></div>
        <div class="btn-row"><button class="btn btn-line btn-sm" type="submit">💾 Saqlash</button><button class="btn btn-line btn-sm" type="button" data-q-del="${esc(q.id)}">🗑</button></div>
      </form>`
          )
          .join("")
      : `<div class="kw-empty">${ql ? "Topilmadi" : "Hali shablon yo'q — javobsiz savollarga javob bersangiz, shu yerda to'planadi"}</div>`;
}

let convosAll = [];
const dayOf = (ms) => {
  const d = new Date(Number(ms) || 0);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const bars = (pairs, unit = "") => {
  const max = Math.max(1, ...pairs.map((p) => p[1]));
  return pairs.length ? pairs.map(([k, v]) => `<div class="rep-bar"><span>${esc(k)}</span><em>${v}${unit}</em><i style="--w:${Math.round((v / max) * 100)}%"></i></div>`).join("") : `<p class="muted small">Ma'lumot yo'q</p>`;
};
const countBy = (arr, f) => Object.entries(arr.reduce((o, x) => ((o[f(x)] = (o[f(x)] || 0) + 1), o), {})).sort((a, b) => b[1] - a[1]);
function renderReport() {
  const box = $("#igReport");
  if (!box) return;
  const cs = convosAll;
  const ph = cs.filter((c) => c.phone);
  const hits = rules.reduce((n, r) => n + (Number(r.hits) || 0), 0);
  const today = dayOf(Date.now());
  const wk = Date.now() - 7 * 864e5;
  const conv = cs.length ? Math.round((ph.length / cs.length) * 100) : 0;
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = dayOf(Date.now() - i * 864e5);
    days.push([d.slice(8) + "." + d.slice(5, 7), ph.filter((c) => dayOf(c.lastAt) === d).length]);
  }
  const VIA = { komment: "💬 Izohdan", direct: "✉️ Direct'dan", menyu: "📋 Menyudan" };
  box.innerHTML = `
    <div class="rep-kpis">
      <div class="rep-kpi"><b>${hits}</b><small>qoidalar ishladi</small></div>
      <div class="rep-kpi"><b>${cs.length}</b><small>suhbat</small></div>
      <div class="rep-kpi"><b>${ph.length}</b><small>raqam olindi</small></div>
      <div class="rep-kpi"><b>${conv}%</b><small>konversiya</small></div>
      <div class="rep-kpi"><b>${ph.filter((c) => dayOf(c.lastAt) === today).length}</b><small>bugun raqam</small></div>
      <div class="rep-kpi"><b>${ph.filter((c) => Number(c.lastAt) >= wk).length}</b><small>7 kunda raqam</small></div>
    </div>
    <h3 class="rep-h">📅 Raqamlar — oxirgi 7 kun</h3>${bars(days)}
    <h3 class="rep-h">🏆 Eng ko'p ishlagan qoidalar</h3>${bars(rules.filter((r) => Number(r.hits)).sort((a, b) => b.hits - a.hits).slice(0, 7).map((r) => [r.product || kwList(r).slice(0, 2).join(", ") || "har qanday izoh", Number(r.hits)]), " marta")}
    <h3 class="rep-h">🛏 Raqamlar mahsulot bo'yicha</h3>${bars(countBy(ph, (c) => c.product || "noma'lum").slice(0, 7))}
    <h3 class="rep-h">📥 Mijoz qayerdan keldi</h3>${bars(countBy(cs, (c) => VIA[c.via] || "boshqa"))}`;
  $("#repNote").textContent = `· so'nggi ${cs.length} ta suhbat bo'yicha`;
}

let phQ = "";
function renderPhones() {
  const box = $("#igPhones");
  if (!box) return;
  const q = phQ.toLowerCase();
  const list = convosAll.filter((c) => c.phone).filter((c) => !q || `${c.phone} ${c.username || ""} ${c.product || ""}`.toLowerCase().includes(q));
  $("#phCount").textContent = `· ${convosAll.filter((c) => c.phone).length} ta`;
  renderVideoGroups();
  box.innerHTML = list.length
    ? list
        .map(
          (c) => `<div class="ph-row"><div><b>${c.username ? "@" + esc(c.username) : "Mijoz"}</b>${c.product ? ` <span class="pill type">${esc(c.product)}</span>` : ""}<br><small>${esc(clipTxt(c.lastText || "", 80))}</small></div>
          <div style="text-align:right"><a href="tel:${esc(c.phone)}">${esc(c.phone)}</a><br><small>${when(c.lastAt)}</small></div></div>`
        )
        .join("")
    : `<p class="muted small">${q ? "Topilmadi" : "Hali raqam yo'q"}</p>`;
}
// Videolar bo'yicha: har bir qoida (video/avtorizatsiya) alohida tugma; tanlangani ostida o'sha videodan kelgan raqamlar
let vidSel = null;
function renderVideoGroups() {
  const box = $("#igVideoGroups");
  if (!box) return;
  if (!box.dataset.bound) {
    box.dataset.bound = "1";
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-vid]");
      if (!b) return;
      vidSel = b.dataset.vid;
      renderVideoGroups();
    });
  }
  const withPhone = convosAll.filter((c) => c.phone);
  const groups = new Map();
  withPhone.forEach((c) => {
    const r = rules.find((x) => x.id && x.id === c.ruleId);
    const key = r ? r.id : "_";
    if (!groups.has(key)) {
      const kw = (r ? r.keywords || "" : "").split(",").map((x) => x.trim()).filter((x) => x && x !== "*").join(", ") || "har qanday izoh";
      groups.set(key, { key, label: r ? [r.src, kw, r.product].filter(Boolean).join(" · ") : "Qoidasiz (boshqa)", items: [] });
    }
    groups.get(key).items.push(c);
  });
  const sorted = [...groups.values()].sort((a, b) => b.items.length - a.items.length);
  $("#vidCount").textContent = `· ${withPhone.length} ta raqam, ${sorted.length} guruh`;
  if (!sorted.length) {
    box.innerHTML = `<p class="muted small">Hali raqam yo'q</p>`;
    return;
  }
  if (!groups.has(vidSel)) vidSel = sorted[0].key;
  const cur = groups.get(vidSel);
  box.innerHTML =
    `<div style="display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 4px">${sorted
      .map((g) => {
        const on = g.key === vidSel;
        const st = `padding:8px 13px;border-radius:999px;border:1px solid ${on ? "#111" : "#d8d8d8"};background:${on ? "#111" : "#fff"};color:${on ? "#fff" : "#222"};font:inherit;font-size:13px;cursor:pointer`;
        return `<button type="button" data-vid="${esc(g.key)}" style="${st}">${esc(g.label)} <b>${g.items.length}</b></button>`;
      })
      .join("")}</div>` +
    `<h3 style="margin:14px 0 6px;font-size:15px">🎬 ${esc(cur.label)} <span class="pill">${cur.items.length} ta</span></h3>` +
    cur.items
      .sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0))
      .map(
        (c) => `<div class="ph-row"><div><b>${c.name ? esc(c.name) : c.username ? "@" + esc(c.username) : "Mijoz"}</b>${c.username ? ` <small class="muted">@${esc(c.username)}</small>` : ""}<br><small>${esc(c.address || "")}</small></div>
          <div style="text-align:right"><a href="tel:${esc(c.phone)}">${esc(c.phone)}</a><br><small>${when(c.lastAt)}</small></div></div>`
      )
      .join("");
}
const clipTxt = (t, n) => (t.length > n ? t.slice(0, n - 1) + "…" : t);

const STEP = { ask_phone: ["raqam kutilmoqda", "today"], done: ["raqam olindi", "ok"] };
function renderConvos(list) {
  $("#igConvos").innerHTML = list.length
    ? list
        .map((c) => {
          const st = STEP[c.step] || ["", ""];
          return `<div class="ig-row"><div><b>${c.username ? "@" + esc(c.username) : "Mijoz"}</b> ${c.phone ? `<a href="tel:${esc(c.phone)}">${esc(c.phone)}</a>` : ""}
            <div class="pills">${st[0] ? `<span class="pill ${st[1]}">${st[0]}</span>` : ""}${c.product ? `<span class="pill type">${esc(c.product)}</span>` : ""}</div>
            <small class="muted">${esc(c.lastText || "")}</small></div><small class="muted">${when(c.lastAt)}</small></div>`;
        })
        .join("")
    : `<p class="muted small">Hali suhbat yo'q. Bot yoqilgach, izoh yozganlar shu yerda ko'rinadi.</p>`;
}

const KIND = { komment: "💬", direct: "✉️", lid: "✅", xato: "⚠️", sozlama: "⚙️", "o'chiq": "⏸" };
function renderLog(list) {
  $("#igLog").innerHTML = list.length
    ? list.map((l) => `<div class="ig-log ${l.kind === "xato" ? "bad" : ""}"><small class="muted">${when(l.at)}</small> ${KIND[l.kind] || "•"} ${esc(l.text)}</div>`).join("")
    : `<p class="muted small">Jurnal bo'sh.</p>`;
}

async function checkStatus() {
  const box = $("#igStatus");
  box.textContent = "Tekshirilmoqda…";
  const r = await api("status");
  box.innerHTML = [
    `Token: <b>${esc(r.token || r.reason || "?")}</b>${r.username ? ` — @${esc(r.username)}` : ""}`,
    r.subscribed !== undefined ? `Webhook obunasi: <b>${esc(r.subscribed)}</b>` : "",
    r.savedAt ? `Token saqlangan: ${esc(r.savedAt.slice(0, 10))}` : "",
  ]
    .filter(Boolean)
    .join("<br>");
}

function bind() {
  $("#igEnabled").addEventListener("change", async (e) => {
    const on = e.target.checked;
    if (on && !confirm("Botni yoqasizmi? ChatPlace'dagi izoh avtomatlashtirishlari o'chirilgan bo'lishi kerak, aks holda mijozga ikki marta yoziladi.")) {
      e.target.checked = false;
      return;
    }
    await saveS({ enabled: on });
    toast(on ? "Bot yoqildi" : "Bot o'chirildi");
  });

  $("#igCheck").addEventListener("click", checkStatus);

  $("#igTokenForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button");
    btn.disabled = true;
    const r = await api("saveToken", { token: e.target.token.value.trim() });
    btn.disabled = false;
    if (!r.ok) return toast(r.reason || "Xato", "err");
    e.target.reset();
    toast(`Ulandi: @${r.username}${r.subscribe === "ok" ? "" : " (obuna: " + r.subscribe + ")"}`);
    checkStatus();
  });

  $("#igSecretForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = e.target.secret.value.trim();
    if (!/^[a-f0-9]{32}$/i.test(v)) return toast("App Secret 32 belgili bo'ladi (0-9, a-f)", "err");
    await saveS({ appSecret: v });
    e.target.reset();
    toast("App Secret saqlandi");
  });

  // 📋 Direct menyusi
  const sendIce = async (items) => {
    await saveS({ iceBreakers: items });
    const r = await api("ice", { bot: "main" });
    if (!r.ok) return toast("Instagram'ga yuborilmadi: " + (r.reason || "xato"), "err");
    await saveS({ iceSentAt: new Date().toISOString(), iceCount: r.count });
    toast(r.count ? `Direct menyusi yangilandi: ${r.count} ta tugma ✓` : "Direct menyusi o'chirildi");
  };
  $("#iceForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const items = [0, 1, 2, 3].map((i) => ({ question: f["q" + i].value.trim(), ruleId: f["r" + i].value, answer: f["a" + i].value.trim() })).filter((x) => x.question);
    if (!items.length) return toast("Kamida bitta tugma matnini yozing", "err");
    if (items.some((x) => !x.ruleId && !x.answer)) return toast("Qoida tanlanmagan tugmaga javob matnini yozing", "err");
    const b = f.querySelector("button[type=submit]");
    b.disabled = true;
    await sendIce(items).finally(() => ((b.disabled = false), b.blur()));
  });
  $("#iceOff").addEventListener("click", async () => {
    if (!confirm("Direct menyusini Instagram'dan olib tashlaysizmi?")) return;
    await saveS({ iceBreakers: [] });
    const r = await api("ice", { bot: "main" });
    if (!r.ok) return toast("O'chirilmadi: " + (r.reason || "xato"), "err");
    await saveS({ iceSentAt: "", iceCount: 0 });
    toast("Direct menyusi o'chirildi");
  });

  $("#igTextForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    await saveS({
      commentReplies: f.commentReplies.value.split("\n").map((s) => s.trim()).filter(Boolean),
      askPhone: f.askPhone.value.trim() || DEFAULTS.askPhone,
      askAgain: f.askAgain.value.trim() || DEFAULTS.askAgain,
      thanks: f.thanks.value.trim() || DEFAULTS.thanks,
      known: f.known.value.trim() || DEFAULTS.known,
      defaultDm: f.defaultDm.value.trim() || DEFAULTS.defaultDm,
      account: f.account.value.trim().replace(/^@/, "") || DEFAULTS.account,
      replyAll: f.replyAll.checked,
    });
    f.querySelector("button").blur();
    toast("Matnlar saqlandi");
  });

  picker = postPicker($("#igRuleForm"), (action) => api(action));
  $("#igRuleForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const data = {
      keywords: f.keywords.value.trim(),
      product: f.product.value.trim(),
      src: f.src.value.trim(),
      dm: f.dm.value.trim(),
      cardTitle: f.cardTitle.value.trim(),
      cardText: f.cardText.value.trim(),
      btn: f.btn.value.trim(),
      link: f.link.value.trim(),
      gate: f.gate.checked,
      videoUrl: f.videoUrl.value.trim(),
    };
    if (data.gate && !data.videoUrl) return toast("Video havolasini yozing", "err");
    if (formImg !== null) Object.assign(data, { img: formImg, imgV: Date.now() });
    picker.read(data);
    if (!data.keywords) return toast(data.media ? "Kalit so'z yozing yoki \"har qanday izohga javob\" ni belgilang" : "Kalit so'z yozing yoki post tanlang", "err");
    if (!data.dm) return toast("Direct xabarini yozing", "err");
    if (f.id.value) await updateDoc(doc(db, "igRules", f.id.value), { ...data, updatedAt: serverTimestamp() });
    else await addDoc(collection(db, "igRules"), { ...data, active: true, hits: 0, createdAt: serverTimestamp() });
    f.reset();
    f.id.value = "";
    setPreview("", true);
    closeRuleForm();
    toast("Saqlandi");
  });
  $("#igRuleForm").addEventListener("reset", (e) => setTimeout(() => ((e.target.id.value = ""), setPreview("", true), picker.reset())));

  // yon menyu
  // telefonda: ☰ bosilsa menyu yondan suriladi, bo'lim tanlansa yopiladi
  const igx = $(".igx");
  const menu = (open) => {
    igx.classList.toggle("open", open);
    $("#igxBack").hidden = !open;
    $("#igxMenu").setAttribute("aria-expanded", String(open));
  };
  $("#igxMenu").addEventListener("click", () => menu(true));
  $("#igxClose").addEventListener("click", () => menu(false));
  $("#igxBack").addEventListener("click", () => menu(false));
  $("#igxNav").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-sec]");
    if (!b) return;
    showSec(b.dataset.sec);
    menu(false);
    window.scrollTo({ top: 0 });
  });
  showSec(sec);
  $("#phSearch").addEventListener("input", (e) => {
    phQ = e.target.value.trim();
    renderPhones();
  });
  $("#phCopy").addEventListener("click", async () => {
    const rows = convosAll.filter((c) => c.phone).map((c) => [c.phone, c.username ? "@" + c.username : "", c.product || "", dayOf(c.lastAt)].join("\t"));
    try {
      await navigator.clipboard.writeText(rows.join("\n"));
      toast(`${rows.length} ta raqam nusxalandi — Excel/Sheets'ga qo'ying`);
    } catch (_) {
      toast("Nusxalab bo'lmadi", "err");
    }
  });

  // ❓ Savollar: javob berish, shablonni tahrirlash, o'chirish, qo'lda qo'shish
  const qSubmit = async (e) => {
    const f = e.target.closest("form[data-q]");
    if (!f) return;
    e.preventDefault();
    const answer = f.answer.value.trim();
    if (!answer) return toast("Javobni yozing", "err");
    const b = f.querySelector("button[type=submit]");
    b.disabled = true;
    const r = await api("qAnswer", { bot: "main", id: f.dataset.q, answer, q: f.q ? f.q.value.trim() : undefined, send: !f.dataset.faq && !!(f.send && f.send.checked), faq: f.faq.checked }).catch((err) => ({ ok: false, reason: err.message }));
    b.disabled = false;
    b.blur();
    if (!r.ok) return toast(r.reason || "Saqlanmadi", "err");
    toast(r.sent === "ok" ? "✅ Mijozga yuborildi va saqlandi" : r.sent ? "Saqlandi, lekin yuborilmadi: " + r.sent : "✅ Saqlandi");
  };
  $("#qNew").addEventListener("submit", qSubmit);
  $("#qFaq").addEventListener("submit", qSubmit);
  const qDel = async (e) => {
    const b = e.target.closest("[data-q-del]");
    if (!b || !confirm("O'chirilsinmi?")) return;
    const r = await api("qDel", { bot: "main", id: b.dataset.qDel });
    if (!r.ok) toast(r.reason || "O'chmadi", "err");
  };
  $("#qNew").addEventListener("click", qDel);
  $("#qFaq").addEventListener("click", qDel);
  $("#qSearch").addEventListener("input", (e) => {
    qQ = e.target.value.trim();
    renderQs();
  });
  $("#qAddBtn").addEventListener("click", () => ($("#qAddForm").hidden = false));
  $("#qAddCancel").addEventListener("click", () => (($("#qAddForm").hidden = true), $("#qAddForm").reset()));
  $("#qAddForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const r = await api("qAdd", { bot: "main", q: f.q.value.trim(), answer: f.answer.value.trim() });
    if (!r.ok) return toast(r.reason || "Saqlanmadi", "err");
    f.reset();
    f.hidden = true;
    toast("📚 Shablon qo'shildi");
  });

  // filtr, qidiruv, yangi qoida
  $("#kwTabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-kw-tab]");
    if (!b) return;
    kwTab = b.dataset.kwTab;
    renderRules();
  });
  $("#kwSearch").addEventListener("input", (e) => {
    kwQ = e.target.value.trim();
    renderRules();
  });
  $("#kwNew").addEventListener("click", () => {
    const f = $("#igRuleForm");
    f.reset();
    setTimeout(() => openRuleForm("➕ Yangi qoida"));
  });
  $("#kwClose").addEventListener("click", closeRuleForm);

  $("#igImgFile").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      let url = await compressImage(file, 1080, 0.82);
      if (url.length > 700000) url = await compressImage(file, 800, 0.72);
      setPreview(url);
      toast("Rasm tayyor — \"Saqlash\" ni bosing");
    } catch (err) {
      toast(err.message, "err");
    }
  });
  $("#igImgDel").addEventListener("click", () => setPreview(""));

  $("#igRules").addEventListener("click", async (e) => {
    const t = e.target.closest("button") || e.target;
    if (t.id === "igSeed") {
      t.disabled = true;
      for (const s of SAMPLES) await addDoc(collection(db, "igRules"), { ...s, active: true, hits: 0, createdAt: serverTimestamp() });
      return toast("Namuna qoidalar qo'shildi — matnlarini tekshirib chiqing");
    }
    const edit = t.dataset.igEdit;
    if (edit) {
      const r = rules.find((x) => x.id === edit);
      const f = $("#igRuleForm");
      f.id.value = r.id;
      f.keywords.value = r.keywords || "";
      f.product.value = r.product || "";
      f.src.value = r.src || "";
      f.dm.value = r.dm || "";
      f.cardTitle.value = r.cardTitle || "";
      f.cardText.value = r.cardText || "";
      f.btn.value = r.btn || "";
      f.link.value = r.link || "";
      f.gate.checked = !!r.gate;
      f.videoUrl.value = r.videoUrl || "";
      setPreview(r.img || "", true);
      picker.fill(r);
      openRuleForm("✏️ Qoidani o'zgartirish: " + (r.product || kwList(r).slice(0, 2).join(", ") || "qoida"));
    }
    const del = t.dataset.igDel;
    if (del && confirm("Bu qoidani o'chirasizmi?")) await deleteDoc(doc(db, "igRules", del));
  });
  $("#igRules").addEventListener("change", (e) => {
    const id = e.target.dataset.igActive;
    if (id) updateDoc(doc(db, "igRules", id), { active: e.target.checked });
  });
}

// ---------- 👥 Bot panellari (boshqa akkauntlar) ----------
const CLIENT_DEFAULTS = {
  ...DEFAULTS,
  account: "",
  askPhone: "Yana ham to'liqroq ma'lumot olish uchun telefon raqamingizni shu yerga qoldiring, o'zimiz sizga qo'ng'iroq qilamiz",
  askAgain: "Mahsulot haqida yana savollaringiz bo'lsa, bemalol shu yerga yozishingiz mumkin yoki telefon raqamingizni qoldiring",
};
let clients = [];
// Sinov / to'lov muddati yorlig'i
function planPill(c) {
  const until = c.paidUntil || c.trialUntil;
  if (!until) return "";
  const ms = Date.parse(until), left = Math.ceil((ms - Date.now()) / 864e5);
  const d = new Date(ms), dt = `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}`;
  if (left <= 0) return `<span class="pill late">${c.paidUntil ? "to'lov" : "sinov"} tugagan (${dt})</span>`;
  return c.paidUntil ? `<span class="pill ok">to'langan · ${dt} gacha</span>` : `<span class="pill today">sinov · ${left} kun qoldi</span>`;
}
function renderClients(list) {
  clients = list.sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
  $("#igClientCount").textContent = clients.length ? `(${clients.length})` : "";
  $("#igClients").innerHTML = clients.length
    ? clients
        .map(
          (c) => `<div class="ig-row"><div>
          <b>${esc(c.name || c.email)}</b> <small class="muted">${esc(c.email || "")}${c.phone ? " · " + esc(c.phone) : ""}${c.instagram && !c.username ? " · @" + esc(c.instagram) : ""}</small>
          <div class="pills">
            ${c.username ? `<span class="pill ok">@${esc(c.username)} ulangan</span>` : `<span class="pill today">akkaunt ulanmagan</span>`}
            ${c.ownApp ? `<span class="pill acc">o'z Meta ilovasi</span>` : ""}
            ${planPill(c)}${c.selfSignup ? `<span class="pill acc">saytdan</span>` : ""}
            ${c.active === false ? `<span class="pill late">to'xtatilgan</span>` : c.enabled ? `<span class="pill ok">bot yoqilgan</span>` : `<span class="pill">bot o'chiq</span>`}
          </div>
          <div class="btn-row">
            <button type="button" class="btn btn-line btn-sm" data-cl-copy="${c.id}">🔗 Havola va login</button>
            <button type="button" class="btn btn-line btn-sm" data-cl-pay="${c.id}">💳 +30 kun</button>
            <button type="button" class="btn btn-line btn-sm" data-cl-toggle="${c.id}">${c.active === false ? "▶️ Qayta yoqish" : "⏸ To'xtatish"}</button>
            <button type="button" class="btn btn-red btn-sm" data-cl-del="${c.id}">O'chirish</button>
          </div></div></div>`
        )
        .join("")
    : `<p class="muted small">Hali alohida panel ochilmagan.</p>`;
}

function bindClients() {
  $("#igClientForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = f.querySelector("button");
    btn.disabled = true;
    try {
      const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${firebaseConfig.apiKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: f.email.value.trim(), password: f.password.value, returnSecureToken: false }),
      });
      let j = await r.json();
      // Avvalgi urinishda login ochilib, panel saqlanmay qolgan bo'lsa — o'sha email+parol bilan topamiz
      if (!j.localId && j.error && j.error.message === "EMAIL_EXISTS") {
        const r2 = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${firebaseConfig.apiKey}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: f.email.value.trim(), password: f.password.value, returnSecureToken: false }),
        });
        j = await r2.json();
        if (!j.localId) throw new Error("Bu email band, parol mos kelmadi — boshqa email yozing");
      }
      if (!j.localId) throw new Error((j.error && j.error.message) || "Foydalanuvchi ochilmadi");
      await setDoc(doc(db, "igBots", j.localId), { ...CLIENT_DEFAULTS, name: f.name.value.trim(), email: f.email.value.trim(), active: true, enabled: false, createdAt: serverTimestamp() });
      alert(`Bot paneli ochildi.\n\nKirish: furnipart-shop.vercel.app/igbot\nEmail: ${f.email.value.trim()}\nParol: ${f.password.value}\n\nShu ma'lumotni akkaunt egasiga yuboring.`);
      f.reset();
    } catch (err) {
      toast(err.message, "err");
    }
    btn.disabled = false;
  });
  $("#igClients").addEventListener("click", async (e) => {
    const t = e.target;
    const c = clients.find((x) => x.id === (t.dataset.clCopy || t.dataset.clToggle || t.dataset.clDel || t.dataset.clPay));
    if (!c) return;
    if (t.dataset.clPay) {
      // To'lov qabul qilindi: muddat tugamagan bo'lsa ustiga, tugagan bo'lsa bugundan +30 kun
      const base = Math.max(Date.now(), Date.parse(c.paidUntil || c.trialUntil || 0) || 0);
      const until = new Date(base + 30 * 864e5).toISOString();
      if (!confirm(`"${c.name || c.email}" — to'lov qabul qilindimi?\nTarif ${until.slice(0, 10)} gacha uzaytiriladi.`)) return;
      await setDoc(doc(db, "igBots", c.id), { paidUntil: until, active: true }, { merge: true });
      toast("Tarif uzaytirildi: " + until.slice(0, 10) + " gacha");
      return;
    }
    if (t.dataset.clCopy) {
      const txt = `Instagram bot paneli\nKirish: https://furnipart-shop.vercel.app/igbot\nEmail: ${c.email}\nParol: (sizga berilgan parol)`;
      try {
        await navigator.clipboard.writeText(txt);
        toast("Havola va login nusxalandi");
      } catch (_) {
        alert(txt);
      }
    }
    if (t.dataset.clToggle) await setDoc(doc(db, "igBots", c.id), { active: c.active === false }, { merge: true });
    if (t.dataset.clDel && confirm(`"${c.name}" panelini o'chirasizmi? Uning boti to'xtaydi, kalit so'zlari o'chadi.`)) {
      await setDoc(doc(db, "igBots", c.id), { active: false, enabled: false }, { merge: true });
      await deleteDoc(doc(db, "crmSettings", "igtoken_" + c.id)).catch(() => {}); // Instagram tokeni ham o'chadi
      await deleteDoc(doc(db, "igBots", c.id));
      toast("Panel o'chirildi (login endi ishlamaydi)");
    }
  });
}

const fail = (sel) => (err) => {
  console.error(err);
  $(sel).innerHTML = `<p class="danger small">O'qib bo'lmadi. Firebase → Firestore → Rules bo'limiga yangi <code>firestore.rules</code> faylini qo'yib, "Publish" bosing.</p>`;
};

async function start() {
  unsub.forEach((u) => u());
  // Birinchi marta: standart matnlar va Meta uchun maxfiy verify token
  try {
    const snap = await getDoc(doc(db, "crmSettings", "igbot"));
    const cur = snap.exists() ? snap.data() : {};
    if (!cur.verifyToken) await saveS({ ...DEFAULTS, ...cur, verifyToken: "furnipart-" + crypto.randomUUID().slice(0, 13) });
    // eski 3 ta javob qolgan bo'lsa — 15 ta turli variantga almashtiramiz
    const OLD3 = "Assalom alekum direktga yozdim|Lichkezga yozdik tekshirib koring|Mahsulot haqida malumotlar yozdik";
    if ((cur.commentReplies || []).join("|") === OLD3) await saveS({ commentReplies: DEFAULTS.commentReplies });
    const upd = {};
    if (cur.askPhone === "Ma'lumotni sizga yuborishimiz uchun raqamingizni tashlab bering") upd.askPhone = DEFAULTS.askPhone;
    if (["Raqamingizni yozib yuboring, masalan 90 123 45 67", "To'liq ma'lumot berishimiz uchun telefon raqamingizni yozib qoldiring, masalan 90 123 45 67. Yoki o'zingiz +998 91 125 90 00 raqamiga qo'ng'iroq qilishingiz mumkin"].includes(cur.askAgain)) upd.askAgain = DEFAULTS.askAgain;
    // 🚚 Dastavka qoidasi (2026-12-10): Vodiy bepul, lekin shoshilinch emas — yo'nalish bo'yicha birga olib boriladi
    if (!cur.kbDelivery2) {
      const kb = String(cur.aiPrompt || "").trim();
      if (!/srochniy|shoshilinch/i.test(kb)) upd.aiPrompt = (kb ? kb + "\n\n" : "") + DLV_LINE;
      upd.kbDelivery2 = true;
    }
    if (Object.keys(upd).length) await saveS(upd);
  } catch (e) {
    console.error(e);
  }
  unsub = [
    onSnapshot(doc(db, "crmSettings", "igbot"), (d) => {
      S = { ...DEFAULTS, ...(d.data() || {}) };
      renderSettings();
    }),
    onSnapshot(
      query(collection(db, "igRules"), orderBy("createdAt", "asc")),
      (snap) => {
        rules = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => !r.bot || r.bot === "main"); // boshqa panellarniki emas
        renderRules();
      },
      fail("#igRules")
    ),
    onSnapshot(
      query(collection(db, "igConvos"), orderBy("lastAt", "desc"), limit(500)),
      (snap) => {
        convosAll = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => !c.bot || c.bot === "main");
        renderConvos(convosAll.slice(0, 30));
        renderReport();
        renderPhones();
      },
      fail("#igConvos")
    ),
    onSnapshot(
      query(collection(db, "igQuestions"), orderBy("at", "desc"), limit(400)),
      (snap) => {
        qs = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((q) => q.bot === "main");
        renderQs();
      },
      () => ($("#qNew").innerHTML = `<p class="danger small">Savollarni o'qib bo'lmadi. Firebase → Firestore → Rules ga yangi <code>firestore.rules</code> ni qo'yib, Publish bosing.</p>`)
    ),
    onSnapshot(collection(db, "igBots"), (snap) => renderClients(snap.docs.map((d) => ({ id: d.id, ...d.data() }))), fail("#igClients")),
    onSnapshot(query(collection(db, "igLog"), orderBy("at", "desc"), limit(40)), (snap) => renderLog(snap.docs.map((d) => d.data())), fail("#igLog")),
  ];
}

let bound = false;
onAuthStateChanged(auth, (user) => {
  if (user && ADMIN_UIDS.includes(user.uid)) {
    if (!bound) {
      bind();
      bindClients();
      bound = true;
    }
    start();
  } else {
    unsub.forEach((u) => u());
    unsub = [];
  }
});
