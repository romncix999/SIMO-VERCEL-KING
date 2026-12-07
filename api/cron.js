const { getDb } = require("../lib/db");
const { runKing, decrypt, localParts } = require("../lib/king");

// Cron ديال AUTOMATICALLY.
// - كيتشغل من Vercel Cron (Authorization: Bearer CRON_SECRET) ولا من خدمة خارجية (?key=CRON_SECRET)
// - ?force=1 : تجربة دغيا، كيدير المهمة لكل المفعلين دابا (كيتجاهل اليوم والساعة)
module.exports = async (req, res) => {
  const secret = process.env.CRON_SECRET;
  const url = new URL(req.url, "http://x");
  const given = (req.headers.authorization || "").replace(/^Bearer /, "") || url.searchParams.get("key") || "";
  if (!secret || given !== secret) return res.status(401).json({ ok: false, message: "Unauthorized (check CRON_SECRET)" });

  const force = url.searchParams.get("force") === "1";
  const { day, hour } = localParts();
  // كيخدم غير بين 00:00 و 03:00 بتوقيت المغرب (باش ما يتكررش، وكيعاود الفاشل)
  if (!force && hour >= 3) return res.status(200).json({ ok: true, skipped: true, day, hour });

  const started = Date.now();
  const db = await getDb();
  const [rows] = await db.execute(
    `SELECT a.user_id, a.email, a.pass_enc FROM king_auto a
     JOIN king_users u ON u.id = a.user_id AND u.blocked = 0
     WHERE ${force ? "1=1" : "a.last_day <> ?"} AND EXISTS (
       SELECT 1 FROM king_access x JOIN king_codes c ON c.code = x.code
       WHERE x.user_id = a.user_id AND x.expire_at > ? AND c.auto = 1)`,
    force ? [Date.now()] : [day, Date.now()]
  );

  const results = [];
  const queue = [...rows];
  const worker = async () => {
    while (queue.length && Date.now() - started < 50000) {
      const r = queue.shift();
      let ok = false, msg = "";
      try {
        const k = await runKing(r.email, decrypt(r.pass_enc));
        ok = k.ok; msg = k.ok ? "SUCCESS" : k.message;
      } catch (e) { msg = "Error: " + String(e.message || e); }
      // الفاشل كيتعاود فالتشغيل الموالي (last_day ما كيتبدلش)
      await db.execute("UPDATE king_auto SET last_status = ?, last_day = IF(?, ?, last_day) WHERE user_id = ?", [msg.slice(0, 190), ok ? 1 : 0, day, r.user_id]);
      results.push({ user_id: r.user_id, ok, msg });
    }
  };
  await Promise.all([worker(), worker(), worker(), worker(), worker()]);
  console.log("cron", day, hour, JSON.stringify(results));
  res.status(200).json({ ok: true, day, hour, force, found: rows.length, done: results.filter((x) => x.ok).length, failed: results.filter((x) => !x.ok).length, left: queue.length, results });
};
