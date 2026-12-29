const crypto = require("crypto");

// ====== إعدادات API الجديد ======
const API_KEY = process.env.FIREBASE_API_KEY || "AIzaSyBW1ZbMiUeDZHYUO2bY8Bfnf5rRgrQGPTM";
const VERIFY_URL = `https://www.googleapis.com/identitytoolkit/v3/relyingparty/verifyPassword?key=${API_KEY}`;
const SIGNUP_URL = `https://www.googleapis.com/identitytoolkit/v3/relyingparty/signupNewUser?key=${API_KEY}`;
const UPDATE_URL = `https://identitytoolkit.googleapis.com/v1/accounts:update?key=${API_KEY}`;
const DELETE_URL = `https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${API_KEY}`;

const HOST = "europe-west1-cp-multiplayer.cloudfunctions.net";
const GET_URL = `https://${HOST}/GetPlayerRecords5`;
const SAVE_URL = `https://${HOST}/SavePlayerRecordsPartially9`;
const DEVICE_ID = "c87460240af7281ae9a675c1a6ac9c39";

const PROGRESS_BASE = "https://cpm-1.ogames.kz/api/progress-service/v1/";
const EVENTS_BASE = "https://cpm-1.ogames.kz/api/events-service/v1/events/";
const SESSION_EXTEND_URL = "https://cpm-1.ogames.kz/api/check-service/v1/session/extend";
const BP_JOIN_URL = PROGRESS_BASE + "bp/season/join";

// الحقول اللي كنملأوها بـ 10^9 (زد/نقص حسب ما كتشوف فـ RatingData)
const TYPE_FIELD = [
  "distance", "race", "race_win", "drift", "drift_max",
  "gifts", "treasure", "cars", "car_trade", "car_exchange",
  "police", "block_post", "taxi", "delivery", "cargo",
  "push_ups", "slicer_cut", "car_collided", "car_fix", "car_wash",
  "offroad", "passanger_distance", "reactions", "fuel",
  "real_estate", "time", "speed_banner", "levels", "run",
  "burnt_tire",
];

const EXTRA_FIELDS = [
  "distance", "race", "race_win", "drift", "drift_max",
  "gifts", "treasure", "cars", "car_trade", "car_exchange",
  "police", "block_post", "taxi", "delivery", "cargo",
  "push_ups", "slicer_cut", "car_collided", "car_fix", "car_wash",
  "offroad", "passanger_distance", "reactions", "fuel",
  "real_estate", "time", "speed_banner", "levels", "run",
  "burnt_tire",
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ====== HTTP helpers ======
async function getJson(url, headers = {}) {
  const r = await fetch(url, { headers: { Accept: "application/json", ...headers }, signal: AbortSignal.timeout(15000) });
  const tx = await r.text();
  return { status: r.status, text: tx };
}
async function postJson(url, body, headers = {}) {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  const tx = await r.text();
  return { status: r.status, text: tx };
}

// ====== Login / Auth ======
async function login(email, password) {
  const { status, text } = await postJson(VERIFY_URL, {
    email, password, returnSecureToken: true,
  });
  if (status !== 200) {
    let msg = "Login failed";
    try { msg = JSON.parse(text).error?.message || msg; } catch {}
    throw new Error(`login: ${msg}`);
  }
  return JSON.parse(text); // { idToken, localId, ... }
}

function progressHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    "X-Device-Id": DEVICE_ID,
  };
}

// ====== قراءة الـ rating ======
async function readRating(h) {
  const { status, text } = await getJson(PROGRESS_BASE + "rating", h);
  if (status !== 200) throw new Error(`rating HTTP ${status}: ${text.slice(0, 120)}`);
  return JSON.parse(text);
}

function analyse(rating) {
  const ach = rating.achievements || {};
  const tiers = Object.values(ach);
  const top = tiers.length ? Math.max(...tiers) : null;
  const done = top != null ? tiers.filter((v) => v === top).length : 0;
  return {
    done,
    total: tiers.length,
    rank: rating.rank,
    maxRank: rating.maxRank || rating.rankMax,
  };
}

// ====== المهمة الرئيسية ======
async function unlockKing(email, password) {
  // 1) Login
  const auth = await login(email, password);
  const token = auth.idToken;
  const uid = auth.localId;
  const h = progressHeaders(token);

  // 2) قراءة الحالة الحالية
  let r = await readRating(h);
  let { done, total, rank, maxRank } = analyse(r);

  if (total > 0 && done === total) {
    return { ok: true, status: 200, message: `OK King already max (rank=${rank}, achievements ${done}/${total})` };
  }

  // 3) تجهيز payload — نحافظو على الحقول الموجودة ونملأو المعروفة
  const current = r.ratingData || r.RatingData || {};
  const payload = { ...current };

  for (const f of TYPE_FIELD) payload[f] = 10 ** 9;
  for (const f of EXTRA_FIELDS) if (!(f in payload)) payload[f] = 10 ** 9;

  // 4) إرسال التحديث
  const { status, text } = await postJson(PROGRESS_BASE + "rating/update", { RatingData: payload }, h);
  if (status !== 200) {
    throw new Error(`rating/update HTTP ${status}: ${text.slice(0, 160)}`);
  }

  // 5) إعادة القراءة (polling) باش نتأكدو
  for (let i = 0; i < 6; i++) {
    await sleep(500);
    r = await readRating(h);
    ({ done, total, rank, maxRank } = analyse(r));
    if (total > 0 && done === total) {
      return { ok: true, status: 200, message: `OK King Rank = ${rank} achievements ${done}/${total}` };
    }
  }

  throw new Error(`achievements not all top tier (${done}/${total}), rank=${rank}, maxRank=${maxRank}`);
}

// ====== runKing كيستدعي unlockKing ويحافظ على نفس الـ interface ======
async function runKing(email, password) {
  try {
    const res = await unlockKing(email, password);
    return res; // { ok: true, status: 200, message }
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
