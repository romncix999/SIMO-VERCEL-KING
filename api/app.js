const { getDb, newCode, normalizeCode, getIp, isAdmin, crypto } = require("../lib/db");
const { runKing, encrypt } = require("../lib/king");

const KEY = process.env.SIDALI_KEY || "SIDALI";
const BASE = "https://gg-sidali-production.up.railway.app/api/sidali";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = (res, o, s = 200) => res.status(s).json(o);

// VPN/Proxy check (اختياري: VPN_CHECK=1). إلا فشل الفحص كيدوز (fail-open)
async function isVpn(ip) {
  if (process.env.VPN_CHECK !== "1" || ip === "unknown") return false;
  try {
    const r = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,proxy,hosting`, {
      signal: AbortSignal.timeout(3000),
    });
    const d = await r.json();
    return d.status === "success" && d.proxy === true;
  } catch (e) {
    return false;
  }
}

async function activeCode(db, uid) {
  const [r] = await db.execute(
    "SELECT a.*, c.auto, c.days FROM king_access a JOIN king_codes c ON c.code = a.code WHERE a.user_id = ? AND a.expire_at > ? ORDER BY a.expire_at DESC LIMIT 1",
    [uid, Date.now()]
  );
  return r[0] || null;
}

// فحص المستخدم: التوكن (+ VPN مؤقت، + IP صارم اختياري STRICT_IP=1)
async function guard(req, db, token) {
  const [r] = await db.execute("SELECT * FROM king_users WHERE token = ?", [String(token || "")]);
  const u = r[0];
  if (!u) return { err: { ok: false, state: "register", message: "Register first." } };
  const blocked = (reason) => ({ err: { ok: false, state: "blocked", reason, id: u.id, name: u.name } });
  // البلوكات الأوتوماتيكية القديمة (IP/VPN) كنحيدوها، غير بلوك الأدمين اليدوي كيبقى
  if (u.blocked && /^(IP changed|VPN)/i.test(u.reason || "")) {
    await db.execute("UPDATE king_users SET blocked = 0, reason = NULL WHERE id = ?", [u.id]);
    u.blocked = 0;
  }
  if (u.blocked) return blocked(u.reason || "Blocked");
  const ip = getIp(req);
  if (process.env.STRICT_IP === "1" && u.ip && ip !== u.ip) {
    await db.execute("UPDATE king_users SET blocked = 1, reason = ? WHERE id = ?", ["IP changed", u.id]);
    return blocked("IP changed");
  }
  // VPN: كنرفضو الطلب فقط (ماشي بلوك دايم). يطفي VPN ويعاود
  if (await isVpn(ip)) {
    return { err: { ok: false, state: "vpn", id: u.id, name: u.name, message: "Turn off your VPN, then try again." } };
  }
  await db.execute("UPDATE king_users SET last_seen = ?, ip = ? WHERE id = ?", [Date.now(), ip, u.id]);
  return { u };
}

async function admin(req, res, db, b) {
  if (!isAdmin(req)) { await sleep(500); return out(res, { ok: false, message: "Wrong admin code" }, 401); }
  const a = b.action;

  if (a === "a_list") {
    const [users] = await db.execute("SELECT u.id, u.name, u.phone, u.ip, u.created_at, u.last_seen, u.blocked, u.reason, (SELECT MAX(x.expire_at) FROM king_access x WHERE x.user_id = u.id AND x.expire_at > ?) AS active_until, (SELECT COUNT(*) FROM king_auto a WHERE a.user_id = u.id) AS auto_on FROM king_users u ORDER BY u.id DESC LIMIT 300", [Date.now()]);
    const [codes] = await db.execute("SELECT c.*, u.name AS uname FROM king_codes c LEFT JOIN king_users u ON u.id = c.user_id ORDER BY c.created_at DESC LIMIT 300");
    return out(res, { ok: true, users, codes });
  }
  if (a === "a_gen") {
    const days = parseInt(b.days), max = parseInt(b.max_uses), n = Math.min(parseInt(b.count) || 1, 50);
    if (!(days > 0) || !(max > 0)) return out(res, { ok: false, message: "Invalid days / uses" }, 400);
    const uid = b.user_id ? parseInt(b.user_id) : null;
    const codes = [];
    for (let i = 0; i < n; i++) {
      const c = newCode();
      await db.execute(
        "INSERT INTO king_codes (code, user_id, days, max_uses, note, created_at, auto) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [c, uid, days, max, String(b.note || "").slice(0, 100), Date.now(), b.auto ? 1 : 0]
      );
      codes.push(c);
    }
    return out(res, { ok: true, codes });
  }
  if (a === "a_code_del") {
    await db.execute("DELETE FROM king_codes WHERE code = ?", [String(b.code)]);
    await db.execute("DELETE FROM king_access WHERE code = ?", [String(b.code)]);
    return out(res, { ok: true });
  }
  if (a === "a_user") {
    const id = parseInt(b.id);
    if (b.op === "block") await db.execute("UPDATE king_users SET blocked = 1, reason = 'Blocked by admin' WHERE id = ?", [id]);
    else if (b.op === "unblock") await db.execute("UPDATE king_users SET blocked = 0, reason = '', ip = '' WHERE id = ?", [id]); // الـ IP الجديد كيتخزن عند أول دخول
    else if (b.op === "delete") { await db.execute("DELETE FROM king_users WHERE id = ?", [id]); await db.execute("DELETE FROM king_auto WHERE user_id = ?", [id]); }
    else return out(res, { ok: false, message: "Unknown op" }, 400);
    return out(res, { ok: true });
  }
  return out(res, { ok: false, message: "Unknown action" }, 400);
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return out(res, { ok: false, message: "Method not allowed" }, 405);
  const b = req.body || {};
  const a = String(b.action || "");

  try {
    const db = await getDb();
    if (a.startsWith("a_")) return await admin(req, res, db, b);

    const ip = getIp(req);

    if (a === "register" || a === "login") {
      const norm = (x) => String(x || "").trim().replace(/\s+/g, " ").slice(0, 60);
      const name = norm(b.name);
      const phone = String(b.phone || "").replace(/[^0-9+]/g, "").slice(0, 20);
      const digits = phone.replace(/\D/g, "");
      if (name.length < 2 || digits.length < 8) {
        return out(res, { ok: false, message: "Enter your name and WhatsApp number." }, 400);
      }
      const [all] = await db.execute("SELECT id, token, name, phone FROM king_users WHERE phone LIKE ? ORDER BY id ASC", ["%" + digits.slice(-8) + "%"]);
      const mine = all.filter((x) => x.phone.replace(/\D/g, "") === digits);

      if (a === "login") {
        const hit = mine.filter((x) => x.name.trim().replace(/\s+/g, " ").toLowerCase() === name.toLowerCase());
        if (!hit.length) { await sleep(500); return out(res, { ok: false, message: "Account not found. Check your name and number, or Register." }, 404); }
        // إلا كاين أكثر من حساب بنفس المعلومات، كنفضلو لي عندو كود صالح
        let pick = hit[0];
        for (const x of hit) { if (await activeCode(db, x.id)) { pick = x; break; } }
        return out(res, { ok: true, token: pick.token });
      }

      // register: الرقم ما كيتعاودش
      if (mine.length) return out(res, { ok: false, message: "This number is already registered. Use Login." }, 409);
      if (await isVpn(ip)) return out(res, { ok: false, message: "Turn off your VPN, then try again." }, 403);
      const [c] = await db.execute("SELECT COUNT(*) AS n FROM king_users WHERE ip = ?", [ip]);
      if (c[0].n >= (parseInt(process.env.MAX_PER_IP) || 10)) return out(res, { ok: false, message: "Too many accounts from this network. Contact the admin." }, 429);
      const token = crypto.randomBytes(24).toString("hex");
      await db.execute("INSERT INTO king_users (token, name, phone, ip, created_at) VALUES (?, ?, ?, ?, ?)", [token, name, phone, ip, Date.now()]);
      return out(res, { ok: true, token });
    }

    const g = await guard(req, db, b.token);
    if (g.err) return out(res, g.err, 403);
    const u = g.u;

    if (a === "me") {
      const c = await activeCode(db, u.id);
      const [au] = await db.execute("SELECT email, last_day, last_status FROM king_auto WHERE user_id = ?", [u.id]);
      return out(res, {
        ok: true, state: c ? "active" : "pending", id: u.id, name: u.name,
        expire: c ? Number(c.expire_at) : null, days: c ? c.days : 0,
        canAuto: !!(c && c.auto),
        autoOn: au.length > 0, autoEmail: au[0] ? au[0].email : "",
        autoLast: au[0] ? `${au[0].last_day} ${au[0].last_status}`.trim() : "",
      });
    }

    if (a === "redeem") {
      const code = normalizeCode(b.code);
      const [r] = await db.execute("SELECT * FROM king_codes WHERE code = ?", [code]);
      if (!r.length) { await sleep(600); return out(res, { ok: false, message: "Invalid code." }, 403); }
      const k = r[0];
      if (k.user_id && k.user_id !== u.id) return out(res, { ok: false, message: "This code belongs to another user." }, 403);
      // المدة كتبدا من نهار تصاوب الكود (ماشي من نهار كيدخلو الشخص)
      const expire = Number(k.created_at) + k.days * 86400000;
      if (expire <= Date.now()) return out(res, { ok: false, message: "This code has expired." }, 403);
      // نفس الشخص ما يقدرش يستعمل نفس الكود جوج مرات
      const [ex] = await db.execute("SELECT expire_at FROM king_access WHERE code = ? AND user_id = ?", [code, u.id]);
      if (ex.length) return out(res, { ok: false, message: "You already used this code." }, 403);
      // نحجزو بلاصة (واحد من max_uses أشخاص مختلفين)
      const [t] = await db.execute("UPDATE king_codes SET uses = uses + 1 WHERE code = ? AND uses < max_uses", [code]);
      if (!t.affectedRows) return out(res, { ok: false, message: "This code is full." }, 403);
      await db.execute("INSERT INTO king_access (code, user_id, expire_at, created_at) VALUES (?, ?, ?, ?)", [code, u.id, expire, Date.now()]);
      return out(res, { ok: true });
    }

    if (a === "king") {
      const email = String(b.email || "").trim();
      const password = String(b.password || "");
      if (!email.includes("@") || !password) return out(res, { ok: false, message: "Enter a valid email and password." }, 400);
      const c = await activeCode(db, u.id);
      if (!c) return out(res, { ok: false, state: "pending", message: "No active code. Enter a new code." }, 403);

      const [au] = await db.execute("SELECT 1 FROM king_auto WHERE user_id = ?", [u.id]);
      if (au.length) return out(res, { ok: false, message: "Turn off AUTOMATICALLY first." }, 403);
      const r = await runKing(email, password); // الإيميل والباسورد كيمشيو مباشرة، ما كيتخزنوش
      return out(res, { ok: r.ok, message: r.message }, r.ok ? 200 : r.status);
    }

    if (a === "auto_on") {
      const email = String(b.email || "").trim();
      const password = String(b.password || "");
      if (!email.includes("@") || !password) return out(res, { ok: false, message: "Enter a valid email and password." }, 400);
      const c = await activeCode(db, u.id);
      if (!c) return out(res, { ok: false, state: "pending", message: "No active code. Enter a new code." }, 403);
      if (!c.auto) return out(res, { ok: false, message: "Your code does not include AUTOMATICALLY." }, 403);
      // بلا تنفيذ دغيا (باش يتنفذ فوقتو المحدد). AUTO_RUN_NOW=1 كيرجع التنفيذ المباشر مع SUCCESS
      const runNow = process.env.AUTO_RUN_NOW === "1";
      let last = "", status = "Waiting for the next run";
      if (runNow) {
        const r = await runKing(email, password);
        if (!r.ok) return out(res, { ok: false, message: r.message }, r.status);
        last = require("../lib/king").today(); status = "SUCCESS";
      }
      await db.execute(
        "REPLACE INTO king_auto (user_id, email, pass_enc, last_day, last_status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        [u.id, email, encrypt(password), last, status, Date.now()]
      );
      return out(res, { ok: true, message: runNow ? "SUCCESS" : "AUTOMATICALLY enabled. It will run at the scheduled time." });
    }

    if (a === "auto_off") {
      await db.execute("DELETE FROM king_auto WHERE user_id = ?", [u.id]);
      return out(res, { ok: true });
    }

    return out(res, { ok: false, message: "Unknown action" }, 400);
  } catch (e) {
    console.error("app error:", e.message);
    return out(res, { ok: false, message: "Server error. Try again." }, 500);
  }
};
