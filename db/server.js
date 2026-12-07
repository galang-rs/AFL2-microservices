const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT || 4000);
const DB_DIR = process.env.DB_DIR || '/data/sqllite';
const DB_FILE = process.env.DB_FILE || path.join(DB_DIR, 'users.db');
const BACKUP_DIR = process.env.BACKUP_DIR || '/data/backup';

// Pastikan direktori penyimpanan SQLite dan backup tersedia
fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
try {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
} catch {
  // Abaikan jika direktori backup tidak dikonfigurasi
}

// Inisialisasi database SQLite dan buat tabel users jika belum ada
const db = new DatabaseSync(DB_FILE);
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
`);

function syncBackup() {
  try {
    if (fs.existsSync(BACKUP_DIR) && fs.existsSync(DB_FILE)) {
      fs.copyFileSync(DB_FILE, path.join(BACKUP_DIR, 'users-backup.db'));
    }
  } catch (err) {
    console.error('[DB] Gagal menyalin backup volume:', err.message);
  }
}

syncBackup();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 64) {
        reject(new Error('Payload terlalu besar'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Format JSON tidak valid'));
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && url.pathname === '/health') {
    const row = db.prepare('SELECT COUNT(*) AS total FROM users').get();
    return sendJson(res, 200, {
      status: 'ok',
      service: 'afl2-sqlite-db',
      dbFile: DB_FILE,
      userCount: row.total,
    });
  }

  if (req.method === 'GET' && url.pathname === '/api/users') {
    const users = db
      .prepare('SELECT id, username, created_at FROM users ORDER BY id ASC')
      .all();
    return sendJson(res, 200, { ok: true, users });
  }

  if (req.method === 'POST' && url.pathname === '/api/register') {
    try {
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');

      if (!username || !password) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Username dan password wajib diisi.',
        });
      }

      const existing = db
        .prepare('SELECT id FROM users WHERE username = ?')
        .get(username);
      if (existing) {
        return sendJson(res, 409, {
          ok: false,
          error: `Username "${username}" sudah terdaftar.`,
        });
      }

      const passwordHash = hashPassword(password);
      const result = db
        .prepare('INSERT INTO users (username, password_hash) VALUES (?, ?)')
        .run(username, passwordHash);

      syncBackup();
      console.log(`[DB] User baru terdaftar: ${username} (id=${result.lastInsertRowid})`);

      return sendJson(res, 201, {
        ok: true,
        user: {
          id: Number(result.lastInsertRowid),
          username,
        },
      });
    } catch (err) {
      return sendJson(res, 400, {
        ok: false,
        error: err.message || 'Gagal memproses registrasi.',
      });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/login') {
    try {
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');

      if (!username || !password) {
        return sendJson(res, 400, {
          ok: false,
          error: 'Username dan password wajib diisi.',
        });
      }

      const user = db
        .prepare('SELECT id, username, password_hash, created_at FROM users WHERE username = ?')
        .get(username);

      if (!user || !verifyPassword(password, user.password_hash)) {
        return sendJson(res, 401, {
          ok: false,
          error: 'Username atau password salah.',
        });
      }

      console.log(`[DB] Login berhasil: ${user.username}`);
      return sendJson(res, 200, {
        ok: true,
        user: {
          id: user.id,
          username: user.username,
          created_at: user.created_at,
        },
      });
    } catch (err) {
      return sendJson(res, 400, {
        ok: false,
        error: err.message || 'Gagal memproses login.',
      });
    }
  }

  return sendJson(res, 404, { ok: false, error: 'Endpoint database tidak ditemukan.' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[DB] SQLite Microservice berjalan di port ${PORT}`);
  console.log(`[DB] Lokasi penyimpanan database: ${DB_FILE}`);
});

function shutdown() {
  console.log('[DB] Menutup koneksi SQLite...');
  try {
    db.close();
  } catch {}
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
