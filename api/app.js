const { getDb, newCode, normalizeCode, getIp, isAdmin, crypto } = require("../lib/db");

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
    return d.status === "success" && (d.proxy === true || d.hosting === true);
  } catch (e) {
    return false;
  }
}

async function activeCode(db, uid) {
  const [r] = await db.execute(
    "SELECT * FROM king_codes WHERE user_id = ? AND uses < max_uses AND (expire_at IS NULL OR expire_at > ?) ORDER BY created_at LIMIT 1",
    [uid, Date.now()]
  );
  return r[0] || null;
}

// فحص المستخدم: التوكن + الـ IP + VPN
async function guard(req, db, token) {
  const [r] = await db.execute("SELECT * FROM king_users WHERE token = ?", [String(token || "")]);
  const u = r[0];
  if (!u) return { err: { ok: false, state: "register", message: "Register first." } };
  const blocked = (reason) => ({ err: { ok: false, state: "blocked", reason, id: u.id, name: u.name } });
  if (u.blocked) return blocked(u.reason || "Blocked");
  const ip = getIp(req);
  if (!u.ip) {
    await db.execute("UPDATE king_users SET ip = ? WHERE id = ?", [ip, u.id]);
    u.ip = ip;
  }
  const why = ip !== u.ip ? "IP changed (VPN?)" : (await isVpn(ip)) ? "VPN/Proxy detected" : "";
  if (why) {
    await db.execute("UPDATE king_users SET blocked = 1, reason = ? WHERE id = ?", [why, u.id]);
    return blocked(why);
  }
  await db.execute("UPDATE king_users SET last_seen = ? WHERE id = ?", [Date.now(), u.id]);
  return { u };
}

async function admin(req, res, db, b) {
  if (!isAdmin(req)) { await sleep(500); return out(res, { ok: false, message: "Wrong admin code" }, 401); }
  const a = b.action;

  if (a === "a_list") {
    const [users] = await db.execute("SELECT id, name, phone, ip, created_at, last_seen, blocked, reason FROM king_users ORDER BY id DESC LIMIT 300");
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
        "INSERT INTO king_codes (code, user_id, days, max_uses, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        [c, uid, days, max, String(b.note || "").slice(0, 100), Date.now()]
      );
      codes.push(c);
    }
    return out(res, { ok: true, codes });
  }
  if (a === "a_code_del") {
    await db.execute("DELETE FROM king_codes WHERE code = ?", [String(b.code)]);
    return out(res, { ok: true });
  }
  if (a === "a_user") {
    const id = parseInt(b.id);
    if (b.op === "block") await db.execute("UPDATE king_users SET blocked = 1, reason = 'Blocked by admin' WHERE id = ?", [id]);
    else if (b.op === "unblock") await db.execute("UPDATE king_users SET blocked = 0, reason = '', ip = '' WHERE id = ?", [id]); // الـ IP الجديد كيتخزن عند أول دخول
    else if (b.op === "delete") await db.execute("DELETE FROM king_users WHERE id = ?", [id]);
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

    if (a === "register") {
      const name = String(b.name || "").trim().slice(0, 60);
      const phone = String(b.phone || "").replace(/[^0-9+]/g, "").slice(0, 20);
      if (name.length < 2 || phone.replace(/\D/g, "").length < 8) {
        return out(res, { ok: false, message: "Enter your name and WhatsApp number." }, 400);
      }
      if (await isVpn(ip)) return out(res, { ok: false, message: "Turn off your VPN, then try again." }, 403);
      const [c] = await db.execute("SELECT COUNT(*) AS n FROM king_users WHERE ip = ?", [ip]);
      if (c[0].n >= 3) return out(res, { ok: false, message: "Too many accounts from this IP. Contact the admin." }, 429);
      const token = crypto.randomBytes(24).toString("hex");
      await db.execute("INSERT INTO king_users (token, name, phone, ip, created_at) VALUES (?, ?, ?, ?, ?)", [token, name, phone, ip, Date.now()]);
      return out(res, { ok: true, token });
    }

    const g = await guard(req, db, b.token);
    if (g.err) return out(res, g.err, 403);
    const u = g.u;

    if (a === "me") {
      const c = await activeCode(db, u.id);
      return out(res, {
        ok: true, state: c ? "active" : "pending", id: u.id, name: u.name,
        left: c ? c.max_uses - c.uses : 0, expire: c && c.expire_at ? Number(c.expire_at) : null,
      });
    }

    if (a === "redeem") {
      const code = normalizeCode(b.code);
      const [r] = await db.execute("SELECT * FROM king_codes WHERE code = ?", [code]);
      if (!r.length) { await sleep(600); return out(res, { ok: false, message: "Invalid code." }, 403); }
      const k = r[0];
      if (k.user_id && k.user_id !== u.id) return out(res, { ok: false, message: "This code belongs to another user." }, 403);
      if (k.expire_at && Number(k.expire_at) < Date.now()) return out(res, { ok: false, message: "This code has expired." }, 403);
      if (k.uses >= k.max_uses) return out(res, { ok: false, message: "This code has no uses left." }, 403);
      const expire = k.expire_at ? Number(k.expire_at) : Date.now() + k.days * 86400000;
      await db.execute("UPDATE king_codes SET user_id = ?, expire_at = ? WHERE code = ?", [u.id, expire, code]);
      return out(res, { ok: true });
    }

    if (a === "king") {
      const email = String(b.email || "").trim();
      const password = String(b.password || "");
      if (!email.includes("@") || !password) return out(res, { ok: false, message: "Enter a valid email and password." }, 400);
      const c = await activeCode(db, u.id);
      if (!c) return out(res, { ok: false, state: "pending", message: "No active code. Enter a new code." }, 403);

      // نحجزو استعمال واحد قبل الطلب (باش ما يتعداش العدد بطلبات متوازية)، ونرجعوه إلا فشل
      const [t] = await db.execute("UPDATE king_codes SET uses = uses + 1 WHERE code = ? AND uses < max_uses", [c.code]);
      if (!t.affectedRows) return out(res, { ok: false, state: "pending", message: "No uses left." }, 403);
      const refund = () => db.execute("UPDATE king_codes SET uses = uses - 1 WHERE code = ?", [c.code]);
      try {
        const st = await fetch(`${BASE}/status?sidali=${KEY}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
        const sd = st.ok ? await st.json() : null;
        if (!sd || sd.ok !== true || sd.king_rank_enabled !== true) {
          await refund();
          return out(res, { ok: false, message: "King service is disabled on server." }, 503);
        }
        // الإيميل والباسورد كيمشيو مباشرة، ما كيتخزنوش وما كيتسجلوش
        const rr = await fetch(`${BASE}/king-rank`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sidali: KEY, email, password }),
          signal: AbortSignal.timeout(55000),
        });
        const d = await rr.json();
        if (!rr.ok || !d || d.ok !== true) {
          await refund();
          return out(res, { ok: false, message: `Request rejected: ${d?.message || "Error"}` }, 502);
        }
        return out(res, { ok: true, message: d.message || "CPM1 King Rank updated." });
      } catch (e) {
        await refund();
        throw e;
      }
    }

    return out(res, { ok: false, message: "Unknown action" }, 400);
  } catch (e) {
    console.error("app error:", e.message);
    return out(res, { ok: false, message: "Server error. Try again." }, 500);
  }
};
