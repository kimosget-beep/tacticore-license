// Order alert: emails the owner the moment a new order lands.
// Called by server.js route POST /order-alert (Supabase database webhook on public.orders INSERT).
const ALERT_TO = process.env.ORDER_ALERT_TO || 'tacticoreapp@gmail.com';
const ADMIN_URL = process.env.ADMIN_URL || 'https://tacticoreapp.com/admin';

const PM_AR = { instapay: 'InstaPay', vodafone: 'فودافون كاش', international: 'بطاقة / تحويل دولي' };

const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n, cur) => (cur === 'USD' ? '$' : '') + Number(n || 0).toLocaleString('en-US') + (cur === 'USD' ? '' : ' ' + (cur || 'EGP'));

function cairoTime(iso) {
  try {
    return new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch (e) { return String(iso || ''); }
}

function waLink(phone, msg) {
  let p = String(phone || '').replace(/[^\d]/g, '');
  if (p.startsWith('0')) p = '2' + p;
  return 'https://wa.me/' + p + (msg ? '?text=' + encodeURIComponent(msg) : '');
}

function buildOrderEmail(rec) {
  const plan = String(rec.plan || '').toUpperCase();
  const amount = money(rec.amount, rec.currency);
  const when = cairoTime(rec.created_at);
  const pay = PM_AR[rec.pay_method] || rec.pay_method || '—';
  const wa = waLink(rec.phone, 'أهلاً ' + (rec.name || '') + ' 👋 وصلنا طلبك ' + rec.order_no + '. هنبعتلك كود التفعيل على الواتساب بعد تأكيد الدفع.');

  const subject = 'طلب جديد ' + rec.order_no + ' — ' + plan + ' — ' + amount;
  const rows = [
    ['الباقة', plan],
    ['المدة', (rec.months || '') + ' شهر'],
    ['المبلغ', amount],
    ['طريقة الدفع', pay],
    ['الاسم', rec.name || '—'],
    ['واتساب', rec.phone || '—'],
    ['الإيميل', rec.email || '—'],
    ['البلد', rec.country === 'EG' ? 'مصر' : (rec.country ? 'خارج مصر' : '—')],
    ['الوقت', when]
  ];

  const text = ['طلب جديد على TACTICORE', '']
    .concat(rows.map(r => r[0] + ': ' + r[1]))
    .concat(['', 'راسل العميل: ' + wa, 'لوحة التحكم: ' + ADMIN_URL])
    .join('\n');

  const trs = rows.map(r => '<tr><td style="padding:9px 0;color:#8b98a4;font-size:14px;border-bottom:1px solid #1d262e;width:40%">' + esc(r[0]) + '</td><td style="padding:9px 0;color:#e8eef3;font-size:14px;border-bottom:1px solid #1d262e;direction:ltr;text-align:right">' + esc(r[1]) + '</td></tr>').join('');

  const html = '<!doctype html><html dir="rtl" lang="ar"><body style="margin:0;background:#0f1419;font-family:Segoe UI,Tahoma,Arial,sans-serif">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0f1419;padding:24px 12px"><tr><td align="center">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#151c23;border:1px solid #24303a;border-radius:14px;overflow:hidden">'
    + '<tr><td style="background:#c6f24e;padding:14px 22px"><table role="presentation" width="100%"><tr>'
    + '<td align="right" style="font-weight:800;letter-spacing:1px;color:#0f1419;font-size:15px">TACTICORE</td>'
    + '<td align="left" style="color:#0f1419;font-size:14px;font-weight:700">طلب جديد</td>'
    + '</tr></table></td></tr>'
    + '<tr><td style="padding:22px">'
    + '<div style="color:#8b98a4;font-size:13px;margin-bottom:6px">رقم الطلب</div>'
    + '<div style="color:#c6f24e;font-size:26px;font-weight:800;letter-spacing:.5px;direction:ltr;text-align:right">' + esc(rec.order_no) + '</div>'
    + '<div dir="ltr" style="color:#e8eef3;font-size:20px;font-weight:700;margin-top:10px;text-align:right">' + esc(plan) + ' — ' + esc(amount) + '</div>'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;border-top:1px solid #24303a">' + trs + '</table>'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:20px"><tr>'
    + '<td align="center" style="padding:0 4px"><a href="' + esc(wa) + '" style="display:block;background:#c6f24e;color:#0f1419;text-decoration:none;font-weight:800;padding:13px 10px;border-radius:10px;font-size:15px">راسل العميل على واتساب</a></td>'
    + '<td align="center" style="padding:0 4px"><a href="' + esc(ADMIN_URL) + '" style="display:block;background:#1d262e;color:#e8eef3;text-decoration:none;font-weight:700;padding:13px 10px;border-radius:10px;font-size:15px;border:1px solid #2c3a45">لوحة التحكم</a></td>'
    + '</tr></table></td></tr>'
    + '<tr><td style="padding:14px 22px;border-top:1px solid #24303a;color:#6f7c88;font-size:12px">رسالة تلقائية من موقع TACTICORE عند وصول طلب جديد.</td></tr>'
    + '</table></td></tr></table></body></html>';

  return { subject: subject, text: text, html: html };
}

async function sendMail(mail) {
  const from = process.env.GMAIL_USER || ALERT_TO;
  if (process.env.ORDER_ALERT_DRY === '1') return { dry: true, to: ALERT_TO, from: from, subject: mail.subject };
  const nodemailer = require('nodemailer');
  const t = nodemailer.createTransport({ service: 'gmail', auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASS } });
  const r = await t.sendMail({ from: '"TACTICORE" <' + from + '>', to: ALERT_TO, subject: mail.subject, text: mail.text, html: mail.html });
  return { id: r.messageId, to: ALERT_TO };
}

async function notifyOrder(rec) {
  const mail = buildOrderEmail(rec || {});
  const sent = await sendMail(mail);
  return Object.assign({ ok: true }, sent);
}

module.exports = { buildOrderEmail: buildOrderEmail, sendMail: sendMail, notifyOrder: notifyOrder, ALERT_TO: ALERT_TO };
