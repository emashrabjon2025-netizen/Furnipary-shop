// 📌 Post bo'yicha avtomatlashtirish — admin panel va /igbot panelida umumiy.
// Qoidaga BIR YOKI BIR NECHTA post bog'lanadi (medias), trigger: kalit so'zlar yoki
// shu postlardagi har qanday izoh (*), va shu qoidaning o'z izoh javoblari (replies).
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export const POST_FIELDS_HTML = `
  <fieldset class="ig-card-box ig-post-box">
    <legend>📌 Qaysi postlar uchun</legend>
    <div class="ig-post-sel" data-post-sel></div>
    <div class="btn-row">
      <button type="button" class="btn btn-line btn-sm" data-post-choose>📌 Post tanlash</button>
      <button type="button" class="btn btn-line btn-sm" data-post-clear hidden>✕ Hammasini olib tashlash</button>
    </div>
    <div class="ig-post-pane" data-post-pane hidden>
      <p class="muted small">Bir nechta postni belgilashingiz mumkin — bosib tanlang, qayta bossangiz bekor bo'ladi.</p>
      <div class="ig-post-grid" data-post-grid></div>
      <div class="btn-row"><button type="button" class="btn btn-dark btn-sm" data-post-done>✓ Tayyor</button></div>
    </div>
    <label class="switch" data-any-box hidden><input type="checkbox" name="anyComment" /> Tanlangan postlardagi <b>har qanday</b> izohga javob berish (kalit so'z shart emas)</label>
    <p class="muted small">Post tanlansa, qoida faqat shu postlar izohlarida ishlaydi va umumiy qoidalardan ustun turadi. Hech biri tanlanmasa — barcha postlar uchun umumiy qoida.</p>
  </fieldset>
  <label>Izoh ostiga javoblar — shu qoida uchun (ixtiyoriy, har qatorga bittasi; bo'sh bo'lsa umumiy javoblar ishlatiladi)<textarea name="replies" rows="3" placeholder="Lichkangizga narxini yozdim&#10;Direktni tekshiring, ma'lumot yubordik"></textarea></label>`;

// Qoidaga bog'langan postlar (eski qoidalarda — bitta "media")
const postsOf = (r) =>
  Array.isArray(r.medias) && r.medias.length
    ? r.medias.map((id, i) => ({ id: String(id), ...((r.mediaInfo || [])[i] || {}) }))
    : r.media
      ? [{ id: String(r.media), caption: r.mediaCap, link: r.mediaLink, thumb: r.mediaThumb, type: r.mediaType }]
      : [];

// form — qoida formasi; api(action) — serverdan postlar ro'yxatini oladi
export function postPicker(form, api) {
  form.querySelector('label textarea[name="dm"]').closest("label").insertAdjacentHTML("beforebegin", POST_FIELDS_HTML);
  const $ = (s) => form.querySelector(s);
  let sel = []; // [{id, caption, link, thumb, type}]
  let items = null;

  const show = () => {
    $("[data-post-sel]").innerHTML = sel.length
      ? `<b class="small">${sel.length} ta post tanlangan:</b><div class="ig-post-chips">${sel
          .map(
            (m) => `<span class="ig-post-chip">${m.thumb ? `<img src="${esc(m.thumb)}" alt="" />` : `<span class="ig-post-noimg">${esc(m.type || "Post")}</span>`}
              <small>${esc((m.caption || m.type || "Post").slice(0, 28))}</small>
              ${m.link ? `<a href="${esc(m.link)}" target="_blank" rel="noopener" title="Instagram'da ochish">↗</a>` : ""}
              <button type="button" data-unpick="${esc(m.id)}" title="Olib tashlash">✕</button></span>`
          )
          .join("")}</div>`
      : `<span class="muted small">Barcha postlar (umumiy qoida)</span>`;
    $("[data-post-clear]").hidden = !sel.length;
    $("[data-any-box]").hidden = !sel.length;
    if (!sel.length) form.anyComment.checked = false;
  };

  const renderGrid = () => {
    const ids = sel.map((m) => m.id);
    $("[data-post-grid]").innerHTML = items.length
      ? items
          .map(
            (m) => `<button type="button" class="ig-post-item ${ids.includes(m.id) ? "on" : ""}" data-pick="${esc(m.id)}">
              ${m.thumb ? `<img src="${esc(m.thumb)}" alt="" loading="lazy" />` : `<span class="ig-post-noimg">${esc(m.type)}</span>`}
              ${ids.includes(m.id) ? `<span class="ig-post-tick">✓</span>` : ""}
              <small>${esc(m.type)} · ${esc((m.at || "").slice(0, 10))}</small>
              <small class="muted">${esc((m.caption || "").slice(0, 60))}</small>
            </button>`
          )
          .join("")
      : `<p class="muted small">Akkauntda post topilmadi.</p>`;
  };

  $("[data-post-choose]").addEventListener("click", async () => {
    const pane = $("[data-post-pane]");
    if (!pane.hidden) return (pane.hidden = true);
    pane.hidden = false;
    if (!items) {
      $("[data-post-grid]").innerHTML = `<p class="muted small">Postlar yuklanmoqda…</p>`;
      const r = await api("media");
      if (!r.ok) return ($("[data-post-grid]").innerHTML = `<p class="danger small">${esc(r.reason || "Postlarni olib bo'lmadi")}</p>`);
      items = r.items || [];
    }
    renderGrid();
  });
  $("[data-post-grid]").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pick]");
    if (!b) return;
    const id = b.dataset.pick;
    if (sel.some((m) => m.id === id)) sel = sel.filter((m) => m.id !== id);
    else sel.push(items.find((m) => m.id === id));
    renderGrid();
    show();
  });
  $("[data-post-done]").addEventListener("click", () => ($("[data-post-pane]").hidden = true));
  $("[data-post-sel]").addEventListener("click", (e) => {
    const b = e.target.closest("[data-unpick]");
    if (!b) return;
    sel = sel.filter((m) => m.id !== b.dataset.unpick);
    show();
    if (items && !$("[data-post-pane]").hidden) renderGrid();
  });
  $("[data-post-clear]").addEventListener("click", () => {
    sel = [];
    show();
    if (items && !$("[data-post-pane]").hidden) renderGrid();
  });

  show();
  return {
    // Saqlashdan oldin: forma qiymatlari qoidaga qo'shiladi
    read(data) {
      data.medias = sel.map((m) => m.id);
      data.mediaInfo = sel.map((m) => ({ caption: m.caption || "", link: m.link || "", thumb: m.thumb || "", type: m.type || "" }));
      // eski maydonlar — birinchi post (orqaga moslik)
      const f = sel[0] || {};
      Object.assign(data, { media: f.id || "", mediaCap: f.caption || "", mediaLink: f.link || "", mediaThumb: f.thumb || "", mediaType: f.type || "" });
      data.replies = form.replies.value.split("\n").map((x) => x.trim()).filter(Boolean);
      if (sel.length && form.anyComment.checked) {
        const k = data.keywords.split(",").map((x) => x.trim()).filter(Boolean);
        if (!k.includes("*")) k.push("*");
        data.keywords = k.join(", ");
      }
      return data;
    },
    fill(r) {
      sel = postsOf(r);
      const k = String(r.keywords || "").split(",").map((x) => x.trim());
      form.anyComment.checked = sel.length > 0 && k.includes("*");
      form.keywords.value = k.filter((x) => x && x !== "*").join(", ");
      form.replies.value = (r.replies || []).join("\n");
      show();
    },
    reset() {
      sel = [];
      $("[data-post-pane]").hidden = true;
      show();
    },
  };
}

// Qoida kartochkasida postlar belgisi
export function postBadge(r) {
  const ps = postsOf(r);
  if (!ps.length) return "";
  const any = String(r.keywords || "").split(",").map((x) => x.trim()).includes("*");
  const thumbs = ps.slice(0, 4).map((m) => (m.thumb ? `<img src="${esc(m.thumb)}" alt="" />` : "")).join("");
  return `<div class="ig-post-badge">${thumbs}<span class="pill acc">📌 ${ps.length === 1 ? esc(ps[0].type || "Post") : ps.length + " ta post"}${any ? " · har qanday izoh" : ""}</span>${ps.length === 1 ? ` <small class="muted">${esc((ps[0].caption || "").slice(0, 50))}</small>` : ""}</div>`;
}
