// Chek matnidan (OCR) tovar qatorlarini ajratadi: nom · soni · narxi · summasi.
// Qoida: qatordagi raqamlardan "soni × narx = summa" mos keladigan juftlikni qidiradi.
const NUM = /\d{1,3}(?:[ .,]\d{3})+(?:[.,]\d{2})?|\d+(?:[.,]\d{1,2})?/g;
const toN = (s) => Number(String(s).trim().replace(/[.,]\d{2}$/, "").replace(/[ .,](?=\d{3})/g, "")) || 0;
const close = (a, b) => Math.abs(a - b) <= Math.max(2, b * 0.012);

function cleanName(s) {
  return s
    .replace(/[|\[\]{}_=~^`"«»]+/g, " ")
    .replace(/^\s*[—\-–.:;,]*\s*\d{1,2}[\s.)|:]+(?=\S)/, " ") // tartib raqami
    .replace(/(^|\s)(шт\.?|wr|ur|ит|ш|w|м|кг|pcs|dona)\s*$/i, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s\-—–.,:;]+|[\s\-—–.,:;]+$/g, "")
    .trim();
}

// Raqam guruhlari ("8 800 149 600") minglik bo'shliq bilan bo'linganini bilmaymiz —
// barcha birlashtirish variantlarini sinab, "soni × narx = summa" mosini tanlaymiz.
function segmentations(groups) {
  const out = [];
  const rec = (i, acc) => {
    if (out.length > 400) return;
    if (i >= groups.length) return out.push(acc);
    let txt = groups[i].t;
    rec(i + 1, [...acc, { v: Number(txt), i: groups[i].i }]);
    for (let j = i + 1; j < groups.length && groups[j].t.length === 3 && /^[ .,]$/.test(groups[j].sep); j++) {
      txt += groups[j].t;
      rec(j + 1, [...acc, { v: Number(txt), i: groups[i].i }]);
    }
  };
  rec(0, []);
  return out;
}

function rowOf(line) {
  const clean = line.replace(/(\d)[.,](\d{2})(?!\d)/g, "$1"); // ,00 tiyinlarni olib tashlash
  const groups = [];
  const re = /\d+/g;
  let m, prevEnd = -1;
  while ((m = re.exec(clean))) {
    groups.push({ t: m[0], i: m.index, sep: prevEnd >= 0 ? clean.slice(prevEnd, m.index) : "" });
    prevEnd = m.index + m[0].length;
  }
  if (groups.length < 2) return null;
  const tail = groups.slice(-9);
  let best = null;
  for (const toks of segmentations(tail)) {
    const L = toks.length;
    // 1) soni × narx = summa — oxirgi uchta raqam
    if (L >= 3) {
      const [a, b, c] = toks.slice(-3);
      if (a.v > 0 && a.v <= 5000 && b.v > 0 && c.v >= b.v * 0.98 && close(a.v * b.v, c.v)) {
        const cand = { start: a.i, qty: a.v, price: Math.round((c.v / a.v) * 100) / 100, sum: c.v, score: 3 };
        if (!best || cand.score > best.score || (cand.score === best.score && cand.sum > best.sum)) best = cand;
      }
    }
    // 2) narx va summa — soni o'qilmagan
    if (L >= 2 && (!best || best.score < 2)) {
      const [b, c] = toks.slice(-2);
      if (b.v >= 100 && c.v >= b.v && c.v % b.v === 0 && c.v / b.v <= 5000) best = { start: b.i, qty: c.v / b.v, price: b.v, sum: c.v, score: 2 };
    }
  }
  if (best) return best;
  // 3) faqat summa (oxirgi raqam ≥ 1000) — soni 1 deb olinadi, tekshirish kerak
  const lastSeg = segmentations(groups.slice(-2)).pop();
  const last = lastSeg[lastSeg.length - 1];
  if (last.v >= 1000 && /[A-Za-zА-Яа-я]{3,}/.test(clean)) return { start: last.i, qty: 1, price: last.v, sum: last.v, warn: true };
  return null;
}

export function parseReceipt(text) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const items = [];
  let pending = [];
  let total = 0, client = "", date = "", time = "";
  for (const line of lines) {
    const low = line.toLowerCase();
    const dm = line.match(/(\d{2})[.\/](\d{2})[.\/](20\d{2})\s*(\d{1,2}:\d{2})?/);
    if (dm && !date) {
      date = `${dm[3]}-${dm[2]}-${dm[1]}`;
      time = dm[4] || "";
    }
    if (/жами|jami|итого|kaw|жам/i.test(low) && !/карз|qarz/.test(low)) {
      const ns = (line.match(NUM) || []).map(toN).filter((x) => x >= 1000);
      if (ns.length) total = Math.max(...ns);
      pending = [];
      continue;
    }
    const cm = line.match(/(?:мижоз|mijoz|клиент)\s*[;:.,]+\s*(.*)$/i);
    if (cm && !/эски|умумий|карз|eski|umumiy|qarz/i.test(low)) {
      client = cm[1].replace(/[^A-Za-zА-Яа-яЁёЎўҚқҒғҲҳʻʼ'\s\d]/g, " ").replace(/\s{2,}/g, " ").trim();
      continue;
    }
    if (/qulaylik|номланиши|nomlanishi|нарх|сумм|чек|ходм|чегирма|накт|терминал|клик|карзи|\+998/i.test(low)) {
      pending = [];
      continue;
    }
    const r = rowOf(line);
    if (r) {
      let name = cleanName(line.slice(0, r.start));
      if (pending.length) name = cleanName(pending.join(" ") + " " + name);
      items.push({ name: name || "?", qty: r.qty, price: r.price, sum: r.sum, warn: !!r.warn || !name });
      pending = [];
    } else if (/[A-Za-zА-Яа-я]{3,}/.test(line) && (line.match(/\d/g) || []).length <= 6) {
      pending.push(line.replace(/[|\[\]]+/g, " "));
      if (pending.length > 2) pending.shift();
    }
  }
  return { items, total, client, date, time };
}
