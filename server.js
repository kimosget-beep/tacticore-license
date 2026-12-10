// TACTICORE license server
// Persistent license and trial storage in Supabase PostgreSQL.
// Node 18+ (uses built-in fetch), no npm dependencies.

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const url = require('url');
const { notifyOrder } = require('./order-alert');

const PORT = process.env.PORT || 8799;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const ADMIN_PASS = process.env.ADMIN_PASS || 'changeme';
// The site's own admin page (tacticoreapp.com) may call this admin API with the
// admin's signed-in Supabase session instead of the panel password. Only these
// origins are allowed to read admin responses.
const ADMIN_ORIGINS = (process.env.ADMIN_ORIGINS || 'https://tacticoreapp.com,https://www.tacticoreapp.com')
  .split(',').map(x => x.trim()).filter(Boolean);
const TRIAL_HOURS = +(process.env.TRIAL_HOURS || 48);

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variable');
}

try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (_) {}

// ---- Supabase REST helpers ----
async function sbRequest(table, method = 'GET', query = '', payload = null) {
  const headers = {
    apikey: SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    Accept: 'application/json'
  };

  const options = { method, headers };

  if (payload !== null) {
    headers['Content-Type'] = 'application/json';
    headers.Prefer = 'resolution=merge-duplicates,return=minimal';
    options.body = JSON.stringify(payload);
  }

  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/${table}${query}`,
    options
  );

  const text = await response.text();

  if (!response.ok) {
    throw new Error(`Supabase ${method} ${table} failed (${response.status}): ${text}`);
  }

  if (!text) return null;

  try { return JSON.parse(text); }
  catch (_) { return text; }
}

async function sbUpsertLicenses() {
  const rows = Object.entries(DB).map(([code, data]) => ({ code, data }));
  if (rows.length) {
    await sbRequest('license_records', 'POST', '?on_conflict=code', rows);
  }
}

async function sbUpsertTrials() {
  const rows = Object.entries(TRIALS).map(([device, data]) => ({ device, data }));
  if (rows.length) {
    await sbRequest('license_trials', 'POST', '?on_conflict=device', rows);
  }
}

async function sbDeleteLicense(code) {
  await sbRequest('license_records', 'DELETE', `?code=eq.${encodeURIComponent(code)}`);
}

async function sbDeleteTrial(device) {
  await sbRequest('license_trials', 'DELETE', `?device=eq.${encodeURIComponent(device)}`);
}

// ---- signing key: keep the existing SIGN_PRIV_JWK unchanged ----
const KEYFILE = path.join(DATA_DIR, 'server-keys.json');
let privKey, pubJwk;

(function initKeys() {
  if (process.env.SIGN_PRIV_JWK) {
    try {
      const priv = JSON.parse(process.env.SIGN_PRIV_JWK);
      privKey = crypto.createPrivateKey({ key: priv, format: 'jwk' });
      pubJwk = { kty: priv.kty, crv: priv.crv, x: priv.x, y: priv.y };
      console.log('using signing key from SIGN_PRIV_JWK env');
      return;
    } catch (e) {
      console.error('bad SIGN_PRIV_JWK:', e.message);
      throw e;
    }
  }

  try {
    const k = JSON.parse(fs.readFileSync(KEYFILE, 'utf8'));
    privKey = crypto.createPrivateKey({ key: k.priv, format: 'jwk' });
    pubJwk = k.pub;
  } catch (_) {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    pubJwk = publicKey.export({ format: 'jwk' });
    fs.writeFileSync(KEYFILE, JSON.stringify({
      priv: privateKey.export({ format: 'jwk' }),
      pub: pubJwk
    }));
    privKey = privateKey;
    console.log('generated signing keypair (set SIGN_PRIV_JWK to make it permanent)');
  }
})();

// ---- in-memory cache, loaded from Supabase before the server starts ----
let DB = {};
let TRIALS = {};

function readLocalJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (_) { return {}; }
}

async function initStores() {
  const licenseRows = await sbRequest('license_records', 'GET', '?select=code,data');
  if (Array.isArray(licenseRows) && licenseRows.length) {
    for (const row of licenseRows) DB[row.code] = row.data || {};
    console.log(`loaded ${licenseRows.length} licenses from Supabase`);
  } else {
    // One-time migration: only import local JSON if the Supabase table is empty.
    DB = readLocalJson(path.join(DATA_DIR, 'licenses.json'));
    const count = Object.keys(DB).length;
    if (count) {
      await sbUpsertLicenses();
      console.log(`migrated ${count} local licenses to Supabase`);
    } else {
      console.log('no existing licenses found');
    }
  }

  const trialRows = await sbRequest('license_trials', 'GET', '?select=device,data');
  if (Array.isArray(trialRows) && trialRows.length) {
    for (const row of trialRows) TRIALS[row.device] = row.data || {};
    console.log(`loaded ${trialRows.length} trials from Supabase`);
  } else {
    // One-time migration: only import local JSON if the Supabase table is empty.
    TRIALS = readLocalJson(path.join(DATA_DIR, 'trials.json'));
    const count = Object.keys(TRIALS).length;
    if (count) {
      await sbUpsertTrials();
      console.log(`migrated ${count} local trials to Supabase`);
    } else {
      console.log('no existing trials found');
    }
  }
}

// ---- packages ----
const FEAT = { lib: 1, top: 2, b3d: 4, data: 8, live: 16, output: 32 };
const ALLFEAT = 63;
const PKG = {
  starter: { pkg: 1, name: 'Starter', days: 30, f6: 0 },
  pro: { pkg: 2, name: 'Pro', days: 90, f6: FEAT.lib },
  advanced: { pkg: 3, name: 'Advanced', days: 180, f6: FEAT.lib | FEAT.top | FEAT.b3d },
  master: { pkg: 4, name: 'Master', days: 365, f6: ALLFEAT },
  custom: { pkg: 9, name: 'مخصص', days: 30, f6: ALLFEAT }
};

// ---- v3 ONLA code ----
const LIC_DAY0 = Date.UTC(2024, 0, 1);
const DAYMS = 864e5;

function todayIdx() {
  const n = new Date();
  return Math.floor(
    (Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()) - LIC_DAY0) / DAYMS
  );
}

const b64u = b => Buffer.from(b).toString('base64')
  .replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

const normDev = s => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');

function devHash(dev) {
  return crypto.createHash('sha256').update('ONLA-DEV|' + normDev(dev)).digest().slice(0, 6);
}

function utf8cap(s, max) {
  let b = Buffer.from(String(s || ''), 'utf8');
  while (b.length > max) {
    s = String(s).slice(0, -1);
    b = Buffer.from(s, 'utf8');
  }
  return b;
}

function mintV3(dev, pkg, iat, exp, f6, name, pkgName) {
  const nb = utf8cap(name, 60);
  const pb = utf8cap(pkgName, 40);
  const dh = devHash(dev);
  const p = Buffer.alloc(15 + nb.length + pb.length);

  p[0] = 3;
  p[1] = pkg & 255;
  p[2] = (iat >> 8) & 255;
  p[3] = iat & 255;
  p[4] = (exp >> 8) & 255;
  p[5] = exp & 255;
  dh.copy(p, 6);
  p[12] = nb.length;
  nb.copy(p, 13);
  p[13 + nb.length] = f6 & 255;
  p[14 + nb.length] = pb.length;
  pb.copy(p, 15 + nb.length);

  const sig = crypto.createSign('SHA256')
    .update(p)
    .sign({ key: privKey, dsaEncoding: 'ieee-p1363' });

  return 'ONLA-' + b64u(Buffer.concat([p, sig]));
}

function genTC() {
  return 'TC-' + Array.from(
    { length: 4 },
    () => Math.random().toString(36).slice(2, 6).toUpperCase()
  ).join('-');
}

function body(req) {
  return new Promise(resolve => {
    let d = '';
    req.on('data', c => d += c);
    req.on('end', () => {
      try { resolve(JSON.parse(d || '{}')); }
      catch (_) { resolve({}); }
    });
  });
}

function json(res, code, obj) {
  res.writeHead(code, { 'content-type': 'application/json' });
  res.end(JSON.stringify(obj));
}

// CORS: the public endpoints stay open (the desktop app calls them from a local
// file), the admin API only answers the site's own origin.
function setCors(req, res, adminPath) {
  const origin = req.headers.origin || '';
  const allow = adminPath ? (ADMIN_ORIGINS.includes(origin) ? origin : '') : '*';
  if (allow) res.setHeader('access-control-allow-origin', allow);
  res.setHeader('vary', 'origin');
  res.setHeader('access-control-allow-headers', 'content-type,x-admin-pass,authorization');
  res.setHeader('access-control-allow-methods', 'GET,POST,OPTIONS');
}

// ---- admin auth: panel password OR a signed-in Supabase admin session ----
const adminCache = new Map();   // access token -> { email, at }
const ADMIN_CACHE_MS = 5 * 60 * 1000;
const authFails = new Map();    // ip -> { n, at }

function clientIp(req) {
  const f = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return f || req.socket.remoteAddress || '?';
}

function tooManyFails(ip) {
  const f = authFails.get(ip);
  if (!f) return false;
  if (Date.now() - f.at > 10 * 60 * 1000) { authFails.delete(ip); return false; }
  return f.n >= 25;
}

function noteFail(ip) {
  const f = authFails.get(ip);
  if (!f || Date.now() - f.at > 10 * 60 * 1000) authFails.set(ip, { n: 1, at: Date.now() });
  else f.n += 1;
  if (authFails.size > 500) authFails.clear();
}

// Validates a Supabase access token and requires the email to be in public.admins
// (the same rule the site's is_admin() uses).
async function supabaseAdminEmail(token) {
  const hit = adminCache.get(token);
  if (hit && Date.now() - hit.at < ADMIN_CACHE_MS) return hit.email;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${token}` }
  });
  if (!r.ok) return null;
  const u = await r.json().catch(() => null);
  const email = u && u.email ? String(u.email).toLowerCase() : '';
  if (!email) return null;
  const rows = await sbRequest('admins', 'GET',
    `?select=email&email=eq.${encodeURIComponent(email)}&limit=1`);
  if (!Array.isArray(rows) || !rows.length) return null;
  if (adminCache.size > 200) adminCache.clear();
  adminCache.set(token, { email, at: Date.now() });
  return email;
}

async function adminWho(req) {
  const pass = req.headers['x-admin-pass'] || '';
  if (pass && pass === ADMIN_PASS) return 'panel';
  const m = /^Bearer\s+(\S+)$/i.exec(req.headers['authorization'] || '');
  if (!m) return null;
  try { return await supabaseAdminEmail(m[1]); }
  catch (e) { console.error('token auth failed:', e.message); return null; }
}

function page(res, file) {
  try {
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store'
    });
    res.end(fs.readFileSync(path.join(__dirname, 'public', file), 'utf8'));
  } catch (_) {
    json(res, 404, { err: 'not found' });
  }
}

// ---- HTTP server ----
const srv = http.createServer(async (req, res) => {
  try {
    const u = url.parse(req.url, true);
    const adminPath = u.pathname.startsWith('/admin/');
    setCors(req, res, adminPath);

    if (req.method === 'OPTIONS') return json(res, 200, {});
    if (u.pathname === '/pubkey') return json(res, 200, { pub: pubJwk });

    // Order alert: called by the Supabase database webhook on public.orders INSERT
    if (u.pathname === '/order-alert' && req.method === 'POST') {
      const secret = process.env.ORDER_ALERT_SECRET || '';
      if (!secret || req.headers['x-alert-secret'] !== secret) return json(res, 401, { err: 'unauthorized' });
      let payload = null;
      try { payload = await body(req); } catch (e) { return json(res, 400, { err: 'bad json' }); }
      const rec = (payload && payload.record) || payload || {};
      try {
        const out = await notifyOrder(rec);
        console.log('order alert sent', rec.order_no || '', JSON.stringify(out));
        return json(res, 200, { ok: true });
      } catch (e) {
        console.error('order alert failed:', e.message);
        return json(res, 500, { ok: false, err: 'send failed' });
      }
    }

    // Client activation
    if (u.pathname === '/activate' && req.method === 'POST') {
      const { code, device } = await body(req);
      const L = DB[code];

      if (!L) return json(res, 200, { ok: false, reason: 'كود غير موجود' });
      if (L.revoked) return json(res, 200, { ok: false, reason: 'الترخيص ملغي' });
      if (!device) return json(res, 200, { ok: false, reason: 'رقم الجهاز غير متوفر' });

      const d = normDev(device);
      if (L.device && normDev(L.device) !== d) {
        return json(res, 200, { ok: false, reason: 'الكود مربوط بجهاز تاني' });
      }

      if (!L.device) {
        L.device = device;
        L.activatedAt = Date.now();
        await sbUpsertLicenses();
      }

      // Consume this device's trial.
      {
        const key = normDev(device);
        TRIALS[key] = { firstSeen: Date.now() - (TRIAL_HOURS + 1) * 3600000 };
        await sbUpsertTrials();
      }

      const iat = todayIdx();
      const exp = L.life ? 65535 : iat + (+L.days || 30);
      const onla = mintV3(device, L.pkg, iat, exp, L.f6 | 0, L.name || '', L.pkgName || '');

      return json(res, 200, {
        ok: true, onla, pkg: L.pkg, pkgName: L.pkgName,
        f6: L.f6 | 0, exp, life: !!L.life
      });
    }

    // Client revoke check
    if (u.pathname === '/check' && req.method === 'POST') {
      const { code, device } = await body(req);
      const L = DB[code];

      if (!L) return json(res, 200, { valid: false, reason: 'كود غير موجود' });
      if (L.revoked) return json(res, 200, { valid: false, revoked: true, reason: 'الترخيص ملغي' });
      if (L.device && device && normDev(L.device) !== normDev(device)) {
        return json(res, 200, { valid: false, reason: 'جهاز مختلف' });
      }
      return json(res, 200, { valid: true });
    }

    // Server-tracked trial
    if (u.pathname === '/trial' && req.method === 'POST') {
      const { device } = await body(req);
      if (!device) return json(res, 200, { ok: false, reason: 'no device' });

      const key = normDev(device);
      const now = Date.now();
      let t = TRIALS[key];

      if (!t) {
        t = { firstSeen: now };
        // Additive logging only: what the client itself sent. The license_trials_stamp
        // trigger fills ip/ua/referer from this server's own Supabase call (Node's "node"
        // user-agent and the Render egress IP), so those describe the server, not the user.
        // These keys keep the client's own view. Nothing here can affect the trial.
        try {
          const h = req.headers || {};
          const xf = String(h['x-forwarded-for'] || '').split(',')[0].trim();
          const cua = String(h['user-agent'] || '');
          const toolUa = /(^|[^a-z])(node|undici|curl|python|python-requests|wget|axios|okhttp|go-http-client|java|libwww)([^a-z]|$)/i.test(cua);
          t.client = {
            ip: xf || null,
            ua: cua ? cua.slice(0, 300) : null,
            origin: h.origin ? String(h.origin).slice(0, 200) : null,
            referer: h.referer ? String(h.referer).slice(0, 200) : null,
            lang: h['accept-language'] ? String(h['accept-language']).slice(0, 120) : null,
            accept: h.accept ? String(h.accept).slice(0, 200) : null,
            fetchSite: h['sec-fetch-site'] || null,
            fetchMode: h['sec-fetch-mode'] || null,
            fetchDest: h['sec-fetch-dest'] || null,
            browser: /Mozilla\/5\.0/.test(cua) && !toolUa,
            at: now
          };
        } catch (_) {}
        TRIALS[key] = t;
        await sbUpsertTrials();
      }

      const endMs = t.firstSeen + TRIAL_HOURS * 3600000;
      if (now > endMs) {
        return json(res, 200, { ok: false, expired: true, reason: 'انتهت الفترة التجريبية' });
      }

      const iat = todayIdx();
      const exp = Math.floor((endMs - LIC_DAY0) / DAYMS);
      const onla = mintV3(device, 9, iat, exp, ALLFEAT, '', 'تجربة');

      return json(res, 200, { ok: true, onla, exp, endMs });
    }

    // Admin API
    if (adminPath) {
      const ip = clientIp(req);
      if (tooManyFails(ip)) return json(res, 429, { err: 'too many attempts' });
      const who = await adminWho(req);
      if (!who) {
        noteFail(ip);
        return json(res, 401, { err: 'unauthorized' });
      }
      authFails.delete(ip);

      if (u.pathname === '/admin/packages') {
        return json(res, 200, { packages: PKG, feat: FEAT });
      }

      if (u.pathname === '/admin/create' && req.method === 'POST') {
        const b = await body(req);
        const base = PKG[b.package] || PKG.custom;
        const code = genTC();

        DB[code] = {
          name: b.name || 'عميل',
          package: b.package || 'custom',
          pkg: base.pkg,
          pkgName: b.pkgName || base.name,
          f6: (b.f6 != null ? +b.f6 : base.f6) | 0,
          days: +b.days || base.days,
          life: !!b.life,
          revoked: false,
          device: null,
          created: Date.now(),
          by: who,
          orderNo: b.orderNo || null
        };

        await sbUpsertLicenses();
        return json(res, 200, { ok: true, code });
      }

      if (u.pathname === '/admin/revoke' && req.method === 'POST') {
        const { code } = await body(req);
        if (DB[code]) {
          DB[code].revoked = true;
          await sbUpsertLicenses();
        }
        return json(res, 200, { ok: !!DB[code] });
      }

      if (u.pathname === '/admin/unrevoke' && req.method === 'POST') {
        const { code } = await body(req);
        if (DB[code]) {
          DB[code].revoked = false;
          await sbUpsertLicenses();
        }
        return json(res, 200, { ok: !!DB[code] });
      }

      if (u.pathname === '/admin/resetdevice' && req.method === 'POST') {
        const { code } = await body(req);
        if (DB[code]) {
          DB[code].device = null;
          DB[code].activatedAt = null;
          await sbUpsertLicenses();
        }
        return json(res, 200, { ok: !!DB[code] });
      }

      if (u.pathname === '/admin/delete' && req.method === 'POST') {
        const { code } = await body(req);
        const had = !!DB[code];
        delete DB[code];
        if (had) await sbDeleteLicense(code);
        return json(res, 200, { ok: had });
      }

      if (u.pathname === '/admin/trials') {
        return json(res, 200, {
          hours: TRIAL_HOURS,
          trials: Object.entries(TRIALS).map(([device, t]) => ({
            device,
            firstSeen: t.firstSeen,
            endMs: t.firstSeen + TRIAL_HOURS * 3600000
          }))
        });
      }

      if (u.pathname === '/admin/trialreset' && req.method === 'POST') {
        const { device } = await body(req);
        const k = normDev(device);
        const had = !!TRIALS[k];
        delete TRIALS[k];
        if (had) await sbDeleteTrial(k);
        return json(res, 200, { ok: had });
      }

      if (u.pathname === '/admin/list') {
        return json(res, 200, {
          licenses: Object.entries(DB).map(([code, L]) => ({
            code,
            name: L.name,
            package: L.package,
            pkgName: L.pkgName,
            f6: L.f6,
            days: L.days,
            life: !!L.life,
            revoked: !!L.revoked,
            device: L.device || null,
            created: L.created || null,
            by: L.by || null,
            orderNo: L.orderNo || null
          }))
        });
      }

      return json(res, 404, { err: 'not found' });
    }

    if (u.pathname === '/' || u.pathname === '/admin') {
      return page(res, 'admin.html');
    }

    return json(res, 404, { err: 'not found' });
  } catch (e) {
    console.error('request error:', e);
    if (!res.headersSent) {
      return json(res, 500, { err: 'server error', detail: e.message });
    }
    res.end();
  }
});

// Load all persistent data before accepting requests.
initStores()
  .then(() => {
    srv.listen(PORT, '0.0.0.0', () => {
      console.log(`TACTICORE license server on :${PORT}, Supabase storage connected`);
    });
  })
  .catch(e => {
    console.error('FATAL: could not initialize Supabase storage:', e);
    process.exit(1);
  });
