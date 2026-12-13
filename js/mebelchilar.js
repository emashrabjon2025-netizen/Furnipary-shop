// 📇 Mebelchilar bazasi: ism va telefon qo'shish, bilimga qiziqishini belgilash, ro'yxat va CSV.
// Ma'lumotlar /api/mebelchi orqali.
import { auth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "./firebase.js";
import { $, $$, escapeHtml as esc, toast, normalizePhone } from "./util.js";

const LABEL = { ha: "✅ Qiziqadi", yoq: "⛔ Qiziqmaydi", "noma'lum": "❔ Noma'lum" };
let rows = [];
let q = "";

async function api(op, data, method) {
  const tok = await auth.currentUser.getIdToken();
  const get = method === "GET";
  const url = get ? `/api/mebelchi?${new URLSearchParams({ op })}` : "/api/mebelchi";
  const r = await fetch(url, {
    method: get ? "GET" : "POST",
    headers: { Authorization: "Bearer " + tok, ...(get ? {} : { "Content-Type": "application/json" }) },
    body: get ? undefined : JSON.stringify({ op, ...(data || {}) }),
  });
  return r.json().catch(() => ({ ok: false, reason: "Server javob bermadi (" + r.status + ")" }));
}

// ---------- kirish ----------
$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  $("#loginMsg").textContent = "Kirilmoqda…";
  try {
    await signInWithEmailAndPassword(auth, f.email.value.trim(), f.password.value);
  } catch (err) {
    $("#loginMsg").textContent = "Email yoki parol noto'g'ri";
  }
});
$("#logout").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    $("#loginView").hidden = false;
    $("#appView").hidden = true;
    $("#logout").hidden = true;
    return;
  }
  $("#loginView").hidden = true;
  $("#appView").hidden = false;
  $("#logout").hidden = false;
  await load();
});

// ---------- ro'yxat ----------
async function load() {
  const j = await api("list", null, "GET");
  if (!j.ok) return toast(j.reason || "Yuklanmadi", "err");
  rows = j.rows || [];
  render();
}

function render() {
  const ha = rows.filter((r) => r.interest === "ha").length;
  $("#mbKpi").innerHTML = `
    <div class="op-kpi-item"><b>${rows.length}</b><span>Jami</span></div>
    <div class="op-kpi-item"><b>${ha}</b><span>Qiziqadi</span></div>`;
  const s = norm(q);
  const shown = rows.filter((r) => !s || norm(`${r.name} ${r.phone} ${r.note || ""}`).includes(s));
  $("#mbList").innerHTML = shown.length
    ? shown.map(card).join("")
    : `<div class="panel"><p>${rows.length ? "Topilmadi." : "Hali mebelchi yo'q."}</p></div>`;
}

const norm = (s) => String(s || "").toLowerCase();

function card(r) {
  const id = esc(r.id);
  return `<div class="panel mb-row" data-id="${id}">
    <div class="mb-top">
      <div>
        <div class="mb-name">${esc(r.name)}</div>
        <div class="mb-phone">📞 <a href="tel:${esc(r.phone)}">${esc(r.phone)}</a></div>
        ${r.note ? `<div class="mb-note">${esc(r.note)}</div>` : ""}
      </div>
      <span class="mb-chip ${esc(r.interest)}">${esc(LABEL[r.interest] || r.interest)}</span>
    </div>
    <div class="mb-btns">
      ${["ha", "yoq", "noma'lum"].map((v) => `<button class="btn btn-line btn-sm ${r.interest === v ? "on" : ""}" type="button" data-int="${v}">${LABEL[v]}</button>`).join("")}
      <button class="btn btn-line btn-sm" type="button" data-edit="${id}">✏️ Tahrirlash</button>
      <button class="btn btn-line btn-sm" type="button" data-del="${id}">🗑</button>
    </div>
  </div>`;
}

$("#mbQ").addEventListener("input", (e) => {
  q = e.target.value;
  render();
});

// ---------- qo'shish / tahrirlash ----------
const form = $("#mbForm");

function resetForm() {
  form.reset();
  form.id.value = "";
  $("#mbTitle").textContent = "➕ Yangi mebelchi";
  $("#mbReset").hidden = true;
  $("#mbMsg").textContent = "";
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const phone = normalizePhone(form.phone.value);
  if (!phone) return ($("#mbMsg").textContent = "Telefon noto'g'ri (masalan 90 123 45 67)");
  const item = {
    id: form.id.value || undefined,
    name: form.name.value.trim(),
    phone,
    interest: form.interest.value,
    note: form.note.value.trim(),
  };
  $("#mbMsg").textContent = "Saqlanmoqda…";
  const j = await api("save", { item });
  if (!j.ok) return ($("#mbMsg").textContent = j.reason || "Saqlanmadi");
  toast("Saqlandi");
  resetForm();
  await load();
});

$("#mbReset").addEventListener("click", resetForm);

// ---------- kartadagi tugmalar ----------
$("#mbList").addEventListener("click", async (e) => {
  const card = e.target.closest("[data-id]");
  if (!card) return;
  const id = card.dataset.id;
  const r = rows.find((x) => x.id === id);
  if (!r) return;

  const int = e.target.closest("[data-int]");
  if (int) {
    const j = await api("save", { item: { id, name: r.name, phone: r.phone, interest: int.dataset.int, note: r.note || "" } });
    if (!j.ok) return toast(j.reason || "Saqlanmadi", "err");
    return load();
  }
  if (e.target.closest("[data-edit]")) {
    form.id.value = r.id;
    form.name.value = r.name || "";
    form.phone.value = r.phone || "";
    form.interest.value = r.interest || "noma'lum";
    form.note.value = r.note || "";
    $("#mbTitle").textContent = "✏️ Tahrirlash";
    $("#mbReset").hidden = false;
    window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }
  if (e.target.closest("[data-del]")) {
    if (!confirm(`${r.name} (${r.phone}) o'chirilsinmi?`)) return;
    const j = await api("del", { id });
    if (!j.ok) return toast(j.reason || "O'chirilmadi", "err");
    return load();
  }
});

// ---------- eksport ----------
$("#mbCsv").addEventListener("click", () => {
  const head = ["Ism", "Telefon", "Bilimga qiziqishi", "Izoh", "Qo'shilgan sana"];
  const lines = rows.map((r) => [r.name, r.phone, LABEL[r.interest] || r.interest, r.note || "", (r.day || "")].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","));
  const blob = new Blob(["﻿" + [head.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "mebelchilar.csv";
  a.click();
  URL.revokeObjectURL(a.href);
});

$("#mbCopy").addEventListener("click", async () => {
  const text = rows.map((r) => r.phone).join("\n");
  try {
    await navigator.clipboard.writeText(text);
    toast(`${rows.length} ta raqam nusxalandi`);
  } catch (_) {
    toast("Nusxalab bo'lmadi", "err");
  }
});
