const { getDb } = require("../lib/db");
const { runKing, decrypt, today } = require("../lib/king");

// كيتشغل كل ليلة من Vercel Cron (12:01 بتوقيت المغرب)
module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ ok: false });

  const db = await getDb();
  const day = today();
  const started = Date.now();
  // غير المستخدمين لي ما مبلوكيش، وعندهم كود auto باقي صالح، وما تنفذاش ليهم اليوم
  const [rows] = await db.execute(
    `SELECT a.user_id, a.email, a.pass_enc FROM king_auto a
     JOIN king_users u ON u.id = a.user_id AND u.blocked = 0
     WHERE a.last_day <> ? AND EXISTS (
       SELECT 1 FROM king_access x JOIN king_codes c ON c.code = x.code
       WHERE x.user_id = a.user_id AND x.expire_at > ? AND c.auto = 1)`,
    [day, Date.now()]
  );

  let done = 0, failed = 0;
  const queue = [...rows];
  const worker = async () => {
    while (queue.length && Date.now() - started < 50000) {
      const r = queue.shift();
      let ok = false, msg = "";
      try {
        const k = await runKing(r.email, decrypt(r.pass_enc));
        ok = k.ok; msg = k.ok ? "SUCCESS" : k.message;
      } catch (e) { msg = "Error"; }
      // الفاشل كيتعاود فـ التشغيل الموالي (last_day ما كيتبدلش)
      await db.execute("UPDATE king_auto SET last_status = ?, last_day = IF(?, ?, last_day) WHERE user_id = ?", [msg.slice(0, 190), ok ? 1 : 0, day, r.user_id]);
      ok ? done++ : failed++;
    }
  };
  await Promise.all([worker(), worker(), worker(), worker(), worker()]);
  res.status(200).json({ ok: true, done, failed, left: queue.length });
};
