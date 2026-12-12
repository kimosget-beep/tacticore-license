#!/usr/bin/env node
// Publish a TACTICORE match report from the command line.
// Salma's route: no browser, no site deploy. Uploads the PDF to the private
// 'reports' bucket and adds the row the public page reads.
//
//   SUPABASE_URL=... SUPABASE_ANON_KEY=... REPORT_EMAIL=... REPORT_PASSWORD=... \
//     node scripts/publish-report.mjs report.json
//
// report.json:
//   {
//     "file": "/downloads/TACTICORE-Ahly-Mahalla.pdf",
//     "match_date": "2026-12-10",
//     "competition_ar": "الدوري المصري الممتاز", "competition_en": "Egyptian Premier League",
//     "home_ar": "الأهلي", "home_en": "Al Ahly",
//     "away_ar": "غزل المحلة", "away_en": "Ghazl El Mahalla",
//     "round_ar": "الجولة العاشرة", "round_en": "Round 10",
//     "venue_ar": "استاد غزل المحلة، المحلة الكبرى", "venue_en": "Ghazl El Mahalla Stadium, El Mahalla El Kubra",
//     "score_ar": "النتيجة 2 – 1 للأهلي", "score_en": "Result 2 – 1 to Al Ahly",
//     "pages": 19
//   }
//
// Flags: --dry-run (print what would happen), --unpublish <id>, --republish <id>

import fs from 'fs';
import path from 'path';

const args = process.argv.slice(2);
const dry = args.includes('--dry-run');
const unpublish = args.includes('--unpublish') ? args[args.indexOf('--unpublish') + 1] : null;
const republish = args.includes('--republish') ? args[args.indexOf('--republish') + 1] : null;
const manifestPath = args.find(a => !a.startsWith('--') && a !== unpublish && a !== republish);

const URL_BASE = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const ANON = process.env.SUPABASE_ANON_KEY || '';
const EMAIL = process.env.REPORT_EMAIL || '';
const PASS = process.env.REPORT_PASSWORD || '';

function die(msg) { console.error('✗ ' + msg); process.exit(1); }
const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const mb = b => b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' KB' : (b / 1048576).toFixed(1) + ' MB';

if (!URL_BASE || !ANON) die('SUPABASE_URL and SUPABASE_ANON_KEY must be set');
if (!EMAIL || !PASS) die('REPORT_EMAIL and REPORT_PASSWORD must be set (the publisher account)');

async function signIn() {
  const r = await fetch(URL_BASE + '/auth/v1/token?grant_type=password', {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASS })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) die('sign-in failed: ' + (j.error_description || j.msg || r.status));
  return j.access_token;
}

async function api(token, pathname, init = {}) {
  const r = await fetch(URL_BASE + pathname, {
    ...init,
    headers: { apikey: ANON, authorization: 'Bearer ' + token, ...(init.headers || {}) }
  });
  const text = await r.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { ok: r.ok, status: r.status, body };
}

const token = dry ? 'dry-run' : await signIn();

if (unpublish || republish) {
  const id = unpublish || republish;
  const published = !!republish;
  if (dry) { console.log(`would set published=${published} on ${id}`); process.exit(0); }
  const r = await api(token, '/rest/v1/reports?id=eq.' + encodeURIComponent(id), {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', prefer: 'return=minimal' },
    body: JSON.stringify({ published })
  });
  if (!r.ok) die('update failed: ' + r.status + ' ' + JSON.stringify(r.body));
  console.log((published ? '✓ published ' : '✓ unpublished ') + id);
  process.exit(0);
}

if (!manifestPath) die('usage: node scripts/publish-report.mjs report.json [--dry-run]');
const man = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const required = ['file', 'match_date', 'competition_ar', 'competition_en', 'home_ar', 'home_en', 'away_ar', 'away_en', 'score_ar', 'score_en', 'pages'];
const missing = required.filter(k => man[k] === undefined || man[k] === null || man[k] === '');
if (missing.length) die('manifest is missing: ' + missing.join(', '));
if (!fs.existsSync(man.file)) die('file not found: ' + man.file);

const bytes = fs.readFileSync(man.file);
if (bytes.length > 26214400) die('file is larger than 25 MB');
if (bytes.slice(0, 5).toString() !== '%PDF-') die('not a PDF: ' + man.file);

const objectPath = `${man.match_date}-${slug(man.competition_en)}-${slug(man.home_en)}-${slug(man.away_en)}.pdf`;
const downloadName = 'TACTICORE-' + [slug(man.home_en), slug(man.away_en)].filter(Boolean).join('-') + '-Report-' + man.match_date + '.pdf';

const row = {
  match_date: man.match_date,
  competition_ar: man.competition_ar, competition_en: man.competition_en,
  home_ar: man.home_ar, home_en: man.home_en,
  away_ar: man.away_ar, away_en: man.away_en,
  round_ar: man.round_ar || null, round_en: man.round_en || null,
  venue_ar: man.venue_ar || null, venue_en: man.venue_en || null,
  score_ar: man.score_ar || null, score_en: man.score_en || null,
  pages: Number(man.pages),
  size_bytes: bytes.length,
  file_path: objectPath,
  download_name: downloadName,
  published: true,
  created_by: EMAIL
};

console.log(`report : ${man.home_en} × ${man.away_en} · ${man.match_date} · ${row.pages} pages · ${mb(bytes.length)}`);
console.log(`object : reports/${objectPath}`);

if (dry) { console.log(JSON.stringify(row, null, 2)); console.log('dry run: nothing uploaded'); process.exit(0); }

const up = await fetch(`${URL_BASE}/storage/v1/object/reports/${encodeURIComponent(objectPath)}`, {
  method: 'POST',
  headers: {
    apikey: ANON, authorization: 'Bearer ' + token,
    'content-type': 'application/pdf', 'x-upsert': 'false'
  },
  body: bytes
});
if (!up.ok) die('upload failed: ' + up.status + ' ' + (await up.text()).slice(0, 300));

const ins = await api(token, '/rest/v1/reports', {
  method: 'POST',
  headers: { 'content-type': 'application/json', prefer: 'return=representation' },
  body: JSON.stringify(row)
});
if (!ins.ok) {
  await fetch(`${URL_BASE}/storage/v1/object/reports/${encodeURIComponent(objectPath)}`, {
    method: 'DELETE', headers: { apikey: ANON, authorization: 'Bearer ' + token }
  });
  die('row insert failed (file removed again): ' + ins.status + ' ' + JSON.stringify(ins.body).slice(0, 300));
}

const id = Array.isArray(ins.body) && ins.body[0] && ins.body[0].id;
console.log('✓ published' + (id ? ' (id ' + id + ')' : ''));
console.log('  https://tacticoreapp.com/reports/');
