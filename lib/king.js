const crypto = require("crypto");

// ====== إعدادات API ======
const API_KEY = process.env.FIREBASE_API_KEY || "AIzaSyBW1ZbMiUeDZHYUO2bY8Bfnf5rRgrQGPTM";
const VERIFY_URL = `https://www.googleapis.com/identitytoolkit/v3/relyingparty/verifyPassword?key=${API_KEY}`;
const BASE = "https://cpm-1.ogames.kz/api/progress-service/v1/";
const DEVICE_ID = process.env.CPM_DEVICE_ID || "c87460240af7281ae9a675c1a6ac9c39";

// CPM.Rating.TYPE order -> RatingData field name (من daily_max.py)
const TYPE_FIELD = [
  "t_distance",          // 0
  "time",                // 1
  "speed_banner",        // 2
  "gifts",               // 3
  "treasure",            // 4
  "cars",                // 5
  "race_win",            // 6
  "levels",              // 7
  "drift",               // 8
  "run",                 // 9
  "police",              // 10
  "block_post",          // 11
  "real_estate",         // 12
  "fuel",                // 13
  "car_trade",           // 14
  "car_exchange",        // 15
  "burnt_tire",          // 16
  "car_fix",             // 17
  "car_wash",            // 18
  "offroad",             // 19
  "passanger_distance",  // 20
  "reactions",           // 21
  "drift_max",           // 22
  "taxi",                // 23
  "delivery",            // 24
  "cargo",               // 25
  "push_ups",            // 26
  "slicer_cut",          // 27
  "car_collided",        // 28
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ====== HTTP helpers ======
async function http(method, url, payload, headers, timeout = 45000) {
  const hdrs = { Accept: "application/json", ...(headers || {}) };
  const opts = { method, headers: hdrs, signal: AbortSignal.timeout(timeout) };
  if (payload !== undefined && payload !== null) {
    hdrs["Content-Type"] = "application/json";
    opts.body = JSON.stringify(payload);
  }
  const r = await fetch(url, opts);
  const text = await r.text();
  return { status: r.status, text };
}

// ====== Login ======
async function login(email, password) {
  const { status, text } = await http("POST", VERIFY_URL, {
    email, password, returnSecureToken: true,
  });
  if (status !== 200) throw new Error(`Firebase login failed HTTP ${status}: ${text.slice(0, 160)}`);
  const d = JSON.parse(text);
  const token = d.idToken;
  if (!token) throw new Error("No idToken in login answer");
  const headers = {
    "X-Firebase-Token": "Bearer " + token,
    "X-Client-Platform": "Android",
    "X-Client-DeviceId": DEVICE_ID,
  };
  return { headers, uid: d.localId };
}

async function getJson(path, headers) {
  const { status, text } = await http("GET", BASE + path, null, headers);
  let json = null;
  try { json = JSON.parse(text); } catch {}
  return { status, json, text };
}

async function postRating(headers, ratingData) {
  return http("POST", BASE + "rating/update", { RatingData: ratingData }, headers);
}

// ====== الحقول لكل نوع مهمة ======
function fieldOf(task) {
  const t = task && task.type;
  if (typeof t === "number" && t >= 0 && t < TYPE_FIELD.length) return TYPE_FIELD[t];
  return null;
}

// ====== إكمال المهام اليومية (نفس منطق daily_max.py) ======
async function completeDailyTasks(headers, initialTasks, maxRounds = 5) {
  let tasks = initialTasks;
  for (let attempt = 1; attempt <= maxRounds; attempt++) {
    const pending = tasks.map((t, i) => ({ t, i })).filter(({ t }) => t.status !== 1);
    if (pending.length === 0) return { ok: true, tasks };

    const payload = {};
    for (const { t } of pending) {
      const name = fieldOf(t);
      if (!name) continue;
      const goal = Number(t.goal) || 1;
      const current = Number(t.current) || 0;
      let value = Math.max(goal, 1) * Math.pow(10, attempt - 1);
      if (value <= current) value = current + Math.max(goal, 1);
      if (!payload[name] || value > payload[name]) payload[name] = value;
    }
    if (Object.keys(payload).length === 0) return { ok: false, tasks, err: "no usable task types" };

    const { status, text } = await postRating(headers, payload);
    if (status !== 200) return { ok: false, tasks, err: `rating/update HTTP ${status}: ${text.slice(0, 160)}` };

    // إعادة قراءة rating/daily
    const daily = await getJson("rating/daily", headers);
    if (daily.status !== 200 || !daily.json) {
      return { ok: false, tasks, err: `rating/daily HTTP ${daily.status}` };
    }
    tasks = daily.json.tasks || tasks;
    if (tasks.every((t) => t.status === 1)) return { ok: true, tasks };
  }
  return { ok: false, tasks, err: `not complete after ${maxRounds} rounds` };
}

// ====== المهمة الرئيسية: King Rank ======
// نفس الـ interface القديم: (email, password) -> { ok, status, message }
async function runKing(email, password) {
  try {
    const { headers, uid } = await login(email, password);

    // 1) قراءة rating/daily
    const daily = await getJson("rating/daily", headers);
    if (daily.status !== 200 || !daily.json) {
      return { ok: false, status: daily.status, message: `rating/daily HTTP ${daily.status}: ${daily.text.slice(0, 120)}` };
    }
    let tasks = daily.json.tasks || [];

    // 2) قراءة rating
    const rating = await getJson("rating", headers);
    if (rating.status !== 200 || !rating.json) {
      return { ok: false, status: rating.status, message: `rating HTTP ${rating.status}: ${rating.text.slice(0, 120)}` };
    }

    // 3) إلا المهام اليومية ما كاملاش، كملهم
    const dailyDone = tasks.length > 0 && tasks.every((t) => t.status === 1);
    if (!dailyDone) {
      const r = await completeDailyTasks(headers, tasks, 5);
      if (!r.ok) {
        return { ok: false, status: 502, message: `daily tasks: ${r.err}` };
      }
      tasks = r.tasks;
    }

    // 4) دفع جميع الـ counters للحد الأقصى (باش King Rank يوصل)
    const maxPayload = {};
    for (const f of TYPE_FIELD) maxPayload[f] = 1e9;

    for (let attempt = 1; attempt <= 3; attempt++) {
      const pr = await postRating(headers, maxPayload);
      if (pr.status !== 200) {
        return { ok: false, status: 502, message: `rating/update HTTP ${pr.status}: ${pr.text.slice(0, 160)}` };
      }
      const r = await getJson("rating", headers);
      if (r.status !== 200 || !r.json) {
        return { ok: false, status: 502, message: `rating HTTP ${r.status}` };
      }
      const ach = r.json.achievements || {};
      const vals = Object.values(ach);
      if (vals.length > 0) {
        const top = Math.max(...vals);
        const allTop = vals.every((v) => v === top);
        if (allTop) {
          const rank = r.json.rank;
          return {
            ok: true,
            status: 200,
            message: `OK King Rank = ${rank} achievements ${vals.filter(v => v === top).length}/${vals.length}`,
          };
        }
      }
      await sleep(1000);
    }

    return { ok: false, status: 502, message: "achievements did not reach top tier" };
  } catch (e) {
    return { ok: false, status: 502, message: String(e.message || e) };
  }
}

// ====== التشفير (ما تبدلش) ======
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

// ====== التاريخ والساعة بتوقيت المغرب ======
function localParts() {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Casablanca",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", hourCycle: "h23",
  });
  const o = Object.fromEntries(f.formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { day: `${o.year}-${o.month}-${o.day}`, hour: parseInt(o.hour, 10) };
}
const today = () => localParts().day;

module.exports = { runKing, encrypt, decrypt, today, localParts };
