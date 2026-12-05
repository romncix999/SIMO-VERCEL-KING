const mysql = require("mysql2/promise");
const crypto = require("crypto");

let pool = null;
let ready = null;

// Clever Cloud (MySQL) — connectionLimit 1 باش ما نتعداوش الحد ديال الاتصالات فـ serverless
function getDb() {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      connectionLimit: 1,
      maxIdle: 1,
      idleTimeout: 10000,
      enableKeepAlive: true,
    });
  }
  if (!ready) {
    ready = (async () => {
      await pool.execute(`CREATE TABLE IF NOT EXISTS king_users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        token VARCHAR(64) NOT NULL UNIQUE,
        name VARCHAR(60) NOT NULL,
        phone VARCHAR(30) NOT NULL,
        ip VARCHAR(64) NOT NULL DEFAULT '',
        created_at BIGINT NOT NULL,
        last_seen BIGINT NULL,
        blocked TINYINT NOT NULL DEFAULT 0,
        reason VARCHAR(100) NOT NULL DEFAULT ''
      )`);
      await pool.execute(`CREATE TABLE IF NOT EXISTS king_codes (
        code VARCHAR(32) PRIMARY KEY,
        user_id INT NULL,
        days INT NOT NULL,
        max_uses INT NOT NULL,
        uses INT NOT NULL DEFAULT 0,
        note VARCHAR(100) NOT NULL DEFAULT '',
        created_at BIGINT NOT NULL,
        expire_at BIGINT NULL
      )`);
      await pool.execute(`CREATE TABLE IF NOT EXISTS king_access (
        id INT AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(32) NOT NULL,
        user_id INT NOT NULL,
        expire_at BIGINT NOT NULL,
        created_at BIGINT NOT NULL,
        UNIQUE KEY uq_code_user (code, user_id)
      )`);
      await pool.execute(`CREATE TABLE IF NOT EXISTS king_auto (
        user_id INT PRIMARY KEY,
        email VARCHAR(190) NOT NULL,
        pass_enc TEXT NOT NULL,
        last_day VARCHAR(10) NOT NULL DEFAULT '',
        last_status VARCHAR(200) NOT NULL DEFAULT '',
        created_at BIGINT NOT NULL
      )`);
      try { await pool.execute("ALTER TABLE king_codes ADD COLUMN auto TINYINT NOT NULL DEFAULT 0"); } catch (e) { if (e.code !== "ER_DUP_FIELDNAME") throw e; }
    })().catch((e) => { ready = null; throw e; });
  }
  return ready.then(() => pool);
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newCode() {
  const pick = (n) => Array.from(crypto.randomBytes(n), (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `KING-${pick(4)}-${pick(4)}`;
}

const normalizeCode = (c) => String(c || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");

const getIp = (req) =>
  String(req.headers["x-forwarded-for"] || req.headers["x-real-ip"] || "").split(",")[0].trim() || "unknown";

// كود الأدمين: simoxlegend01 (تقدر تبدلو بـ ADMIN_CODE فـ Environment Variables)
function isAdmin(req) {
  const a = Buffer.from(String(req.headers["x-admin-key"] || ""));
  const b = Buffer.from(String(process.env.ADMIN_CODE || "simoxlegend01"));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { getDb, newCode, normalizeCode, getIp, isAdmin, crypto };
