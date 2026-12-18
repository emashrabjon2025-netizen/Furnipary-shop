import { SHOP, CATEGORIES, firebaseConfig, DATABASE_ID } from "./config.js";
import {
  db,
  configured,
  collection,
  doc,
  getDoc,
  addDoc,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
} from "./firebase.js";
import {
  $,
  $$,
  formatPrice,
  escapeHtml,
  categoryLabel,
  effectivePrice,
  toast,
  normalizePhone,
  PLACEHOLDER_IMG,
} from "./util.js";
import { openZoom, updateZoomSource, videoEmbed } from "./gallery.js";

let products = [];
// ?k=matras kabi link bilan kirilsa, shu kategoriya ochiladi
const startCat = new URLSearchParams(location.search).get("k");
let activeCat = CATEGORIES.some((c) => c.id === startCat) ? startCat : "all";
let searchText = "";
let cart = loadCart();

// ---------- Do'kon ma'lumotlari ----------
$("#footAddress").textContent = SHOP.address;
$("#footPhone").textContent = SHOP.phone;
$("#footPhone").href = SHOP.phoneHref;
$("#heroPhone").href = SHOP.phoneHref;
$("#footInsta").href = SHOP.instagram;
$("#footTg").href = SHOP.telegram;

// ---------- Kategoriyalar ----------
function renderChips() {
  const counts = Object.fromEntries(CATEGORIES.map((c) => [c.id, 0]));
  const all = buildGroups(products);
  all.forEach((g) => (counts[g.items[0].category] = (counts[g.items[0].category] || 0) + 1));
  const chips = [{ id: "all", label: "Barchasi", n: all.length }, ...CATEGORIES.map((c) => ({ ...c, n: counts[c.id] || 0 }))];
  $("#chips").innerHTML = chips
    .map(
      (c) =>
        `<button class="chip ${c.id === activeCat ? "on" : ""}" data-cat="${c.id}" role="tab" aria-selected="${c.id === activeCat}">${escapeHtml(c.label)}<span>${c.n}</span></button>`
    )
    .join("");
}
$("#chips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-cat]");
  if (!b) return;
  activeCat = b.dataset.cat;
  renderChips();
  renderGrid();
});
$("#search").addEventListener("input", (e) => {
  searchText = e.target.value.trim().toLowerCase();
  renderGrid();
});

// ---------- Mahsulotlar ----------
function imgOf(p) {
  return p.thumb || p.imgUrl || PLACEHOLDER_IMG;
}

const hasPrice = (p) => Number(effectivePrice(p)) > 0;
function priceHtml(p) {
  if (!hasPrice(p)) return `<span class="price ask">Narxini so'rang</span>`;
  const eff = effectivePrice(p);
  if (eff !== p.price) {
    return `<span class="price">${formatPrice(eff)}</span><s class="old">${formatPrice(p.price)}</s>`;
  }
  return `<span class="price">${formatPrice(p.price)}</span>`;
}

// ---------- Variantlar: bir xil, faqat o'lchami/rangi farq qiladigan mahsulotlar bitta kartochkada ----------
const baseName = (p) => (p.name || "").replace(/\s+—\s+[^—]*$/, "").trim();
const seriesOf = (p) => ((p.description || "").match(/^HIGOLD\s+—\s+(.+)$/m) || [])[1] || "";
const imgKey = (p) => {
  const img = (p.imgUrl || "").replace(/^https?:\/\/[^/]+/, "").replace(/-(m|bv)(\.\w+)$/i, "$2");
  return img && !/placeholder/.test(img) ? p.category + "|img|" + img : "";
};
// Bir xil rasm YOKI bir xil seriya+nom bo'lsa — bitta guruh
function buildGroups(list) {
  const parent = list.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const seen = new Map();
  list.forEach((p, i) => {
    const keys = [imgKey(p), p.category + "|nm|" + seriesOf(p) + "|" + baseName(p).toLowerCase()];
    keys.filter(Boolean).forEach((k) => {
      if (seen.has(k)) parent[find(i)] = find(seen.get(k));
      else seen.set(k, i);
    });
  });
  const clusters = new Map();
  list.forEach((p, i) => {
    const r = find(i);
    if (!clusters.has(r)) clusters.set(r, []);
    clusters.get(r).push(p);
  });
  const out = [];
  for (const items of clusters.values()) {
    let title = commonTitle(items);
    if (!title) {
      // Umumiy nomi yo'q (masalan, shtanga va uning tutqichi bitta rasmda) — nomi bo'yicha ajratiladi
      const byName = new Map();
      items.forEach((p) => {
        const k = baseName(p).toLowerCase();
        if (!byName.has(k)) byName.set(k, []);
        byName.get(k).push(p);
      });
      byName.forEach((its) => out.push({ items: its, title: commonTitle(its) || its[0].name }));
      continue;
    }
    out.push({ items, title });
  }
  out.forEach((g) => g.items.sort((a, b) => effectivePrice(a) - effectivePrice(b)));
  return out;
}
const groupOf = (p) => buildGroups(products).find((g) => g.items.includes(p));
function commonTitle(items) {
  const names = items.map(baseName);
  if (new Set(names).size === 1) return items.length > 1 ? names[0] : items[0].name;
  let pre = names[0];
  for (const n of names) while (!n.startsWith(pre)) pre = pre.slice(0, -1);
  if (names.some((n) => /[\p{L}\d]/u.test(n[pre.length] || "")) && /[\p{L}\d]$/u.test(pre)) {
    pre = pre.replace(/[\p{L}\d'’ʻ]+$/u, "");
  }
  pre = pre.replace(/[\s,(—–\-:]+$/, "").trim();
  return pre.length >= 8 && pre.split(/\s+/).length >= 2 ? pre : "";
}
function field(p, label) {
  const m = (p.description || "").match(new RegExp("^" + label + "[^:]*:\\s*(.+)$", "m"));
  return m ? m[1].trim() : "";
}
const artOf = (p) => ((p.name || "").match(/—\s+([^—]+)$/) || [])[1] || "";
function variantLabels(group) {
  const items = group.items;
  const differs = (fn) => new Set(items.map(fn)).size > 1;
  const suffix = (p) =>
    baseName(p).slice(group.title.length).replace(/^[\s,(—–\-:]+/, "").replace(/^\)|\)$/g, "").trim();
  const parts = [suffix];
  if (differs((p) => field(p, "Baza"))) parts.push((p) => field(p, "Baza"));
  if (differs((p) => field(p, "Rang"))) parts.push((p) => field(p, "Rang").replace(/\s*\(.*\)$/, ""));
  const make = (fs) => items.map((p) => fs.map((f) => f(p)).filter(Boolean).join(" · "));
  let labels = make(parts);
  if (new Set(labels).size < items.length || labels.some((l) => !l)) labels = make([...parts, (p) => field(p, "O'lcham")]);
  if (new Set(labels).size < items.length || labels.some((l) => !l)) labels = make([...parts, artOf]);
  return labels.map((l, i) => l || artOf(items[i]) || items[i].name);
}
function renderGrid() {
  const list = products.filter(
    (p) =>
      (activeCat === "all" || p.category === activeCat) &&
      (!searchText || `${p.name} ${p.description || ""}`.toLowerCase().includes(searchText))
  );
  const empty = $("#empty");
  if (!list.length) {
    $("#grid").innerHTML = "";
    empty.hidden = false;
    empty.textContent = products.length
      ? "Bu bo'yicha mahsulot topilmadi."
      : "Mahsulotlar tez orada qo'shiladi. Savollar bo'lsa, qo'ng'iroq qiling: " + SHOP.phone;
    return;
  }
  empty.hidden = true;
  $("#grid").innerHTML = buildGroups(list)
    .map((g) => {
      const p = g.items[0];
      const many = g.items.length > 1;
      const sale = g.items.some((x) => effectivePrice(x) !== x.price);
      const out = g.items.every((x) => x.stock === 0);
      const priceDiff = g.items.every(hasPrice) && new Set(g.items.map(effectivePrice)).size > 1;
      return `<article class="card" data-id="${p.id}">
        <button class="card-img" data-open="${p.id}" aria-label="${escapeHtml(g.title)}">
          <img src="${escapeHtml(imgOf(p))}" alt="${escapeHtml(g.title)}" loading="lazy" />
          ${sale ? `<span class="badge">Chegirma</span>` : ""}
          ${out ? `<span class="badge badge-dark">Tugagan</span>` : many ? `<span class="badge badge-dark">${g.items.length} xil</span>` : ""}
        </button>
        <div class="card-body">
          <small class="cat">${escapeHtml(categoryLabel(p.category))}</small>
          <h3 data-open="${p.id}">${escapeHtml(g.title)}</h3>
          <div class="prices">${priceHtml(p)}${priceDiff ? `<span class="from">dan</span>` : ""}</div>
          ${
            many
              ? `<button class="btn btn-yellow btn-sm" data-open="${p.id}" ${out ? "disabled" : ""}>${out ? "Tugagan" : "O'lchamni tanlash"}</button>`
              : !hasPrice(p)
              ? `<button class="btn btn-yellow btn-sm" data-open="${p.id}">Batafsil</button>`
              : `<button class="btn btn-yellow btn-sm" data-add="${p.id}" ${out ? "disabled" : ""}>${out ? "Tugagan" : "Savatga"}</button>`
          }
        </div>
      </article>`;
    })
    .join("");
}

$("#grid").addEventListener("click", (e) => {
  const add = e.target.closest("[data-add]");
  if (add) return addToCart(add.dataset.add);
  const open = e.target.closest("[data-open]");
  if (open) openProduct(open.dataset.open);
});

async function openProduct(id) {
  const p = products.find((x) => x.id === id);
  if (!p) return;
  history.replaceState(null, "", "#p=" + id);
  const group = groupOf(p) || { items: [p], title: p.name };
  const many = group.items.length > 1;
  const labels = many ? variantLabels(group) : [];
  const out = p.stock === 0;
  $("#productBody").innerHTML = `
    <div class="pd-gal">
      <div class="pd-track" id="pdTrack">
        <div class="pd-img"><img id="pdImg" data-i="0" src="${escapeHtml(imgOf(p))}" alt="${escapeHtml(p.name)}" /></div>
        ${Array.from({ length: Math.min(4, Number(p.extraCount) || 0) }, (_, i) => `<div class="pd-img"><img data-i="${i + 1}" data-extra="${i + 1}" src="${escapeHtml(imgOf(p))}" class="loading" alt="${escapeHtml(p.name)}" /></div>`).join("")}
      </div>
      ${Number(p.extraCount) > 0 ? `<div class="pd-dots" id="pdDots">${Array.from({ length: 1 + Math.min(4, Number(p.extraCount) || 0) }, (_, i) => `<i class="${i ? "" : "on"}"></i>`).join("")}</div>` : ""}
      <span class="pd-zoom" aria-hidden="true">🔍</span>
    </div>
    ${p.videoUrl ? `<div class="pd-vid"><p class="variants-h">▶ Video</p>${videoEmbed(p.videoUrl)}</div>` : ""}
    <small class="cat">${escapeHtml(categoryLabel(p.category))}</small>
    <h2>${escapeHtml(many ? group.title : p.name)}</h2>
    ${
      many
        ? `<div class="variants" role="radiogroup" aria-label="O'lchamni tanlang">
        <p class="variants-h">O'lchamni tanlang (${group.items.length} xil):</p>
        ${group.items
          .map(
            (v, i) => `<button type="button" class="variant ${v.id === p.id ? "on" : ""}" role="radio" aria-checked="${v.id === p.id}" data-variant="${v.id}" ${v.stock === 0 ? "data-out" : ""}>
            <span>${escapeHtml(labels[i])}</span><b>${hasPrice(v) ? formatPrice(effectivePrice(v)) : "—"}</b></button>`
          )
          .join("")}
      </div>`
        : ""
    }
    <div class="prices big">${priceHtml(p)}</div>
    ${p.description ? `<p class="pd-desc">${escapeHtml(p.description).replace(/\n/g, "<br>")}</p>` : ""}
    <ul class="perks"><li>${escapeHtml(SHOP.delivery)}</li>${p.category === "matras" ? "<li>5 yil kafolat</li>" : ""}</ul>
    <div class="pd-actions">
      ${hasPrice(p)
        ? `<button class="btn btn-yellow" data-add="${p.id}" ${out ? "disabled" : ""}>${out ? "Tugagan" : "Savatga qo'shish"}</button>`
        : `<button class="btn btn-yellow" type="button" data-ask="${escapeHtml(p.name)} — narxi qancha?">Narxini so'rash</button>`}
      <a class="btn btn-dark" href="${SHOP.phoneHref}">Qo'ng'iroq</a>
    </div>
    <button class="btn btn-ask" type="button" data-ask="${escapeHtml(many ? group.title : p.name)}">💬 Savol berish</button>`;
  $("#productBody [data-add]")?.addEventListener("click", () => {
    addToCart(p.id);
    $("#productDlg").close();
  });
  $$("#productBody [data-variant]").forEach((b) =>
    b.addEventListener("click", () => {
      if (b.dataset.variant !== p.id) openProduct(b.dataset.variant);
    })
  );
  if (!$("#productDlg").open) $("#productDlg").showModal();
  const track = $("#pdTrack");
  const slides = () => $$("#pdTrack img").map((i) => i.src);
  track.addEventListener("click", (e) => {
    const im = e.target.closest("img");
    if (im) openZoom(slides(), Number(im.dataset.i) || 0);
  });
  if ($("#pdDots")) {
    track.addEventListener("scroll", () => {
      const i = Math.round(track.scrollLeft / track.clientWidth);
      $$("#pdDots i").forEach((d, k) => d.classList.toggle("on", k === i));
    }, { passive: true });
  }
  const here = () => location.hash === "#p=" + p.id;
  if (p.hasImage) {
    try {
      const snap = await getDoc(doc(db, "productImages", p.id));
      if (snap.exists() && $("#pdImg") && here()) {
        $("#pdImg").src = snap.data().data;
        updateZoomSource(0, snap.data().data);
      }
    } catch (_) {
      /* kichik rasm qoladi */
    }
  }
  // Qo'shimcha rasmlar (productImages/<id>__1 … __4)
  $$("#pdTrack [data-extra]").forEach(async (im) => {
    try {
      const snap = await getDoc(doc(db, "productImages", `${p.id}__${im.dataset.extra}`));
      if (snap.exists() && here()) {
        im.src = snap.data().data;
        im.classList.remove("loading");
        updateZoomSource(Number(im.dataset.i), im.src);
      } else im.closest(".pd-img")?.remove();
    } catch (_) {
      im.closest(".pd-img")?.remove();
    }
  });
}
$("#productDlg").addEventListener("close", () => {
  if (location.hash.startsWith("#p=")) history.replaceState(null, "", location.pathname);
});

// ---------- Savat ----------
function loadCart() {
  try {
    return JSON.parse(localStorage.getItem("fp_cart") || "[]");
  } catch (_) {
    return [];
  }
}
function saveCart() {
  try {
    localStorage.setItem("fp_cart", JSON.stringify(cart));
  } catch (_) {}
  updateCartCount();
}
function updateCartCount() {
  const n = cart.reduce((s, i) => s + i.qty, 0);
  const el = $("#cartCount");
  el.textContent = n;
  el.hidden = n === 0;
}
function addToCart(id) {
  const p = products.find((x) => x.id === id);
  if (!p) return;
  if (!hasPrice(p)) return openProduct(id);
  const row = cart.find((i) => i.id === id);
  if (row) row.qty += 1;
  else cart.push({ id, qty: 1 });
  saveCart();
  toast(`"${p.name}" savatga qo'shildi`);
}
function cartLines() {
  return cart
    .map((i) => {
      const p = products.find((x) => x.id === i.id);
      return p ? { ...i, p, price: effectivePrice(p) } : null;
    })
    .filter(Boolean);
}

function renderCart() {
  const lines = cartLines();
  if (!lines.length) {
    $("#cartItems").innerHTML = `<p class="empty">Savat bo'sh. Katalogdan mahsulot tanlang.</p>`;
    $("#cartFooter").innerHTML = "";
    return;
  }
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0);
  $("#cartItems").innerHTML = lines
    .map(
      (l) => `<div class="line">
      <img src="${escapeHtml(imgOf(l.p))}" alt="${escapeHtml(l.p.name || "")}" />
      <div class="line-info"><b>${escapeHtml(l.p.name)}</b><span>${formatPrice(l.price)}</span></div>
      <div class="qty">
        <button data-dec="${l.id}" aria-label="Kamaytirish">−</button><span>${l.qty}</span><button data-inc="${l.id}" aria-label="Ko'paytirish">+</button>
      </div>
    </div>`
    )
    .join("");
  $("#cartFooter").innerHTML = `
    <div class="total"><span>Jami:</span><b>${formatPrice(total)}</b></div>
    <form id="orderForm" class="order-form" novalidate>
      <h3>Buyurtma berish</h3>
      <label>Ismingiz<input name="name" required maxlength="60" autocomplete="name" /></label>
      <label>Telefon raqam<input name="phone" required inputmode="tel" placeholder="+998 90 123 45 67" autocomplete="tel" /></label>
      <label>Manzil (viloyat, shahar)<input name="address" maxlength="120" placeholder="Masalan: Farg'ona, Marg'ilon" /></label>
      <label>Izoh<textarea name="comment" rows="2" maxlength="300"></textarea></label>
      <button class="btn btn-yellow btn-block" type="submit">Buyurtmani yuborish</button>
      <p class="hint">Buyurtmadan so'ng siz bilan bog'lanamiz. ${escapeHtml(SHOP.delivery)}. <span style="opacity:.4">v9</span></p>
    </form>`;
  $("#orderForm").addEventListener("submit", submitOrder);
}

$("#cartItems").addEventListener("click", (e) => {
  const inc = e.target.closest("[data-inc]");
  const dec = e.target.closest("[data-dec]");
  if (!inc && !dec) return;
  const id = (inc || dec).dataset[inc ? "inc" : "dec"];
  const row = cart.find((i) => i.id === id);
  if (!row) return;
  row.qty += inc ? 1 : -1;
  if (row.qty <= 0) cart = cart.filter((i) => i.id !== id);
  saveCart();
  renderCart();
});

$("#cartOpen").addEventListener("click", () => {
  renderCart();
  $("#cartDlg").showModal();
});

async function submitOrder(e) {
  e.preventDefault();
  const form = e.target;
  const f = form.elements;
  const name = f.name.value.trim();
  const phone = normalizePhone(f.phone.value);
  if (name.length < 2) return toast("Ismingizni yozing", "err");
  if (!phone) return toast("Telefon raqamni to'g'ri yozing: +998 XX XXX XX XX", "err");
  const lines = cartLines();
  if (!lines.length) return;
  const order = {
    name,
    phone,
    address: f.address.value.trim(),
    comment: f.comment.value.trim(),
    items: lines.map((l) => ({ id: l.id, name: l.p.name, price: l.price, qty: l.qty })),
    total: lines.reduce((s, l) => s + l.price * l.qty, 0),
    status: "Yangi",
    createdAt: serverTimestamp(),
  };
  const btn = form.querySelector("button[type=submit]");
  btn.disabled = true;
  btn.textContent = "Yuborilmoqda…";
  try {
    // Narx va jami summa serverda hisoblanadi — brauzerdagi narxga ishonilmaydi
    const r = await fetch("/api/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        phone,
        address: order.address,
        comment: order.comment,
        items: lines.map((l) => ({ id: l.id, qty: l.qty })),
      }),
    });
    const j = await r.json().catch(() => ({ ok: false }));
    if (!r.ok || !j.ok) {
      const e = new Error(j.reason || "xato");
      e.code = j.reason || r.status;
      throw e;
    }
    const ref = { id: j.id };
    order.items = j.items;
    order.total = j.total;
    fetch("/api/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...order, createdAt: undefined, id: ref.id }),
    }).catch(() => {});
    cart = [];
    saveCart();
    $("#cartItems").innerHTML = `<div class="done">
      <div class="done-ico">✓</div>
      <h3>Buyurtmangiz qabul qilindi!</h3>
      <p>Raqam: <b>#${ref.id.slice(0, 6).toUpperCase()}</b>. Tez orada siz bilan bog'lanamiz.</p>
      <a class="btn btn-dark" href="${SHOP.phoneHref}">${escapeHtml(SHOP.phone)}</a>
    </div>`;
    $("#cartFooter").innerHTML = "";
  } catch (err) {
    console.error(err);
    toast("Yuborib bo'lmadi (" + (err.code || "xato") + "). Iltimos, qo'ng'iroq qiling: " + SHOP.phone, "err");
    let box = form.querySelector(".order-err");
    if (!box) {
      box = document.createElement("p");
      box.className = "order-err";
      box.style.cssText = "color:#c62828;font-weight:600;margin:10px 0 0;word-break:break-word";
      btn.after(box);
    }
    box.textContent = "Xato: " + (err.code || "") + " " + (err.message || "");
    btn.disabled = false;
    btn.textContent = "Buyurtmani yuborish";
  }
}

// Buyurtmani Firestore REST API orqali yozish: aniq javob (yoki xato) qaytaradi, qotib qolmaydi.
function fsValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "string") return { stringValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "boolean") return { booleanValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fsValue) } };
  return { mapValue: { fields: fsFields(v) } };
}
function fsFields(o) {
  const f = {};
  Object.entries(o).forEach(([k, v]) => (f[k] = fsValue(v)));
  return f;
}
async function createOrderRest(order) {
  const { createdAt, ...data } = order;
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const rnd = crypto.getRandomValues(new Uint8Array(20));
  const id = Array.from(rnd, (n) => abc[n % abc.length]).join("");
  const base = `projects/${firebaseConfig.projectId}/databases/${DATABASE_ID}/documents`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(
      `https://firestore.googleapis.com/v1/${base}:commit?key=${firebaseConfig.apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({
          writes: [
            {
              update: { name: `${base}/orders/${id}`, fields: fsFields(data) },
              updateTransforms: [{ fieldPath: "createdAt", setToServerValue: "REQUEST_TIME" }],
              currentDocument: { exists: false },
            },
          ],
        }),
      }
    );
    if (!res.ok) {
      let msg = "HTTP " + res.status;
      try {
        const j = await res.json();
        msg = (j.error && (j.error.status || j.error.message)) || msg;
      } catch (_) {}
      const e = new Error(msg);
      e.code = msg;
      throw e;
    }
    return { id };
  } catch (err) {
    if (err.name === "AbortError") err.code = "internet sekin / javob yo'q";
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- Dialoglar ----------
$$("dialog").forEach((d) => {
  d.addEventListener("click", (e) => {
    if (e.target === d || e.target.closest("[data-close]")) d.close();
  });
});

window.addEventListener("hashchange", () => {
  const m = location.hash.match(/^#p=(.+)$/);
  if (m && !$("#productDlg").open) openProduct(m[1]);
});

// ---------- Yuklash ----------
// Tayyor kataloglar (/catalog/*.json) — bazaga qo'shilmagan bo'lsa ham saytda ko'rinadi.
// Bazada shu ID yoki nomdagi mahsulot bo'lsa, bazadagisi ishlatiladi (admin o'zgartirishi/yashirishi mumkin).
const CATALOGS = ["higold-oshxona", "higold-garderob", "shablonlar", "drsleep"];
let catalogItems = [];
async function loadCatalogs() {
  const all = await Promise.all(
    CATALOGS.map((k) =>
      fetch(`/catalog/${k}.json`)
        .then((r) => (r.ok ? r.json() : { items: [] }))
        .then((d) => d.items || [])
        .catch(() => [])
    )
  );
  catalogItems = all.flat().map((it) => ({
    salePrice: null,
    stock: null,
    thumb: "",
    hasImage: false,
    active: true,
    ...it,
    imgUrl: (it.imgUrl || "").replace(/^https?:\/\/furnipart-shop\.vercel\.app/, ""),
  }));
}
renderChips();
updateCartCount();
if (!configured) {
  $("#grid").innerHTML = "";
  $("#empty").hidden = false;
  $("#empty").textContent = "Sayt sozlanmoqda…";
} else {
  let dbAll = [];
  let dbReady = false;
  const refresh = () => {
    const seenIds = new Set(dbAll.map((p) => p.id));
    const seenNames = new Set(dbAll.map((p) => (p.name || "").trim().toLowerCase()));
    const extra = catalogItems.filter(
      (it) => !seenIds.has(it.id) && !seenNames.has(it.name.trim().toLowerCase())
    );
    products = [...dbAll.filter((p) => p.active !== false), ...extra];
    if (!products.length && !dbReady) return;
    renderChips();
    renderGrid();
    updateCartCount();
    const m = location.hash.match(/^#p=(.+)$/);
    if (m && !$("#productDlg").open) openProduct(m[1]);
  };
  loadCatalogs().then(refresh);
  const q = query(collection(db, "products"), orderBy("createdAt", "desc"));
  onSnapshot(
    q,
    (snap) => {
      dbAll = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      dbReady = true;
      refresh();
    },
    (err) => {
      console.error(err);
      dbReady = true;
      refresh();
      if (!products.length) {
        $("#grid").innerHTML = "";
        $("#empty").hidden = false;
        $("#empty").textContent = "Mahsulotlarni yuklab bo'lmadi. Sahifani yangilang.";
      }
    }
  );
}
