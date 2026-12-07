const crypto = require("crypto");

const KEY = process.env.SIDALI_KEY || "SIDALI";
const BASE = "https://gg-sidali-production.up.railway.app/api/sidali";

// تنفيذ مهمة King (كيتستعمل فـ app.js وفـ cron.js)
async function runKing(email, password) {
  const st = await fetch(`${BASE}/status?sidali=${KEY}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
  const sd = st.ok ? await st.json() : null;
  if (!sd || sd.ok !== true || sd.king_rank_enabled !== true) {
    return { ok: false, status: 503, message: "King service is disabled on server." };
  }
  const rr = await fetch(`${BASE}/king-rank`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sidali: KEY, email, password }),
    signal: AbortSignal.timeout(55000),
  });
  const d = await rr.json();
  if (!rr.ok || !d || d.ok !== true) {
    return { ok: false, status: 502, message: `Request rejected: ${d?.message || "Error"}` };
  }
  return { ok: true, status: 200, message: d.message || "CPM1 King Rank updated." };
}

// تشفير الباسورد (AES-256-GCM) بمفتاح AUTO_KEY من Vercel
function encKey() {
  if (!process.env.AUTO_KEY) throw new Error("AUTO_KEY is not set");
  return crypto.createHash("sha256").update(process.env.AUTO_KEY).digest();
}
function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", encKey(), iv);
  const data = Buffer.concat([c.update(String(text), "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64")).join(".");
}
function decrypt(s) {
  const [iv, tag, data] = String(s).split(".").map((x) => Buffer.from(x, "base64"));
  const d = crypto.createDecipheriv("aes-256-gcm", encKey(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString("utf8");
}

// التاريخ والساعة بتوقيت المغرب الحقيقي (كيتبدل وحدو فرمضان)
function localParts() {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Casablanca", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" });
  const o = Object.fromEntries(f.formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { day: `${o.year}-${o.month}-${o.day}`, hour: parseInt(o.hour, 10) };
}
const today = () => localParts().day;

module.exports = { runKing, encrypt, decrypt, today, localParts };
