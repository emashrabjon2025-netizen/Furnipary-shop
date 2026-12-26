// 🔷 Blum savdo paneli: chekni rasmga olish → tovarlar ro'yxati → mebelchi nomiga saqlash.
// Ma'lumotlar /api/blum orqali (Firestore qoidalarini yangilash shart emas).
import { auth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "./firebase.js";
import { $, $$, escapeHtml as esc, toast, compressImage, normalizePhone } from "./util.js";
import { parseReceipt } from "./blum-parse.js?v=1";

const TIERS = [
  [1000, 11],
  [800, 9],
  [500, 7],
  [100, 5],
];
const BLUM_RE = /blum|блюм|tandem|тандем|aventos|авентос|legrabox|movento|clip\s?top|tip-?on|servo|merivobox|antaro|metabox|blumotion|expando|orga-?line|ambia|space\s?(corner|tower)|cabloxx|zoom|aventos/i;
const XLSX_URL = "https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs";
const TESS_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.esm.min.js";

let me = null;
let ym = "";
let buyers = [];
let checks = [];
let usd = 12800;
let ocrServer = false;
let view = "checks";
let q = "";
let editing = null; // tahrirlanayotgan chek
let shot = ""; // chek rasmi (data URL)

// ---------- yordamchilar ----------
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const num = (s) => Number(String(s ?? "").replace(/\s/g, "").replace(",", ".").replace(/[^\d.-]/g, "")) || 0;
const som = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " so'm";
const sp = (n) => String(Math.round((Number(n) || 0) * 100) / 100).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const dol = (n) => "$" + sp(Math.round((Number(n) || 0) / usd));
const fmtDate = (s) => (s ? s.split("-").reverse().join(".") : "");
const norm = (s) => String(s || "").toLowerCase().replace(/[ʻʼ'`‘’]/g, "");
const MONTHS = ["Yanvar", "Fevral", "Mart", "Aprel", "May", "Iyun", "Iyul", "Avgust", "Sentabr", "Oktabr", "Noyabr", "Dekabr"];
const isBlum = (name) => BLUM_RE.test(String(name || ""));

// Blum chegirma pog'onasi ($ bo'yicha): 100$ −5%, 500$ −7%, 800$ −9%, 1000$ −11%
function tier(sumSom) {
  const d = (Number(sumSom) || 0) / usd;
  const cur = TIERS.find(([t]) => d >= t);
  const next = [...TIERS].reverse().find(([t]) => d < t);
  return { usd: d, pct: cur ? cur[1] : 0, next: next ? { pct: next[1], need: next[0] - d } : null };
}
const tierBadge = (s) => {
  const t = tier(s);
  return t.pct ? `<span class="bl-tier">−${t.pct}%</span>` : "";
};

async function api(op, data, method) {
  const tok = await auth.currentUser.getIdToken();
  const get = method === "GET";
  const url = get ? `/api/blum?${new URLSearchParams({ op, ...(data || {}) })}` : "/api/blum";
  const r = await fetch(url, {
    method: get ? "GET" : "POST",
    headers: { Authorization: "Bearer " + tok, ...(get ? {} : { "Content-Type": "application/json" }) },
    body: get ? undefined : JSON.stringify({ op, ...(data || {}) }),
  });
  const j = await r.json().catch(() => ({ ok: false, reason: "Server javob bermadi (" + r.status + ")" }));
  if (r.status === 401 || r.status === 403) j.denied = true;
  return j;
}

// ---------- kirish ----------
$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target.elements;
  $("#loginMsg").textContent = "";
  try {
    await signInWithEmailAndPassword(auth, f.email.value.trim(), f.password.value);
  } catch (_) {
    $("#loginMsg").textContent = "Email yoki parol noto'g'ri";
  }
});
$("#logout").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    me = null;
    $("#loginView").hidden = false;
    $("#appView").hidden = true;
    $("#logout").hidden = true;
    return;
  }
  ym = ym || ymd().slice(0, 7);
  $("#blMonth").value = ym;
  const ok = await load();
  if (!ok) return;
  $("#loginView").hidden = true;
  $("#appView").hidden = false;
  $("#logout").hidden = false;
});

async function load() {
  const j = await api("init", { ym }, "GET");
  if (!j.ok) {
    if (j.denied) {
      $("#loginMsg").textContent = "Bu akkauntga Blum paneli ochilmagan. Rahbaringizga murojaat qiling.";
      await signOut(auth);
    } else toast(j.reason || "Yuklab bo'lmadi", "err");
    return false;
  }
  me = j.me;
  buyers = j.buyers || [];
  checks = j.checks || [];
  usd = Number(j.usd) || 12800;
  ocrServer = !!j.ocr;
  $("#opName").textContent = "🔷 " + (me.name || "Blum");
  $("#blBuyersDl").innerHTML = buyers.map((b) => `<option value="${esc(b.name)}">${esc(b.phone || "")}</option>`).join("");
  render();
  return true;
}

$("#blMonth").addEventListener("change", async (e) => {
  ym = e.target.value || ymd().slice(0, 7);
  await load();
});

// ---------- ko'rinish ----------
$("#blTabs").addEventListener("click", (e) => {
  const t = e.target.closest("[data-v]");
  if (!t) return;
  view = t.dataset.v;
  $$("#blTabs .tab").forEach((b) => b.classList.toggle("on", b === t));
  $("#blAddMb").hidden = view !== "buyers";
  render();
});
$("#blQ").addEventListener("input", (e) => {
  q = norm(e.target.value.trim());
  render();
});

function byBuyer() {
  const m = new Map();
  checks.forEach((c) => {
    const k = c.buyerId || c.buyerName;
    const x = m.get(k) || { id: c.buyerId, name: c.buyerName, phone: c.phone, total: 0, blum: 0, n: 0, last: "" };
    x.total += Number(c.payable ?? c.total) || 0;
    x.blum += Number(c.blumSum) || 0;
    x.n++;
    if ((c.date || "") > x.last) x.last = c.date;
    m.set(k, x);
  });
  return [...m.values()].sort((a, b) => b.total - a.total);
}

function byGoods() {
  const m = new Map();
  checks.forEach((c) =>
    (c.items || []).forEach((i) => {
      const k = norm(i.name).replace(/\s+/g, " ").trim();
      const x = m.get(k) || { name: i.name, qty: 0, sum: 0, buyers: new Set(), blum: false };
      x.qty += Number(i.qty) || 0;
      x.sum += Number(i.sum) || 0;
      x.buyers.add(c.buyerName);
      x.blum = x.blum || !!i.blum;
      m.set(k, x);
    }),
  );
  return [...m.values()].sort((a, b) => b.sum - a.sum);
}

function render() {
  const [y, mo] = ym.split("-").map(Number);
  const total = checks.reduce((a, c) => a + (Number(c.payable ?? c.total) || 0), 0);
  const blum = checks.reduce((a, c) => a + (Number(c.blumSum) || 0), 0);
  const bb = byBuyer();
  $("#blKpi").innerHTML = `
    <div><small>${MONTHS[mo - 1]} savdo</small><b>${sp(total)}</b><small>≈ ${dol(total)}</small></div>
    <div><small>shundan Blum</small><b>${sp(blum)}</b><small>≈ ${dol(blum)}</small></div>
    <div><small>Cheklar</small><b>${checks.length}</b></div>
    <div><small>Mebelchilar</small><b>${bb.length}</b></div>
    <div><small>Kurs</small><b class="bl-rate" id="blRate" title="O'zgartirish">${sp(usd)}</b></div>`;
  $("#nChecks").textContent = checks.length ? `(${checks.length})` : "";
  $("#nBuyers").textContent = bb.length ? `(${bb.length})` : "";
  const box = $("#blList");

  if (view === "checks") {
    const list = checks
      .filter((c) => !q || norm([c.buyerName, c.phone, c.note, ...(c.items || []).map((i) => i.name)].join(" ")).includes(q))
      .sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0));
    box.innerHTML = list.length
      ? list
          .map(
            (c) => `<button type="button" class="bl-card" data-check="${c.id}">
              <span class="bl-l"><b>${esc(c.buyerName || "—")}</b>
                <small class="muted">${fmtDate(c.date)} · ${(c.items || []).length} ta tovar${c.hasPhoto ? " · 📷" : ""}${c.by && me.admin ? " · " + esc(c.by) : ""}</small>
                <small class="bl-goods">${esc((c.items || []).slice(0, 3).map((i) => i.name).join(", "))}${(c.items || []).length > 3 ? "…" : ""}</small></span>
              <span class="bl-r"><b>${sp(c.payable ?? c.total)}</b>${c.blumSum ? `<small class="bl-blum">🔷 ${sp(c.blumSum)}</small>${tierBadge(c.blumSum)}` : ""}</span>
            </button>`,
          )
          .join("")
      : `<div class="panel bl-empty"><p>${q ? "Topilmadi." : "Bu oyda chek yo'q. Yuqoridagi <b>📷 Chekni rasmga olish</b> tugmasini bosing."}</p></div>`;
  } else if (view === "buyers") {
    const seen = new Set(bb.map((x) => x.id));
    const rest = buyers.filter((b) => !seen.has(b.id)).map((b) => ({ id: b.id, name: b.name, phone: b.phone, total: 0, blum: 0, n: 0, last: "" }));
    const list = [...bb, ...rest].filter((x) => !q || norm(x.name + " " + (x.phone || "")).includes(q));
    box.innerHTML = list.length
      ? list
          .map((x) => {
            const t = tier(x.blum);
            return `<button type="button" class="bl-card" data-buyer="${x.id}">
              <span class="bl-l"><b>👷 ${esc(x.name)}</b>
                <small class="muted">${esc(x.phone || "")}${x.n ? ` · bu oy ${x.n} ta chek · oxirgi ${fmtDate(x.last)}` : " · bu oy xarid yo'q"}</small>
                ${x.blum && t.next ? `<small class="bl-hint">🔷 yana ${dol(t.next.need * usd)} Blum → −${t.next.pct}% chegirma</small>` : ""}</span>
              <span class="bl-r"><b>${sp(x.total)}</b>${x.blum ? `<small class="bl-blum">🔷 ${sp(x.blum)}</small>${tierBadge(x.blum)}` : ""}</span>
            </button>`;
          })
          .join("")
      : `<div class="panel bl-empty"><p>Mebelchi yo'q.</p></div>`;
  } else {
    const list = byGoods().filter((g) => !q || norm(g.name).includes(q));
    box.innerHTML = list.length
      ? `<div class="bl-table"><table><thead><tr><th>Tovar</th><th>Soni</th><th>Summa</th><th>Kim</th></tr></thead><tbody>${list
          .map((g) => `<tr><td>${g.blum ? "🔷 " : ""}${esc(g.name)}</td><td>${sp(g.qty)}</td><td>${sp(g.sum)}</td><td>${g.buyers.size}</td></tr>`)
          .join("")}</tbody></table></div>`
      : `<div class="panel bl-empty"><p>Bu oyda tovar yo'q.</p></div>`;
  }
}

$("#blKpi").addEventListener("click", async (e) => {
  if (!e.target.closest("#blRate")) return;
  const v = num(prompt("1 $ necha so'm? (chegirma pog'onasi shu kurs bilan hisoblanadi)", usd));
  if (!v || v < 1000) return;
  const j = await api("rate", { usd: v });
  if (j.ok) {
    usd = v;
    render();
    toast("✅ Kurs saqlandi");
  } else toast(j.reason || "Saqlanmadi", "err");
});

// ---------- chek ko'rish ----------
$("#blList").addEventListener("click", (e) => {
  const c = e.target.closest("[data-check]");
  if (c) return showCheck(checks.find((x) => x.id === c.dataset.check));
  const b = e.target.closest("[data-buyer]");
  if (b) return showBuyer(b.dataset.buyer);
});

function itemsTable(items) {
  return `<div class="bl-table"><table><thead><tr><th>Tovar</th><th>Soni</th><th>Narx</th><th>Summa</th></tr></thead><tbody>${(items || [])
    .map((i) => `<tr><td>${i.blum ? "🔷 " : ""}${esc(i.name)}</td><td>${sp(i.qty)}</td><td>${sp(i.price)}</td><td><b>${sp(i.sum)}</b></td></tr>`)
    .join("")}</tbody></table></div>`;
}

async function showCheck(c, back) {
  if (!c) return;
  const t = tier(c.blumSum);
  $("#viewBody").innerHTML = `
    ${back ? `<button class="btn btn-line btn-sm" type="button" data-back="${back}">← ${esc(c.buyerName)}</button>` : ""}
    <h2>🧾 ${esc(c.buyerName)}</h2>
    <p class="muted">${fmtDate(c.date)}${c.time ? " " + esc(c.time) : ""}${c.phone ? ` · <a href="tel:${esc(c.phone)}">${esc(c.phone)}</a>` : ""}${c.pay ? " · " + esc(c.pay) : ""}${c.by ? " · kiritdi: " + esc(c.by) : ""}</p>
    ${itemsTable(c.items)}
    <div class="bl-sum">
      <div><span>Jami</span><b>${som(c.total)}</b></div>
      ${c.discount ? `<div><span>Chegirma</span><b>−${som(c.discount)}</b></div><div><span>To'lanadi</span><b>${som(c.payable)}</b></div>` : ""}
      ${c.blumSum ? `<div><span>🔷 Blum</span><b>${som(c.blumSum)} ≈ ${dol(c.blumSum)}</b></div><div><span>Pog'ona</span><b>${t.pct ? "−" + t.pct + "%" : "—"}${t.next ? ` <small class="muted">(yana ${dol(t.next.need * usd)} → −${t.next.pct}%)</small>` : ""}</b></div>` : ""}
    </div>
    ${c.note ? `<p>📝 ${esc(c.note)}</p>` : ""}
    <div id="vPhoto" class="bl-photo">${c.hasPhoto ? "<small class='muted'>📷 rasm yuklanmoqda…</small>" : ""}</div>
    <div class="bl-row2"><button class="btn btn-yellow" type="button" data-edit="${c.id}">✏️ Tahrirlash</button><button class="btn btn-line" type="button" data-buyer="${c.buyerId}">👷 Mebelchi tarixi</button></div>`;
  if (!$("#viewDlg").open) $("#viewDlg").showModal();
  if (c.hasPhoto) {
    const j = await api("photo", { id: c.id }, "GET");
    if (j.photo && $("#vPhoto")) $("#vPhoto").innerHTML = `<img src="${j.photo}" alt="chek" />`;
  }
}

async function showBuyer(id) {
  const b = buyers.find((x) => x.id === id) || {};
  $("#viewBody").innerHTML = `<h2>👷 ${esc(b.name || "")}</h2><p class="muted">⏳ yuklanmoqda…</p>`;
  if (!$("#viewDlg").open) $("#viewDlg").showModal();
  const j = await api("buyer", { id }, "GET");
  const all = (j.checks || []).sort((a, x) => (x.date || "").localeCompare(a.date || ""));
  const total = all.reduce((a, c) => a + (Number(c.payable ?? c.total) || 0), 0);
  const blumAll = all.reduce((a, c) => a + (Number(c.blumSum) || 0), 0);
  const months = {};
  all.forEach((c) => {
    const k = (c.date || "").slice(0, 7);
    months[k] = months[k] || { sum: 0, blum: 0, n: 0 };
    months[k].sum += Number(c.payable ?? c.total) || 0;
    months[k].blum += Number(c.blumSum) || 0;
    months[k].n++;
  });
  const goods = new Map();
  all.forEach((c) =>
    (c.items || []).forEach((i) => {
      const k = norm(i.name).replace(/\s+/g, " ").trim();
      const x = goods.get(k) || { name: i.name, qty: 0, sum: 0, n: 0, last: "", blum: !!i.blum };
      x.qty += Number(i.qty) || 0;
      x.sum += Number(i.sum) || 0;
      x.n++;
      if ((c.date || "") > x.last) x.last = c.date;
      goods.set(k, x);
    }),
  );
  const tm = tier((months[ymd().slice(0, 7)] || {}).blum || 0);
  $("#viewBody").innerHTML = `
    <h2>👷 ${esc(b.name || (all[0] || {}).buyerName || "")}</h2>
    <p class="muted">${b.phone ? `<a href="tel:${esc(b.phone)}">📞 ${esc(b.phone)}</a> · ` : ""}${all.length} ta chek · jami ${som(total)}${blumAll ? ` · 🔷 Blum ${som(blumAll)}` : ""}</p>
    ${tm.next && tm.usd > 0 ? `<p class="bl-hint">🔷 Shu oy Blum ${dol(tm.usd * usd)} — yana <b>${dol(tm.next.need * usd)}</b> olsa −${tm.next.pct}% chegirma pog'onasi</p>` : ""}
    <h3>📅 Oylar bo'yicha</h3>
    <div class="bl-table"><table><thead><tr><th>Oy</th><th>Cheklar</th><th>Summa</th><th>Blum</th></tr></thead><tbody>${Object.entries(months)
      .sort((a, x) => x[0].localeCompare(a[0]))
      .map(([k, v]) => `<tr><td>${MONTHS[Number(k.slice(5)) - 1] || k} ${k.slice(0, 4)}</td><td>${v.n}</td><td>${sp(v.sum)}</td><td>${v.blum ? sp(v.blum) + " " + tierBadge(v.blum) : "—"}</td></tr>`)
      .join("")}</tbody></table></div>
    <h3>📦 Nimalar olgan</h3>
    <div class="bl-table"><table><thead><tr><th>Tovar</th><th>Soni</th><th>Summa</th><th>Oxirgi</th></tr></thead><tbody>${[...goods.values()]
      .sort((a, x) => x.sum - a.sum)
      .map((g) => `<tr><td>${g.blum ? "🔷 " : ""}${esc(g.name)}</td><td>${sp(g.qty)}</td><td>${sp(g.sum)}</td><td>${fmtDate(g.last)}</td></tr>`)
      .join("")}</tbody></table></div>
    <h3>🧾 Cheklar</h3>
    ${all.map((c) => `<button type="button" class="bl-card" data-vcheck="${c.id}"><span class="bl-l"><b>${fmtDate(c.date)}</b><small class="muted">${(c.items || []).length} ta tovar${c.hasPhoto ? " · 📷" : ""}</small></span><span class="bl-r"><b>${sp(c.payable ?? c.total)}</b></span></button>`).join("")}
    <div class="bl-row2"><button class="btn btn-yellow" type="button" data-newfor="${id}">➕ Shu mebelchiga chek</button>${me.admin && !all.length ? `<button class="btn btn-line" type="button" data-delbuyer="${id}">🗑 O'chirish</button>` : ""}</div>`;
  $("#viewBody")._checks = all;
  $("#viewBody")._buyer = id;
}

$("#viewBody").addEventListener("click", async (e) => {
  const vc = e.target.closest("[data-vcheck]");
  if (vc) return showCheck(($("#viewBody")._checks || []).find((x) => x.id === vc.dataset.vcheck), $("#viewBody")._buyer);
  const bk = e.target.closest("[data-back]");
  if (bk) return showBuyer(bk.dataset.back);
  const bu = e.target.closest("[data-buyer]");
  if (bu) return showBuyer(bu.dataset.buyer);
  const ed = e.target.closest("[data-edit]");
  if (ed) {
    const c = checks.find((x) => x.id === ed.dataset.edit) || ($("#viewBody")._checks || []).find((x) => x.id === ed.dataset.edit);
    $("#viewDlg").close();
    return openCheck(c);
  }
  const nf = e.target.closest("[data-newfor]");
  if (nf) {
    const b = buyers.find((x) => x.id === nf.dataset.newfor);
    $("#viewDlg").close();
    return openCheck(null, { buyerName: b ? b.name : "", phone: b ? b.phone : "" });
  }
  const db = e.target.closest("[data-delbuyer]");
  if (db && confirm("Mebelchi o'chirilsinmi?")) {
    const j = await api("delBuyer", { id: db.dataset.delbuyer });
    if (!j.ok) return toast(j.reason || "O'chmadi", "err");
    $("#viewDlg").close();
    toast("🗑 O'chirildi");
    load();
  }
});

// ---------- chek kiritish ----------
function rowHtml(i = {}) {
  return `<div class="bl-item${i.warn ? " warn" : ""}">
    <input class="bl-name" placeholder="Tovar nomi" value="${esc(i.name || "")}" maxlength="120" />
    <label class="bl-chk" title="Blum tovari"><input type="checkbox" class="bl-isblum" ${i.blum ? "checked" : ""} />🔷</label>
    <input class="bl-qty" inputmode="decimal" placeholder="Soni" value="${i.qty ?? 1}" />
    <input class="bl-price" inputmode="numeric" placeholder="Narx" value="${i.price ? sp(i.price) : ""}" />
    <input class="bl-sumi" inputmode="numeric" placeholder="Summa" value="${i.sum ? sp(i.sum) : ""}" />
    <button type="button" class="bl-x" aria-label="O'chirish">✕</button>
  </div>`;
}
function readItems() {
  return $$("#ckItems .bl-item")
    .map((r) => {
      const qty = num($(".bl-qty", r).value) || 1;
      const price = num($(".bl-price", r).value);
      const sum = num($(".bl-sumi", r).value) || Math.round(qty * price);
      return { name: $(".bl-name", r).value.trim(), qty, price: price || (qty ? Math.round(sum / qty) : 0), sum, blum: $(".bl-isblum", r).checked };
    })
    .filter((i) => i.name || i.sum);
}
function recalc() {
  const items = readItems();
  const total = items.reduce((a, i) => a + i.sum, 0);
  const blum = items.filter((i) => i.blum).reduce((a, i) => a + i.sum, 0);
  const disc = num($("#ckForm").elements.discount.value);
  const t = tier(blum);
  const ocrTotal = $("#ckForm")._ocrTotal || 0;
  $("#ckTotal").innerHTML = `<div><span>Jami (${items.length} ta)</span><b>${som(total)}</b></div>
    ${ocrTotal && Math.abs(ocrTotal - total) > 1 ? `<div class="warn"><span>⚠ Chekda jami</span><b>${som(ocrTotal)} — farq ${som(ocrTotal - total)}, qatorlarni tekshiring</b></div>` : ocrTotal ? `<div class="ok"><span>✅ Chek jami bilan mos</span><b></b></div>` : ""}
    ${disc ? `<div><span>To'lanadi</span><b>${som(total - disc)}</b></div>` : ""}
    ${blum ? `<div><span>🔷 Blum</span><b>${som(blum)} ≈ ${dol(blum)}${t.pct ? ` · −${t.pct}% pog'ona` : ""}</b></div>` : ""}
    ${blum && t.next ? `<div class="bl-hint"><span>Maslahat</span><b>yana ${dol(t.next.need * usd)} Blum olsa −${t.next.pct}%</b></div>` : ""}`;
}
$("#ckItems").addEventListener("input", (e) => {
  const r = e.target.closest(".bl-item");
  if (!r) return;
  r.classList.remove("warn");
  if (e.target.matches(".bl-qty, .bl-price")) {
    const qn = num($(".bl-qty", r).value),
      p = num($(".bl-price", r).value);
    if (qn && p) $(".bl-sumi", r).value = sp(qn * p);
  }
  if (e.target.matches(".bl-name") && isBlum(e.target.value)) $(".bl-isblum", r).checked = true;
  recalc();
});
$("#ckItems").addEventListener("change", recalc);
$("#ckItems").addEventListener("click", (e) => {
  const x = e.target.closest(".bl-x");
  if (!x) return;
  x.closest(".bl-item").remove();
  recalc();
});
$("#ckAddRow").addEventListener("click", () => {
  $("#ckItems").insertAdjacentHTML("beforeend", rowHtml());
  $("#ckItems .bl-item:last-child .bl-name").focus();
  recalc();
});
$("#ckForm").elements.discount.addEventListener("input", recalc);
$("#ckForm").elements.buyerName.addEventListener("change", (e) => {
  const b = buyers.find((x) => norm(x.name) === norm(e.target.value));
  if (b && b.phone && !$("#ckForm").elements.phone.value) $("#ckForm").elements.phone.value = b.phone;
});

function openCheck(c, pre = {}) {
  editing = c || null;
  shot = "";
  const f = $("#ckForm");
  f.reset();
  f._ocrTotal = 0;
  $("#ckTitle").textContent = c ? "✏️ Chekni tahrirlash" : "🧾 Yangi chek";
  f.elements.buyerName.value = (c && c.buyerName) || pre.buyerName || "";
  f.elements.phone.value = (c && c.phone) || pre.phone || "";
  f.elements.date.value = (c && c.date) || pre.date || ymd();
  f.elements.discount.value = (c && c.discount) || 0;
  f.elements.pay.value = (c && c.pay) || "";
  f.elements.note.value = (c && c.note) || "";
  const items = (c && c.items) || pre.items || [{}, {}, {}];
  $("#ckItems").innerHTML = items.map(rowHtml).join("");
  $("#ckPhotoBox").hidden = true;
  $("#ckOcr").hidden = true;
  $("#ckDel").hidden = !c;
  recalc();
  $("#ckDlg").showModal();
}
$("#blManual").addEventListener("click", () => openCheck(null));

// ---------- chekni o'qish (OCR) ----------
function fillFromOcr(d, via) {
  const f = $("#ckForm");
  const items = (d.items || []).filter((i) => i.name || i.sum).map((i) => ({ ...i, blum: i.blum || isBlum(i.name) }));
  if (items.length) $("#ckItems").innerHTML = items.map(rowHtml).join("") + rowHtml();
  if (d.client && !f.elements.buyerName.value) {
    const c = String(d.client).trim();
    const known = buyers.find((b) => norm(c).includes(norm(b.name)) || norm(b.name).includes(norm(c)));
    f.elements.buyerName.value = known ? known.name : c;
    if (known && known.phone) f.elements.phone.value = known.phone;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(d.date || "")) f.elements.date.value = d.date;
  if (Number(d.discount) > 0) f.elements.discount.value = d.discount;
  f._ocrTotal = Number(d.total) || 0;
  const warn = items.filter((i) => i.warn).length;
  $("#ckOcr").className = "bl-ocr " + (items.length ? "ok" : "err");
  $("#ckOcr").innerHTML = items.length
    ? `✅ ${items.length} ta qator o'qildi${via ? ` <small>(${esc(via)})</small>` : ""}. ${warn ? `<b>${warn} ta sariq qatorni</b> tekshiring. ` : ""}Rasm bilan solishtirib, xatosini to'g'rilang.`
    : `⚠ Chekni o'qib bo'lmadi — qatorlarni qo'lda yozing. Rasmni tekisroq, yaqinroq va yorug' joyda oling.`;
  recalc();
}

async function preprocess(dataUrl) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const scale = Math.min(2.2, 2200 / Math.max(img.width, img.height));
  const w = Math.round(img.width * scale),
    h = Math.round(img.height * scale);
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h);
  const px = d.data;
  // kulrang + kontrast
  let lo = 255,
    hi = 0;
  const g = new Uint8ClampedArray(w * h);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const v = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    g[j] = v;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const k = 255 / Math.max(1, hi - lo);
  for (let i = 0, j = 0; i < px.length; i += 4, j++) {
    const v = (g[j] - lo) * k;
    px[i] = px[i + 1] = px[i + 2] = v > 150 ? 255 : v < 90 ? 0 : v;
  }
  ctx.putImageData(d, 0, 0);
  return cv;
}

let tessWorker = null;
async function localOcr(dataUrl, onStep) {
  const T = await import(TESS_URL);
  const createWorker = T.createWorker || (T.default && T.default.createWorker);
  if (!tessWorker) {
    onStep("⏳ O'qish dasturi yuklanmoqda (birinchi marta ~10–20 soniya)…");
    tessWorker = await createWorker(["rus", "eng"], 1, {});
    await tessWorker.setParameters({ tessedit_pageseg_mode: "6", preserve_interword_spaces: "1" });
  }
  onStep("⏳ Chek o'qilmoqda…");
  const cv = await preprocess(dataUrl);
  const { data } = await tessWorker.recognize(cv);
  return parseReceipt(data.text || "");
}

async function takeShot(file) {
  if (!file) return;
  try {
    shot = await compressImage(file, 1600, 0.72);
  } catch (err) {
    return toast(err.message, "err");
  }
  const s = shot;
  openCheck(null);
  shot = s;
  $("#ckPhoto").src = shot;
  $("#ckPhotoBox").hidden = false;
  const msg = (t) => {
    $("#ckOcr").hidden = false;
    $("#ckOcr").className = "bl-ocr";
    $("#ckOcr").innerHTML = t;
  };
  msg("⏳ Chek o'qilmoqda…");
  $("#ckSave").disabled = true;
  try {
    if (ocrServer) {
      const j = await api("ocr", { image: shot });
      if (j.ok) return fillFromOcr(j.data, "AI");
      if (!j.noKey) msg("⚠ AI o'qiy olmadi (" + esc(j.reason || "") + ") — oddiy usulda o'qilmoqda…");
    }
    fillFromOcr(await localOcr(shot, msg), "");
  } catch (err) {
    console.error(err);
    msg("⚠ Avtomatik o'qib bo'lmadi — qatorlarni qo'lda yozing.");
  } finally {
    $("#ckSave").disabled = false;
  }
}
$("#blShot").addEventListener("change", (e) => {
  takeShot(e.target.files[0]);
  e.target.value = "";
});
$("#blPick").addEventListener("change", (e) => {
  takeShot(e.target.files[0]);
  e.target.value = "";
});

$("#ckForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target.elements;
  const items = readItems();
  if (!items.length) return toast("Kamida bitta tovar yozing", "err");
  if (items.some((i) => !i.name)) return toast("Har bir qatorga tovar nomini yozing", "err");
  const known = buyers.find((b) => norm(b.name) === norm(f.buyerName.value));
  const check = {
    id: editing ? editing.id : "",
    buyerId: editing && editing.buyerName === f.buyerName.value.trim() ? editing.buyerId : known ? known.id : "",
    buyerName: f.buyerName.value.trim(),
    phone: normalizePhone(f.phone.value) || f.phone.value.trim(),
    date: f.date.value,
    items,
    discount: num(f.discount.value),
    pay: f.pay.value,
    note: f.note.value.trim(),
  };
  $("#ckSave").disabled = true;
  $("#ckSave").textContent = "⏳ Saqlanmoqda…";
  try {
    const j = await api("save", { check, photo: shot || undefined });
    if (!j.ok) return toast(j.reason || "Saqlanmadi", "err");
    toast("✅ Chek saqlandi");
    $("#ckDlg").close();
    await load();
  } finally {
    $("#ckSave").disabled = false;
    $("#ckSave").textContent = "💾 Saqlash";
  }
});

$("#ckDel").addEventListener("click", async () => {
  if (!editing || !confirm("Chek o'chirilsinmi?")) return;
  const j = await api("del", { id: editing.id });
  if (!j.ok) return toast(j.reason || "O'chmadi", "err");
  $("#ckDlg").close();
  toast("🗑 O'chirildi");
  load();
});

// ---------- Excel ----------
$("#blExport").addEventListener("click", async () => {
  const XLSX = await import(XLSX_URL);
  const rows = [];
  checks
    .slice()
    .sort((a, b) => (a.date || "").localeCompare(b.date || ""))
    .forEach((c) => (c.items || []).forEach((i) => rows.push({ Sana: fmtDate(c.date), Mebelchi: c.buyerName, Telefon: c.phone || "", Tovar: i.name, Blum: i.blum ? "ha" : "", Soni: i.qty, Narx: i.price, Summa: i.sum, Izoh: c.note || "" })));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Cheklar");
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(byBuyer().map((x) => ({ Mebelchi: x.name, Telefon: x.phone || "", Cheklar: x.n, Summa: Math.round(x.total), Blum: Math.round(x.blum), "Blum $": Math.round(x.blum / usd), "Pog'ona %": tier(x.blum).pct }))),
    "Mebelchilar",
  );
  XLSX.writeFile(wb, `FURNIPART-blum-${ym}.xlsx`);
});

// dialoglarni yopish
document.addEventListener("click", (e) => {
  const x = e.target.closest("[data-close]");
  if (x) x.closest("dialog").close();
});
