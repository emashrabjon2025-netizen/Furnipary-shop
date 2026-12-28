// /igbot — mijoz (akkaunt egasi) uchun alohida Instagram bot paneli.
// Har bir foydalanuvchining o'z boti: bot id = Firebase UID. Sozlamalar igBots/<uid>,
// qoidalar igRules (bot == uid), lidlar igLeads (bot == uid), jurnal igBotLogs/<uid>.
import { db, auth, collection, doc, setDoc, addDoc, updateDoc, deleteDoc, query, where, onSnapshot, serverTimestamp, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "./firebase.js";
import { toast, compressImage } from "./util.js";
import { mountAi } from "./igbot-ai.js?v=8";
import { postPicker, postBadge } from "./igbot-post.js";

// Meta ilovasi (FURNIPARTavtobot) va "Unified login" konfiguratsiyasi
const APP_ID = "3449082571930208";
const CONFIG_ID = "29420018454326014";
const REDIRECT = "https://furnipart-shop.vercel.app/igbot";

const DEFAULTS = {
  enabled: false,
  replyAll: false,
  commentReplies: ["Assalom alekum direktga yozdim", "Lichkezga yozdik tekshirib koring", "Mahsulot haqida malumotlar yozdik", "Direktingizni tekshiring, malumot yubordik", "Javobni lichkaga tashladik", "Narx va malumotlarni direktga yozdik", "Salom, sizga direktda yozdik", "Lichkani ochib koring, yozib qoydik", "Qiziqishingiz uchun rahmat, direktga yozdik", "Batafsil malumot lichkada", "Direktga qarang, hammasini yozdik", "Yozdik, direktni tekshirib qoying", "Assalomu alaykum, malumotlar lichkangizda", "Sizga xabar yubordik, direktni koring", "Javobni direktga yozdim, korib qoying"],
  defaultDm: "Assalomu alaykum! Mahsulot haqida ma'lumotlarni yuboramiz.",
  askPhone: "Yana ham to'liqroq ma'lumot olish uchun telefon raqamingizni shu yerga qoldiring, o'zimiz sizga qo'ng'iroq qilamiz",
  askAgain: "Mahsulot haqida yana savollaringiz bo'lsa, bemalol shu yerga yozishingiz mumkin yoki telefon raqamingizni qoldiring",
  thanks: "Rahmat! Raqamingizni oldik, tez orada siz bilan bog'lanamiz",
  known: "Raqamingiz bizda bor, tez orada siz bilan bog'lanamiz",
};
const FB_KEY = "AIzaSyDrbB7ppT6vSccAl1CLMdVhcmzg7Tyj1zU";
const PAY_TG = "https://t.me/the_D_I_Y_O_R";
const PAY_TEL = "+998 90 232 71 58";
const STATUSES = ["Yangi", "Bog'lanildi", "O'ylab ko'radi", "Sotildi", "Rad etdi"];

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const pad = (n) => String(n).padStart(2, "0");
const when = (ms) => {
  if (!ms) return "";
  const d = new Date(Number(ms));
  const t = new Date().toDateString() === d.toDateString();
  return (t ? "" : `${pad(d.getDate())}.${pad(d.getMonth() + 1)} `) + `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

let uid = null;
let S = { ...DEFAULTS };
let rules = [];
let leads = [];
let leadFilter = "open";
let unsub = [];
let formImg = null;
let picker = null; // 📌 post tanlash
let conn = { connected: false }; // oxirgi status javobi

// ---------- server ----------
async function api(action, extra = {}) {
  const idToken = await auth.currentUser.getIdToken();
  const r = await fetch("/api/ig", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client: { idToken, action, ...extra } }) });
  return r.json().catch(() => ({ ok: false, reason: "server javob bermadi" }));
}
const saveS = (data) => updateDoc(doc(db, "igBots", uid), data);

// ---------- ulanish ----------
function loginUrl() {
  const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
  try {
    sessionStorage.setItem("igState", state);
  } catch (_) {}
  return `https://www.facebook.com/dialog/oauth?client_id=${APP_ID}&config_id=${CONFIG_ID}&display=page&redirect_uri=${encodeURIComponent(REDIRECT)}&response_type=code&override_default_response_type=true&state=${state}`;
}

async function refreshConn() {
  const r = await api("status");
  const box = $("#connBox");
  if (!r.ok) {
    box.innerHTML = `<span class="danger">${esc(r.reason || "Xato")}</span>`;
    return;
  }
  conn = r;
  renderPlan(r);
  renderSteps();
  const on = !!r.connected;
  $("#connWays").hidden = on;
  $("#disconnectBtn").hidden = !on && !r.ownApp;
  $("#enabledBox").hidden = !on;
  box.innerHTML = on
    ? `Ulangan: <b>@${esc(r.username)}</b> ✓${r.ownApp ? " <small>(o'z Meta ilovangiz orqali)</small>" : ""}<br><small>Kalit so'zlarni qo'shing, matnlarni tekshiring va "Bot yoqilgan"ni belgilang.</small>`
    : r.error
      ? `<span class="danger">Ulanish uzilgan: ${esc(r.error)}</span> — tokenni yangilab qayta ulang.`
      : "Hali Instagram akkaunt ulanmagan.";
  if (r.error) $("#connWays").hidden = false;
  // O'z ilovasi: webhook uchun kerakli ma'lumotlar va obuna holati
  const hook = $("#hookBox");
  hook.hidden = !r.ownApp;
  if (r.ownApp) {
    const need = ["comments", "messages", "messaging_postbacks"];
    const have = String(r.subscribed || "").split(/,\s*/);
    const miss = need.filter((f) => !have.includes(f));
    hook.innerHTML = `<b>🔗 Meta → 3. Настройте Webhooks</b>
      <span>Callback URL: <code>${esc(r.callback)}</code> <button type="button" class="btn btn-line btn-sm" data-copy="${esc(r.callback)}">Nusxa</button></span>
      <span>Verify token: <code>${esc(r.verifyToken)}</code> <button type="button" class="btn btn-line btn-sm" data-copy="${esc(r.verifyToken)}">Nusxa</button></span>
      <span>Yoqilishi kerak: <code>comments</code>, <code>messages</code>, <code>messaging_postbacks</code></span>
      ${on ? (miss.length ? `<span class="danger">Akkaunt obunasida yetishmayapti: ${miss.join(", ")} — Meta'da 2-qadamdagi "Подписка на Webhooks" ni yoqing.</span>` : `<span class="pill ok">✓ Akkaunt obunasi joyida</span>`) : ""}
      <small class="muted">Webhook'ni sozlagach, Meta'da <b>comments</b> yonidagi "Тестировать" ni bosing — Jurnalda yozuv paydo bo'lsa, hammasi ishlayapti.</small>`;
  }
}

async function finishConnect() {
  const p = new URLSearchParams(location.search);
  if (!p.get("code") && !p.get("error")) return;
  history.replaceState(null, "", "/igbot");
  if (p.get("error")) return toast("Instagram ruxsat berilmadi", "err");
  let ok = true;
  try {
    ok = !sessionStorage.getItem("igState") || sessionStorage.getItem("igState") === p.get("state");
  } catch (_) {}
  if (!ok) return toast("Xavfsizlik tekshiruvi o'tmadi — qayta urinib ko'ring", "err");
  $("#connBox").textContent = "Ulanmoqda…";
  const r = await api("connect", { code: p.get("code") });
  if (!r.ok) return toast(r.reason || "Ulanmadi", "err"), refreshConn();
  toast(`Ulandi: @${r.username}`);
  refreshConn();
}

// ---------- sinov / to'lov va boshlash qadamlari ----------
function fmtDate(iso) {
  const d = new Date(iso);
  return isNaN(d) ? "" : `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}
function renderPlan(r) {
  const box = $("#planBox");
  if (!r.until) return (box.hidden = true);
  box.hidden = false;
  const pay = `<a class="btn btn-sm btn-dark" href="${PAY_TG}" target="_blank" rel="noopener">To'lov uchun yozish</a>`;
  if (r.expired) {
    box.className = "plan-box over";
    box.innerHTML = `<span><b>${r.plan === "paid" ? "To'lov muddati" : "10 kunlik sinov"} tugadi</b> — bot to'xtatildi. Davom ettirish uchun bog'laning: ${PAY_TEL}</span>${pay}`;
  } else if (r.plan === "paid") {
    box.className = "plan-box paid";
    box.innerHTML = `<span>✅ Tarif faol — <b>${fmtDate(r.until)}</b> gacha (${r.left} kun)</span>`;
  } else {
    box.className = "plan-box trial";
    box.innerHTML = `<span>🎁 Bepul sinov: <b>${r.left} kun qoldi</b> (${fmtDate(r.until)} gacha)</span>${r.left <= 3 ? pay : ""}`;
  }
}
function renderSteps() {
  const steps = [
    [!!conn.connected, "Instagram akkauntni ulang", "connPanel"],
    [rules.length > 0, "Kalit so'z va Direct xabarini yozing", "rules"],
    [!!S.enabled, "«Bot yoqilgan»ni belgilang", "connPanel"],
  ];
  const done = steps.every((x) => x[0]);
  $("#startBox").hidden = done;
  if (done) return;
  const cur = steps.findIndex((x) => !x[0]);
  $("#startSteps").innerHTML = steps
    .map(([ok, t, go], i) => `<li class="${ok ? "done" : i === cur ? "now" : ""}"><b>${ok ? "✓" : i + 1}</b><span>${t}</span>${!ok && i === cur ? `<a href="#" class="btn btn-sm btn-line" data-step="${go}" style="margin-left:auto">Ochish</a>` : ""}</li>`)
    .join("");
}

// ---------- ko'rinish ----------
let renderAi = null;
function renderSettings() {
  if (!renderAi) renderAi = mountAi($("#igAiBox"), { api, save: saveS });
  renderAi(S);
  renderSteps();
  $("#igEnabled").checked = !!S.enabled;
  $("#igState").textContent = S.enabled ? "YOQILGAN" : "O'CHIQ";
  $("#igState").className = "pill " + (S.enabled ? "ok" : "late");
  $("#meName").textContent = S.name || (S.account ? "@" + S.account : "panel");
  const f = $("#igTextForm");
  if (document.activeElement && f.contains(document.activeElement)) return;
  f.commentReplies.value = (S.commentReplies || []).join("\n");
  const n = (S.commentReplies || []).filter(Boolean).length;
  $("#igReplyCount").innerHTML = n >= 10 ? `${n} ta variant — ketma-ket takrorlanmaydi ✓` : `<span class="danger">${n} ta variant — kamida 10 ta yozing, aks holda Instagram spam deb bilishi mumkin</span>`;
  ["askPhone", "askAgain", "thanks", "known", "defaultDm"].forEach((k) => (f[k].value = S[k] || ""));
  f.replyAll.checked = !!S.replyAll;
}

function renderRules() {
  renderSteps();
  $("#igRules").innerHTML = rules.length
    ? rules
        .map(
          (r) => `<div class="ig-rule ${r.active === false ? "off" : ""}">
          <div class="ig-rule-top"><b>${esc(String(r.keywords || "").split(",").map((x) => x.trim()).filter((x) => x && x !== "*").join(", ") || "har qanday izoh")}</b><span class="pill">${Number(r.hits) || 0} marta</span></div>
          ${postBadge(r)}
          ${r.img ? `<div><img class="ig-rule-img" src="${r.img}" alt="" /><span class="pill ok">🖼 rasmli karta</span> <small class="muted">${esc(r.cardTitle || r.product || "")}</small></div>` : ""}
          ${r.product ? `<span class="pill type">${esc(r.product)}</span>` : ""}
          <p class="small muted">${esc(r.dm).slice(0, 160)}</p>
          <div class="btn-row">
            <label class="switch small"><input type="checkbox" data-active="${r.id}" ${r.active === false ? "" : "checked"}> faol</label>
            <button type="button" class="btn btn-line btn-sm" data-edit="${r.id}">✏️ O'zgartirish</button>
            <button type="button" class="btn btn-red btn-sm" data-del="${r.id}">O'chirish</button>
          </div>
        </div>`
        )
        .join("")
    : `<p class="muted small">Hali kalit so'z yo'q. Pastdagi formadan birinchisini qo'shing — masalan: <b>narx, qancha, info</b>.</p>`;
}

function renderLeads() {
  const open = leads.filter((l) => !["Sotildi", "Rad etdi"].includes(l.status));
  $("#nLeads").textContent = open.filter((l) => (l.status || "Yangi") === "Yangi").length || "";
  const list = leadFilter === "all" ? leads : leadFilter === "open" ? open : leads.filter((l) => l.status === leadFilter);
  // Guruhlash: manba + qoida (har bir video / avtorizatsiya alohida). Eski lidlarda manba yo'q.
  const groups = new Map();
  list.forEach((l) => {
    const k = l.src || l.ruleName ? `${l.src || "Manba yo'q"} · ${l.ruleName || "Noma'lum qoida"}` : "Eski lidlar (manbasiz)";
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(l);
  });
  const row = (l) => {
    const digits = String(l.phone || "").replace(/\D/g, "");
    return `<div class="ig-row"><div>
            <b>${l.username ? "@" + esc(l.username) : "Mijoz"}</b> <a href="tel:${esc(l.phone)}">${esc(l.phone)}</a>
            <span class="ct-links"><a class="icon-btn" href="tel:${esc(l.phone)}" title="Qo'ng'iroq">📞</a><a class="icon-btn" href="https://t.me/+${digits}" target="_blank" rel="noopener" title="Telegram">✈️</a></span>
            <div class="pills">${l.product ? `<span class="pill type">${esc(l.product)}</span>` : ""}</div>
            <small class="muted">${esc(l.name ? l.name + (l.address ? ", " + l.address : "") : "")} ${esc(l.note || "")}</small>
            <div class="chips">${STATUSES.map((s) => `<button type="button" class="chip ${(l.status || "Yangi") === s ? "on" : ""}" data-lead="${l.id}" data-st="${esc(s)}">${esc(s)}</button>`).join("")}</div>
          </div><small class="muted">${when(l.at)}</small></div>`;
  };
  $("#leadList").innerHTML = list.length
    ? [...groups]
        .map(([k, items]) => `<h3 class="lead-group" style="margin:14px 0 6px;font-size:15px">${esc(k)} <span class="pill">${items.length}</span></h3>` + items.map(row).join(""))
        .join("")
    : `<p class="muted small">${leadFilter === "open" ? "Hozircha ochiq lid yo'q. Bot ulanib, yoqilgach mijozlar raqami shu yerga tushadi." : "Bu bo'limda lid yo'q."}</p>`;
}

const STEP = { ask_phone: ["raqam kutilmoqda", "today"], done: ["raqam olindi", "ok"], card: ["karta yuborildi", "today"] };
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
    : `<p class="muted small">Hali suhbat yo'q.</p>`;
}

const KIND = { komment: "💬", direct: "✉️", lid: "✅", xato: "⚠️", sozlama: "⚙️", "o'chiq": "⏸" };
function renderLog(items) {
  $("#igLog").innerHTML = items.length
    ? items.map((l) => `<div class="ig-log ${l.kind === "xato" ? "bad" : ""}"><small class="muted">${when(l.at)}</small> ${KIND[l.kind] || "•"} ${esc(l.text)}</div>`).join("")
    : `<p class="muted small">Jurnal bo'sh.</p>`;
}

function setPreview(url, initial = false) {
  formImg = initial ? null : url;
  const img = $("#igImgPrev");
  img.hidden = !url;
  if (url) img.src = url;
  else img.removeAttribute("src");
  $("#igImgDel").hidden = !url;
}

// ---------- hodisalar ----------
function bind() {
  $$("#tabs .tab").forEach((t) =>
    t.addEventListener("click", () => {
      $$("#tabs .tab").forEach((x) => x.classList.toggle("on", x === t));
      $$(".pane").forEach((p) => (p.hidden = p.id !== "v-" + t.dataset.v));
    })
  );
  $("#leadFilter").addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]");
    if (!b) return;
    leadFilter = b.dataset.f;
    $$("#leadFilter .chip").forEach((x) => x.classList.toggle("on", x === b));
    renderLeads();
  });
  $("#leadList").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-lead]");
    if (!b) return;
    await updateDoc(doc(db, "igLeads", b.dataset.lead), { status: b.dataset.st, updatedAt: serverTimestamp() }).catch((err) => toast(err.message, "err"));
  });

  $("#connectBtn").addEventListener("click", () => (location.href = loginUrl()));
  $("#ownAppForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = f.querySelector("button");
    btn.disabled = true;
    btn.textContent = "Tekshirilmoqda…";
    const r = await api("ownApp", { appId: f.appId.value.trim(), appSecret: f.appSecret.value.trim(), token: f.token.value.trim() });
    btn.disabled = false;
    btn.textContent = "Ulash";
    if (!r.ok) return toast(r.reason || "Ulanmadi", "err");
    f.reset();
    toast(`Ulandi: @${r.username}. Endi webhook'ni sozlang (pastdagi sariq blok)`);
    refreshConn();
  });
  document.addEventListener("click", async (e) => {
    const c = e.target.closest("[data-copy]");
    if (c) {
      try {
        await navigator.clipboard.writeText(c.dataset.copy);
        toast("Nusxalandi");
      } catch (_) {
        prompt("Nusxa oling:", c.dataset.copy);
      }
    }
    const g = e.target.closest("[data-goto]");
    if (g) {
      e.preventDefault();
      $(`#tabs .tab[data-v="${g.dataset.goto}"]`).click();
      $("#tabs").scrollIntoView({ behavior: "smooth" });
    }
  });
  $("#disconnectBtn").addEventListener("click", async () => {
    if (!confirm("Instagram akkauntni botdan uzasizmi? Bot to'xtaydi (kalit so'zlar va lidlar saqlanib qoladi).")) return;
    const r = await api("disconnect");
    if (!r.ok) return toast(r.reason || "Xato", "err");
    toast("Akkaunt uzildi");
    refreshConn();
  });
  $("#igEnabled").addEventListener("change", async (e) => {
    const on = e.target.checked;
    if (on && !rules.some((r) => r.active !== false)) {
      e.target.checked = false;
      return toast("Avval kamida bitta kalit so'z qo'shing", "err");
    }
    if (on && !confirm("Botni yoqasizmi? Boshqa avtojavob xizmati (masalan ChatPlace) shu akkauntda yoqilgan bo'lsa, uni o'chiring — aks holda mijozga ikki marta yoziladi.")) {
      e.target.checked = false;
      return;
    }
    await saveS({ enabled: on });
    toast(on ? "Bot yoqildi" : "Bot o'chirildi");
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
      bot: uid,
    };
    if (data.gate && !data.videoUrl) return toast("Video havolasini yozing", "err");
    if (formImg !== null) Object.assign(data, { img: formImg, imgV: Date.now() });
    picker.read(data);
    if (!data.keywords) return toast(data.media ? "Kalit so'z yozing yoki \"har qanday izohga javob\" ni belgilang" : "Kalit so'z yozing yoki post tanlang", "err");
    if (!data.dm) return toast("Direct xabarini yozing", "err");
    try {
      if (f.id.value) await updateDoc(doc(db, "igRules", f.id.value), { ...data, updatedAt: serverTimestamp() });
      else await addDoc(collection(db, "igRules"), { ...data, active: true, hits: 0, createdAt: serverTimestamp() });
    } catch (err) {
      return toast(err.message, "err");
    }
    f.reset();
    toast("Saqlandi");
  });
  $("#igRuleForm").addEventListener("reset", (e) => setTimeout(() => ((e.target.id.value = ""), setPreview("", true), picker.reset())));
  $("#igImgFile").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      let url = await compressImage(file, 1080, 0.82);
      if (url.length > 700000) url = await compressImage(file, 800, 0.72);
      setPreview(url);
      toast('Rasm tayyor — "Saqlash" ni bosing');
    } catch (err) {
      toast(err.message, "err");
    }
  });
  $("#igImgDel").addEventListener("click", () => setPreview(""));
  $("#igRules").addEventListener("click", async (e) => {
    const t = e.target;
    if (t.dataset.edit) {
      const r = rules.find((x) => x.id === t.dataset.edit);
      const f = $("#igRuleForm");
      f.id.value = r.id;
      ["keywords", "product", "dm", "cardTitle", "cardText", "btn", "link"].forEach((k) => (f[k].value = r[k] || ""));
      f.gate.checked = !!r.gate;
      f.videoUrl.value = r.videoUrl || "";
      f.src.value = r.src || "";
      setPreview(r.img || "", true);
      picker.fill(r);
      f.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    if (t.dataset.del && confirm("Bu qoidani o'chirasizmi?")) await deleteDoc(doc(db, "igRules", t.dataset.del));
  });
  $("#igRules").addEventListener("change", (e) => {
    const id = e.target.dataset.active;
    if (id) updateDoc(doc(db, "igRules", id), { active: e.target.checked });
  });

  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    $("#loginMsg").textContent = "";
    try {
      await signInWithEmailAndPassword(auth, f.email.value.trim(), f.password.value);
    } catch (_) {
      $("#loginMsg").textContent = "Email yoki parol noto'g'ri.";
    }
  });
  $("#logout").addEventListener("click", () => signOut(auth));

  // Kirish / Ro'yxatdan o'tish
  const showAuth = (w) => {
    $$("[data-auth]").forEach((b) => b.classList.toggle("on", b.dataset.auth === w));
    $("#loginForm").hidden = w !== "in";
    $("#signupForm").hidden = w !== "up";
    $("#loginMsg").textContent = "";
  };
  $$("[data-auth]").forEach((b) => b.addEventListener("click", () => showAuth(b.dataset.auth)));
  if (/signup|royxat/.test(location.hash)) showAuth("up");
  $("#signupForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = f.querySelector("button[type=submit]");
    const msg = $("#loginMsg");
    msg.textContent = "";
    btn.disabled = true;
    btn.textContent = "Ochilmoqda…";
    try {
      const email = f.email.value.trim();
      const password = f.password.value;
      const idt = (kind) => fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${kind}?key=${FB_KEY}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, returnSecureToken: true }) }).then((x) => x.json());
      let j = await idt("signUp");
      // Oldin yarim yo'lda qolgan bo'lsa (akkaunt bor, panel yo'q) — o'sha parol bilan davom etamiz
      if (!j.idToken && /EMAIL_EXISTS/.test((j.error && j.error.message) || "")) {
        const j2 = await idt("signInWithPassword");
        if (j2.idToken) j = j2;
      }
      if (!j.idToken) {
        const code = (j.error && j.error.message) || "";
        throw new Error(/EMAIL_EXISTS/.test(code) ? "Bu email bilan akkaunt bor — «Kirish» bo'limidan kiring." : /WEAK_PASSWORD/.test(code) ? "Parol kamida 6 belgi bo'lsin." : /INVALID_EMAIL/.test(code) ? "Email noto'g'ri yozilgan." : "Ro'yxatdan o'tib bo'lmadi: " + code);
      }
      const s2 = await fetch("/api/ig", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client: { idToken: j.idToken, action: "signup", name: f.name.value, phone: f.phone.value, instagram: f.instagram.value } }) }).then((x) => x.json()).catch(() => ({ ok: false, reason: "server javob bermadi" }));
      if (!s2.ok) throw new Error(s2.reason || "Panel ochilmadi");
      history.replaceState(null, "", "/igbot");
      await signInWithEmailAndPassword(auth, email, password);
      toast("Panel ochildi — 10 kunlik sinov boshlandi 🎉");
    } catch (err) {
      msg.textContent = err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = "10 kunlik sinovni boshlash";
    }
  });

  // Boshlash qadamlaridagi "Ochish"
  $("#startSteps").addEventListener("click", (e) => {
    const a = e.target.closest("[data-step]");
    if (!a) return;
    e.preventDefault();
    if (a.dataset.step === "rules") {
      const tab = $('#tabs [data-v="rules"]');
      if (tab) tab.click();
      $("#v-rules").scrollIntoView({ behavior: "smooth" });
    } else $("#" + a.dataset.step).scrollIntoView({ behavior: "smooth" });
  });
}

// ---------- ishga tushirish ----------
function start() {
  unsub.forEach((u) => u());
  const mine = (c) => query(collection(db, c), where("bot", "==", uid));
  unsub = [
    onSnapshot(
      doc(db, "igBots", uid),
      (d) => {
        if (!d.exists()) return denied("Sizga bot paneli ochilmagan.");
        const data = d.data();
        if (data.active === false) return denied("Panelingiz vaqtincha to'xtatilgan — administratorga murojaat qiling.");
        S = { ...DEFAULTS, ...data };
        renderSettings();
      },
      () => denied("Sizga bot paneli ochilmagan.")
    ),
    onSnapshot(mine("igRules"), (snap) => {
      rules = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0));
      renderRules();
    }),
    onSnapshot(mine("igLeads"), (snap) => {
      leads = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.at || 0) - (a.at || 0));
      renderLeads();
    }),
    onSnapshot(mine("igConvos"), (snap) => renderConvos(snap.docs.map((d) => d.data()).sort((a, b) => (b.lastAt || 0) - (a.lastAt || 0)).slice(0, 50))),
    onSnapshot(doc(db, "igBotLogs", uid), (d) => renderLog((d.data() || {}).items || []), () => renderLog([])),
  ];
  refreshConn();
  finishConnect();
}

function denied(msg) {
  unsub.forEach((u) => u());
  unsub = [];
  $("#appView").hidden = true;
  $("#loginView").hidden = false;
  $("#loginMsg").textContent = msg;
  signOut(auth);
}

bind();
onAuthStateChanged(auth, (user) => {
  $("#logout").hidden = !user;
  $("#loginView").hidden = !!user;
  $("#appView").hidden = !user;
  if (user) {
    uid = user.uid;
    start();
  } else {
    unsub.forEach((u) => u());
    unsub = [];
  }
});
