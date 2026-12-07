const http = require('node:http');
const crypto = require('node:crypto');
const os = require('node:os');

const PORT = Number(process.env.PORT || 3000);
const DB_URL = (process.env.DB_URL || 'http://afl2-db:4000').replace(/\/+$/, '');
const INSTANCE_NAME = process.env.INSTANCE_NAME || os.hostname();
const SESSION_SECRET = process.env.SESSION_SECRET || 'afl2-microservice-secret-key';
const COOKIE_NAME = 'afl2_session';
let requestCount = 0;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function signSession(user) {
  const payload = {
    id: user.id,
    username: user.username,
    exp: Date.now() + 1000 * 60 * 60 * 6, // 6 jam
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySession(token) {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload.username || Date.now() > Number(payload.exp || 0)) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

function readFormBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1024 * 64) {
        reject(new Error('Form data terlalu besar'));
        req.destroy();
      }
    });
    req.on('end', () => {
      const params = new URLSearchParams(raw);
      resolve(Object.fromEntries(params.entries()));
    });
    req.on('error', reject);
  });
}

async function callDb(endpoint, options = {}) {
  const res = await fetch(`${DB_URL}${endpoint}`, {
    method: options.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

function renderLayout(title, bodyHtml) {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" href="data:," />
  <title>${escapeHtml(title)} - AFL-2 Microservice</title>
  <style>
    body { font-family: Arial, sans-serif; max-width: 560px; margin: 40px auto; padding: 0 16px; line-height: 1.5; }
    .box { border: 1px solid #ccc; padding: 16px; margin-bottom: 16px; }
    label { display: block; margin-top: 10px; font-weight: bold; }
    input { width: 100%; padding: 8px; margin-top: 4px; box-sizing: border-box; }
    button { margin-top: 14px; padding: 8px 16px; cursor: pointer; }
    .error { background: #ffe6e6; border: 1px solid #cc0000; color: #990000; padding: 10px; margin-bottom: 12px; }
    .success { background: #e6ffea; border: 1px solid #008822; color: #005511; padding: 10px; margin-bottom: 12px; }
    .meta { font-size: 13px; color: #555; background: #f5f5f5; padding: 10px; border: 1px solid #ddd; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th, td { border: 1px solid #ccc; padding: 6px 8px; text-align: left; }
  </style>
</head>
<body>
  ${bodyHtml}
  <div class="meta">
    <strong>Info Microservice:</strong><br />
    Web Container: <code>${escapeHtml(INSTANCE_NAME)}</code> (Hostname: <code>${escapeHtml(os.hostname())}</code> | Request #${requestCount})<br />
    Database Endpoint: <code>${escapeHtml(DB_URL)}</code>
  </div>
</body>
</html>`;
}

function sendHtml(res, statusCode, html, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    ...extraHeaders,
  });
  res.end(html);
}

function redirect(res, location, extraHeaders = {}) {
  res.writeHead(302, { Location: location, ...extraHeaders });
  res.end();
}

function renderRegisterPage({ error = '', username = '' } = {}) {
  return renderLayout(
    'Register',
    `<div class="box">
      <h1>Halaman Register</h1>
      ${error ? `<div class="error">${escapeHtml(error)}</div>` : ''}
      <form method="POST" action="/register">
        <label for="username">Username</label>
        <input id="username" type="text" name="username" value="${escapeHtml(username)}" required />

        <label for="password">Password</label>
        <input id="password" type="password" name="password" required />

        <label for="confirm_password">Confirm Password</label>
        <input id="confirm_password" type="password" name="confirm_password" required />

        <button type="submit">Register</button>
      </form>
      <p>Sudah punya akun? <a href="/login">Login di sini</a></p>
    </div>`
  );
}

function renderLoginPage({ error = '', success = '', username = '' } = {}) {
  return renderLayout(
    'Login',
    `<div class="box">
      <h1>Halaman Login</h1>
      ${error ? `<div class="error">${escapeHtml(error)}</div>` : ''}
      ${success ? `<div class="success">${escapeHtml(success)}</div>` : ''}
      <form method="POST" action="/login">
        <label for="username">Username</label>
        <input id="username" type="text" name="username" value="${escapeHtml(username)}" required />

        <label for="password">Password</label>
        <input id="password" type="password" name="password" required />

        <button type="submit">Login</button>
      </form>
      <p>Belum punya akun? <a href="/register">Register di sini</a></p>
    </div>`
  );
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname !== '/health') {
    requestCount += 1;
    console.log(`[WEB:${INSTANCE_NAME}] #${requestCount} ${req.method} ${url.pathname}`);
  }
  const cookies = parseCookies(req);
  const session = verifySession(cookies[COOKIE_NAME]);

  if (req.method === 'GET' && url.pathname === '/health') {
    const payload = JSON.stringify({
      status: 'ok',
      instance: INSTANCE_NAME,
      hostname: os.hostname(),
      dbUrl: DB_URL,
    });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(payload);
  }

  if (req.method === 'GET' && url.pathname === '/') {
    return redirect(res, session ? '/dashboard' : '/login');
  }

  if (req.method === 'GET' && url.pathname === '/register') {
    if (session) return redirect(res, '/dashboard');
    return sendHtml(res, 200, renderRegisterPage());
  }

  if (req.method === 'POST' && url.pathname === '/register') {
    try {
      const form = await readFormBody(req);
      const username = String(form.username || '').trim();
      const password = String(form.password || '');
      const confirmPassword = String(form.confirm_password || '');

      if (!username || !password || !confirmPassword) {
        return sendHtml(
          res,
          400,
          renderRegisterPage({
            error: 'Semua field (username, password, confirm password) wajib diisi.',
            username,
          })
        );
      }

      if (password !== confirmPassword) {
        return sendHtml(
          res,
          400,
          renderRegisterPage({
            error: 'Password dan Confirm Password tidak cocok.',
            username,
          })
        );
      }

      const dbRes = await callDb('/api/register', {
        method: 'POST',
        body: { username, password },
      });

      if (!dbRes.data.ok) {
        return sendHtml(
          res,
          dbRes.status,
          renderRegisterPage({
            error: dbRes.data.error || 'Gagal mendaftar.',
            username,
          })
        );
      }

      return redirect(res, '/login?status=registered');
    } catch (err) {
      return sendHtml(
        res,
        500,
        renderRegisterPage({
          error: `Gagal terhubung ke database service: ${err.message}`,
        })
      );
    }
  }

  if (req.method === 'GET' && url.pathname === '/login') {
    if (session) return redirect(res, '/dashboard');
    const status = url.searchParams.get('status');
    const success =
      status === 'registered'
        ? 'Registrasi berhasil! Silakan login dengan akun Anda.'
        : status === 'logged_out'
          ? 'Anda telah logout.'
          : '';
    return sendHtml(res, 200, renderLoginPage({ success }));
  }

  if (req.method === 'POST' && url.pathname === '/login') {
    try {
      const form = await readFormBody(req);
      const username = String(form.username || '').trim();
      const password = String(form.password || '');

      if (!username || !password) {
        return sendHtml(
          res,
          400,
          renderLoginPage({
            error: 'Username dan password wajib diisi.',
            username,
          })
        );
      }

      const dbRes = await callDb('/api/login', {
        method: 'POST',
        body: { username, password },
      });

      if (!dbRes.data.ok) {
        return sendHtml(
          res,
          dbRes.status,
          renderLoginPage({
            error: dbRes.data.error || 'Login gagal.',
            username,
          })
        );
      }

      const token = signSession(dbRes.data.user);
      return redirect(res, '/dashboard', {
        'Set-Cookie': `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax`,
      });
    } catch (err) {
      return sendHtml(
        res,
        500,
        renderLoginPage({
          error: `Gagal terhubung ke database service: ${err.message}`,
        })
      );
    }
  }

  if (req.method === 'GET' && url.pathname === '/dashboard') {
    if (!session) return redirect(res, '/login');

    let users = [];
    let dbError = '';
    try {
      const dbRes = await callDb('/api/users');
      users = dbRes.data.users || [];
    } catch (err) {
      dbError = err.message;
    }

    const rowsHtml = users
      .map(
        (u) =>
          `<tr><td>${escapeHtml(u.id)}</td><td>${escapeHtml(u.username)}</td><td>${escapeHtml(u.created_at)}</td></tr>`
      )
      .join('');

    const html = renderLayout(
      'Dashboard',
      `<div class="box">
        <h1>Dashboard</h1>
        <p>Selamat datang, <strong>${escapeHtml(session.username)}</strong>!</p>
        <p>Status: Anda berhasil login sebagai user <strong>${escapeHtml(session.username)}</strong>.</p>
        <p><a href="/dashboard">Refresh Halaman (Uji Load Balancer)</a></p>
        <form method="POST" action="/logout">
          <button type="submit">Logout</button>
        </form>
      </div>
      <div class="box">
        <h3>Daftar User di Database SQLite</h3>
        ${dbError ? `<div class="error">${escapeHtml(dbError)}</div>` : ''}
        <table>
          <thead><tr><th>ID</th><th>Username</th><th>Terdaftar Pada</th></tr></thead>
          <tbody>${rowsHtml || '<tr><td colspan="3">Belum ada data</td></tr>'}</tbody>
        </table>
      </div>`
    );

    return sendHtml(res, 200, html);
  }

  if (req.method === 'POST' && url.pathname === '/logout') {
    return redirect(res, '/login?status=logged_out', {
      'Set-Cookie': `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`,
    });
  }

  return sendHtml(
    res,
    404,
    renderLayout('404', '<div class="box"><h1>404 - Halaman Tidak Ditemukan</h1><p><a href="/">Kembali</a></p></div>')
  );
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[WEB:${INSTANCE_NAME}] Aplikasi web berjalan di port ${PORT}`);
  console.log(`[WEB:${INSTANCE_NAME}] Terhubung ke DB service: ${DB_URL}`);
});
