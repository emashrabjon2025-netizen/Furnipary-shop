// GitHub Actions har 30 daqiqada chaqiradi (.github/workflows/divan-tick.yml).
// Faqat jadval vaqti kelganda bitta vidyo yuboradi — boshqa paytda hech narsa qilmaydi.
const { tick } = require("./_divan");

module.exports = async (req, res) => {
  try {
    return res.status(200).json(await tick());
  } catch (e) {
    return res.status(500).json({ ok: false, reason: e.message });
  }
};
