// 📌 Post bo'yicha avtomatlashtirish — admin panel va /igbot panelida umumiy.
// Qoidaga post bog'lanadi (media), trigger: kalit so'zlar yoki shu postdagi har qanday izoh (*),
// va shu qoidaning o'z izoh javoblari (replies).
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export const POST_FIELDS_HTML = `
  <fieldset class="ig-card-box ig-post-box">
    <legend>📌 Qaysi post uchun</legend>
    <div class="ig-post-sel" data-post-sel><span class="muted small">Barcha postlar (umumiy qoida)</span></div>
    <div class="btn-row">
      <button type="button" class="btn btn-line btn-sm" data-post-choose>📌 Post tanlash</button>
      <button type="button" class="btn btn-line btn-sm" data-post-clear hidden>✕ Barcha postlar</button>
    </div>
    <div class="ig-post-grid" data-post-grid hidden></div>
    <label class="switch" data-any-box hidden><input type="checkbox" name="anyComment" /> Shu postdagi <b>har qanday</b> izohga javob berish (kalit so'z shart emas)</label>
    <p class="muted small">Post tanlansa, qoida faqat shu post izohlarida ishlaydi va umumiy qoidalardan ustun turadi.</p>
  </fieldset>
  <label>Izoh ostiga javoblar — shu qoida uchun (ixtiyoriy, har qatorga bittasi; bo'sh bo'lsa umumiy javoblar ishlatiladi)<textarea name="replies" rows="3" placeholder="Lichkangizga paqir narxini yozdim&#10;Direktni tekshiring, ma'lumot yubordik"></textarea></label>`;

// form — qoida formasi; api(action) — serverdan postlar ro'yxatini oladi
export function postPicker(form, api) {
  form.querySelector('label textarea[name="dm"]').closest("label").insertAdjacentHTML("beforebegin", POST_FIELDS_HTML);
  const $ = (s) => form.querySelector(s);
  let cur = null; // {id, caption, link, thumb}
  let items = null;

  const show = () => {
    $("[data-post-sel]").innerHTML = cur
      ? `${cur.thumb ? `<img src="${esc(cur.thumb)}" alt="" />` : ""}<div><b>📌 ${esc(cur.type || "Post")}</b><small class="muted">${esc(cur.caption || "(izohsiz)")}</small>${cur.link ? `<a href="${esc(cur.link)}" target="_blank" rel="noopener" class="small">Instagram'da ochish ↗</a>` : ""}</div>`
      : `<span class="muted small">Barcha postlar (umumiy qoida)</span>`;
    $("[data-post-clear]").hidden = !cur;
    $("[data-any-box]").hidden = !cur;
    if (!cur) form.anyComment.checked = false;
  };

  $("[data-post-choose]").addEventListener("click", async () => {
    const grid = $("[data-post-grid]");
    if (!grid.hidden) return (grid.hidden = true);
    grid.hidden = false;
    if (!items) {
      grid.innerHTML = `<p class="muted small">Postlar yuklanmoqda…</p>`;
      const r = await api("media");
      if (!r.ok) return (grid.innerHTML = `<p class="danger small">${esc(r.reason || "Postlarni olib bo'lmadi")}</p>`), (items = null);
      items = r.items || [];
    }
    grid.innerHTML = items.length
      ? items
          .map(
            (m) => `<button type="button" class="ig-post-item ${cur && cur.id === m.id ? "on" : ""}" data-pick="${esc(m.id)}">
              ${m.thumb ? `<img src="${esc(m.thumb)}" alt="" loading="lazy" />` : `<span class="ig-post-noimg">${esc(m.type)}</span>`}
              <small>${esc(m.type)} · ${esc((m.at || "").slice(0, 10))}</small>
              <small class="muted">${esc((m.caption || "").slice(0, 60))}</small>
            </button>`
          )
          .join("")
      : `<p class="muted small">Akkauntda post topilmadi.</p>`;
  });
  $("[data-post-grid]").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pick]");
    if (!b) return;
    cur = items.find((m) => m.id === b.dataset.pick);
    $("[data-post-grid]").hidden = true;
    show();
  });
  $("[data-post-clear]").addEventListener("click", () => ((cur = null), show()));
  form.anyComment.addEventListener("change", () => {
    if (form.anyComment.checked && !form.keywords.value.trim()) form.keywords.placeholder = "(shart emas — har qanday izoh)";
  });

  return {
    // Saqlashdan oldin: forma qiymatlari qoidaga qo'shiladi
    read(data) {
      data.media = cur ? cur.id : "";
      data.mediaCap = cur ? cur.caption || "" : "";
      data.mediaLink = cur ? cur.link || "" : "";
      data.mediaThumb = cur ? cur.thumb || "" : "";
      data.mediaType = cur ? cur.type || "" : "";
      data.replies = form.replies.value.split("\n").map((x) => x.trim()).filter(Boolean);
      if (cur && form.anyComment.checked) {
        const k = data.keywords.split(",").map((x) => x.trim()).filter(Boolean);
        if (!k.includes("*")) k.push("*");
        data.keywords = k.join(", ");
      }
      return data;
    },
    fill(r) {
      cur = r.media ? { id: r.media, caption: r.mediaCap, link: r.mediaLink, thumb: r.mediaThumb, type: r.mediaType } : null;
      const k = String(r.keywords || "").split(",").map((x) => x.trim());
      form.anyComment.checked = !!r.media && k.includes("*");
      form.keywords.value = k.filter((x) => x && x !== "*").join(", ");
      form.replies.value = (r.replies || []).join("\n");
      show();
    },
    reset() {
      cur = null;
      $("[data-post-grid]").hidden = true;
      show();
    },
    anyChecked: () => !!cur && form.anyComment.checked,
  };
}

// Qoida kartochkasida post belgisi
export function postBadge(r) {
  if (!r.media) return "";
  const any = String(r.keywords || "").split(",").map((x) => x.trim()).includes("*");
  return `<div class="ig-post-badge">${r.mediaThumb ? `<img src="${esc(r.mediaThumb)}" alt="" />` : ""}<span class="pill acc">📌 ${esc(r.mediaType || "Post")}${any ? " · har qanday izoh" : ""}</span> <small class="muted">${esc((r.mediaCap || "").slice(0, 50))}</small></div>`;
}
