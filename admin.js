(() => {
  const C = window.TC, $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const LIVE = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY && window.supabase);
  const sb = LIVE ? window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY) : null;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Number(n || 0).toLocaleString('en-US');
  const ST = { pending: 'جديد', paid: 'مدفوع', activated: 'متفعّل', rejected: 'مرفوض' };
  const PM = { instapay: 'InstaPay', vodafone: 'فودافون كاش', international: 'خارج مصر' };
  let orders = [], filter = 'pending', openId = null;

  // ---------- data layer ----------
  const demo = { all() { try { return JSON.parse(localStorage.getItem('tc_orders') || '[]'); } catch (e) { return []; } },
    save(a) { try { localStorage.setItem('tc_orders', JSON.stringify(a)); } catch (e) {} } };
  async function load() {
    if (!LIVE) { orders = demo.all(); return render(); }
    const r = await sb.from('orders').select('*').order('created_at', { ascending: false }).limit(1000);
    if (r.error) { $('#list').innerHTML = `<p class="err">${esc(r.error.message)}</p>`; return; }
    orders = r.data; render();
  }
  async function update(id, patch) {
    if (!LIVE) { const a = demo.all(); const o = a.find(x => x.id === id); Object.assign(o, patch); demo.save(a); return load(); }
    const r = await sb.from('orders').update(patch).eq('id', id); if (r.error) return alert(r.error.message); load();
  }
  async function receiptUrl(o) {
    if (!o.receipt_path) return null; if (!LIVE) return o.receipt_path;
    const r = await sb.storage.from('receipts').createSignedUrl(o.receipt_path, 3600); return r.data && r.data.signedUrl;
  }

  // ---------- UI ----------
  function render() {
    const by = s => orders.filter(o => o.status === s);
    $('#kNew').textContent = by('pending').length; $('#kPaid').textContent = by('paid').length; $('#kAct').textContent = by('activated').length;
    const paidOrders = orders.filter(o => o.status === 'paid' || o.status === 'activated');
    const egpRev = paidOrders.filter(o => (o.currency || 'EGP') !== 'USD').reduce((a, o) => a + (o.amount || 0), 0);
    const usdRev = paidOrders.filter(o => o.currency === 'USD').reduce((a, o) => a + (o.amount || 0), 0);
    $('#kRev').textContent = fmt(egpRev);
    const ku = $('#kRevUsd'); if (ku) ku.textContent = usdRev ? '+ ' + fmt(usdRev) + ' $' : '';
    const q = $('#search').value.trim().toLowerCase();
    const list = orders.filter(o => (filter === 'all' || o.status === filter) && (!q || [o.order_no, o.name, o.phone, o.email].some(v => String(v || '').toLowerCase().includes(q))));
    $('#list').innerHTML = list.length ? list.map(o => `
      <div class="card ord" data-id="${esc(o.id)}">
        <div><span class="oid" style="font-size:18px">${esc(o.order_no)}</span><div class="note">${new Date(o.created_at).toLocaleString('ar-EG')}</div></div>
        <div><b>${esc(o.name)}</b><div class="note" dir="ltr" style="text-align:right">${esc(o.phone)}</div></div>
        <div><b class="sx" dir="ltr">${esc((o.plan || '').toUpperCase())}</b> · ${fmt(o.amount)} ${o.currency === 'USD' ? 'USD' : 'جنيه'}<div class="note">${PM[o.pay_method] || esc(o.pay_method)}</div></div>
        <div style="display:flex;gap:8px;align-items:center"><span class="st ${esc(o.status)}">${ST[o.status] || esc(o.status)}</span><button class="btn btn-o" type="button" data-open style="padding:8px 14px;min-height:40px;font-size:14px">${openId === o.id ? 'إغلاق' : 'تفاصيل'}</button></div>
        ${openId === o.id ? `<div class="det"><div id="rc">${o.receipt_path ? '<p class="note">جاري تحميل الإيصال…</p>' : '<p class="note">مفيش إيصال مرفوع</p>'}</div>
          <div><div class="kv"><span>الإيميل</span><span dir="ltr">${esc(o.email || '—')}</span><span>الدولة</span><span>${esc(o.country)}</span>
          <span>كود الطلب</span><span dir="ltr" style="font-family:'JetBrains Mono',monospace">${esc(o.request_code || '— (اطلبه من العميل)')}</span>
          <span>رقم العملية</span><span dir="ltr">${esc(o.pay_ref || '—')}</span><span>المدة</span><span>${esc(o.months)} شهر</span></div>
          <div class="fld" style="margin-top:14px"><label for="lic">كود التفعيل</label><input id="lic" dir="ltr" value="${esc(o.license_code || '')}" placeholder="اعمل كود من السيرفر أو الصقه هنا"></div>
          <div class="fld"><label for="note">ملاحظة</label><input id="note" value="${esc(o.admin_note || '')}"></div>
          <div class="acts">
            <button class="btn btn-l" type="button" data-act="paid">✓ الدفع وصل</button>
            <button class="btn btn-o" type="button" data-makecode>⚙ اعمل كود وفعّل</button>
            <button class="btn btn-o" type="button" data-act="activated">حفظ الكود يدويًا وتفعيل</button>
            <a class="btn btn-o" target="_blank" rel="noopener" data-wa>إرسال الكود على واتساب</a>
            <button class="btn btn-o" type="button" data-act="rejected" style="color:#ff8a8a">رفض</button>
            <button class="btn btn-o" type="button" data-act="pending">رجّعه جديد</button>
          </div></div></div>` : ''}
      </div>`).join('') : '<p class="note" style="text-align:center;padding:40px">مفيش طلبات هنا</p>';
    if (openId) { const o = orders.find(x => x.id === openId); if (o) { waLink(o); receiptUrl(o).then(u => { const rc = $('#rc'); if (!rc || !u) return;
      rc.innerHTML = /\.pdf($|\?)/i.test(o.receipt_path) ? `<a class="btn btn-o" href="${esc(u)}" target="_blank" rel="noopener">فتح الإيصال (PDF)</a>` : `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="إيصال الدفع"></a>`; }); } }
  }
  function waLink(o) {
    const a = document.querySelector('[data-wa]'); if (!a) return; const set = () => {
      const code = $('#lic').value.trim(); const ar = (o.lang || 'ar') === 'ar';
      const msg = ar ? `أهلاً ${o.name} 👋\nتم تأكيد طلبك رقم ${o.order_no} (باقة ${String(o.plan).toUpperCase()}).\nكود التفعيل:\n${code}\nافتح TACTICORE ← شاشة التفعيل ← الصق الكود.\nشكرًا لاختيارك TACTICORE ⚽`
        : `Hi ${o.name} 👋\nYour order ${o.order_no} (${String(o.plan).toUpperCase()} plan) is confirmed.\nActivation code:\n${code}\nOpen TACTICORE → activation screen → paste the code.\nThanks for choosing TACTICORE ⚽`;
      let ph = String(o.phone || '').replace(/[^\d]/g, ''); if (ph.startsWith('0')) ph = '2' + ph;
      a.href = `https://wa.me/${ph}?text=${encodeURIComponent(msg)}`; };
    set(); $('#lic').addEventListener('input', set);
  }
  $('#list').addEventListener('click', e => {
    const card = e.target.closest('[data-id]'); if (!card) return; const id = card.dataset.id;
    if (e.target.closest('[data-open]')) { openId = openId === id ? null : id; return render(); }
    if (e.target.closest('[data-makecode]')) { return makeCode(orders.find(x => x.id === id), e.target.closest('[data-makecode]')); }
    const b = e.target.closest('[data-act]'); if (!b) return; const st = b.dataset.act;
    const patch = { status: st, admin_note: $('#note').value.trim() || null, license_code: $('#lic').value.trim() || null };
    if (st === 'activated' && !patch.license_code) return alert('اكتب كود التفعيل الأول');
    if (st === 'rejected' && !confirm('متأكد إنك عايز ترفض الطلب ده؟')) return;
    update(id, patch);
  });
  $('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; filter = b.dataset.f; $$('#tabs button').forEach(x => x.classList.toggle('on', x === b)); render(); });
  $('#search').addEventListener('input', render);

  // ---------- auth ----------
  async function start() {
    if (!LIVE) { $('#demoNote').hidden = false; $('#panel').hidden = false; return load(); }
    let data = { session: null };
    try { data = (await sb.auth.getSession()).data || data; } catch (e) { try { await sb.auth.signOut(); } catch (e2) {} }
    if (data.session) { $('#who').textContent = data.session.user.email; $('#logout').hidden = false; $('#panel').hidden = false; load();
      sb.channel('orders').on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, load).subscribe(); }
    else $('#login').hidden = false;
  }
  $('#login').addEventListener('submit', async e => { e.preventDefault(); $('#lErr').textContent = '';
    const r = await sb.auth.signInWithPassword({ email: $('#lEmail').value.trim(), password: $('#lPass').value });
    if (r.error) return $('#lErr').textContent = 'الإيميل أو كلمة المرور غلط'; location.reload(); });
  $('#logout').onclick = async () => { await sb.auth.signOut(); location.reload(); };
  // ---------- prices ----------
  const P = C.PLANS.map(p => ({ ...p }));
  const USD = { ...(C.USD_PLANS || {}) }, USDO = { ...(C.USD_OLD || {}) };
  async function loadPrices() {
    let rows = [], urows = [];
    if (LIVE) {
      const r = await sb.from('plan_prices').select('*'); if (!r.error) rows = r.data;
      const u = await sb.from('usd_prices').select('*'); if (!u.error && u.data) urows = u.data;
    }
    else { try { rows = JSON.parse(localStorage.getItem('tc_prices') || '[]'); } catch (e) {} try { urows = JSON.parse(localStorage.getItem('tc_usd') || '[]'); } catch (e) {} }
    rows.forEach(r => { const p = P.find(x => x.id === r.id); if (p) { p.price = r.price; p.old = r.old_price || 0; } });
    urows.forEach(r => { if (+r.price > 0) { USD[r.id] = +r.price; USDO[r.id] = +r.old_price || 0; } });
    $('#priceGrid').innerHTML = P.map(p => {
      const orig = p.old > p.price ? p.old : p.price, after = p.old > p.price ? p.price : '';
      return `<div class="card pc" data-p="${p.id}"><h3 class="sx" dir="ltr">${p.name}</h3><p class="note" style="margin:0 0 12px">${p.ar}</p>
        <div class="fld"><label for="o_${p.id}">السعر الأصلي (جنيه)</label><input id="o_${p.id}" type="number" min="1" inputmode="numeric" dir="ltr" value="${orig}"></div>
        <div class="fld"><label for="a_${p.id}">السعر بعد الخصم (اختياري)</label><input id="a_${p.id}" type="number" min="1" inputmode="numeric" dir="ltr" value="${after}" placeholder="مفيش خصم"></div>
        <div class="fld" style="margin-top:12px;border-top:1px solid var(--line);padding-top:12px"><label for="uo_${p.id}">السعر الأصلي (دولار)</label><input id="uo_${p.id}" type="number" min="1" inputmode="numeric" dir="ltr" value="${USDO[p.id] > USD[p.id] ? USDO[p.id] : ''}" placeholder="مفيش خصم"></div>
        <div class="fld"><label for="ua_${p.id}">السعر الحالي (دولار)</label><input id="ua_${p.id}" type="number" min="1" inputmode="numeric" dir="ltr" value="${USD[p.id] || ''}"></div>
        <div class="prev" id="pv_${p.id}"></div></div>`; }).join('');
    P.forEach(p => preview(p.id));
  }
  function readP(id) { const o = parseInt($('#o_' + id).value, 10) || 0, a = parseInt($('#a_' + id).value, 10) || 0; return { o, a, ok: o > 0 && (!a || a < o) }; }
  function readU(id) { const o = parseInt($('#uo_' + id).value, 10) || 0, a = parseInt($('#ua_' + id).value, 10) || 0; return { o, a, ok: a > 0 && (!o || o > a) }; }
  function preview(id) {
    const { o, a, ok } = readP(id), el = $('#pv_' + id);
    if (!o) return el.innerHTML = '<span class="err">اكتب السعر الأصلي</span>';
    if (a && a >= o) return el.innerHTML = '<span class="err">السعر بعد الخصم لازم يكون أقل من الأصلي</span>';
    const pct = a ? Math.round((1 - a / o) * 100) : 0;
    const U = readU(id), upct = U.o > U.a ? Math.round((1 - U.a / U.o) * 100) : 0;
    const egp = a ? `<div style="display:flex;gap:10px;align-items:center"><span style="font-size:18px;color:#7f8a95;text-decoration:line-through;text-decoration-color:#ff5a5a;text-decoration-thickness:2px">${fmt(o)}</span><span class="off" dir="ltr">-${pct}%</span></div><div><span class="pr">${fmt(a)}</span> <span class="note">جنيه</span></div><div class="save">وفّر ${fmt(o - a)} جنيه</div>`
      : `<div><span class="pr">${fmt(o)}</span> <span class="note">جنيه</span></div><div class="note">بدون خصم</div>`;
    const usd = !U.a ? '<div class="err">اكتب السعر بالدولار</div>' : (U.o && U.o <= U.a ? '<div class="err">سعر الدولار القديم لازم يكون أكبر من الحالي</div>'
      : `<div style="margin-top:8px;padding-top:8px;border-top:1px dashed var(--line)" dir="ltr">${U.o > U.a ? `<s style="color:#7f8a95;text-decoration-color:#ff5a5a">$${fmt(U.o)}</s> ` : ''}<b style="font-size:17px;color:var(--lime)">$${fmt(U.a)}</b>${U.o > U.a ? ` <span class="off">-${upct}%</span>` : ''}</div>`);
    el.innerHTML = egp + usd;
  }
  $('#priceGrid').addEventListener('input', e => { const c = e.target.closest('[data-p]'); if (c) preview(c.dataset.p); });
  $('#savePrices').onclick = async () => {
    const rows = [], urows = [];
    for (const p of P) { const { o, a, ok } = readP(p.id); if (!ok) return $('#priceMsg').textContent = 'راجع أسعار ' + p.name;
      const U = readU(p.id); if (!U.ok) return $('#priceMsg').textContent = 'راجع سعر الدولار لباقة ' + p.name;
      const u = U.a;
      rows.push({ id: p.id, price: a || o, old_price: a ? o : 0, updated_at: new Date().toISOString() });
      urows.push({ id: p.id, price: u, old_price: U.o > u ? U.o : 0, updated_at: new Date().toISOString() }); }
    $('#priceMsg').textContent = 'جاري الحفظ…';
    if (LIVE) {
      const r = await sb.from('plan_prices').upsert(rows); if (r.error) return $('#priceMsg').textContent = 'حصلت مشكلة: ' + r.error.message;
      const u = await sb.from('usd_prices').upsert(urows);
      if (u.error) return $('#priceMsg').textContent = '✓ اتحفظت أسعار الجنيه. أسعار الدولار ما اتحفظتش — شغّل ملف supabase.sql في Supabase الأول.';
    }
    else { try { localStorage.setItem('tc_prices', JSON.stringify(rows)); localStorage.setItem('tc_usd', JSON.stringify(urows)); } catch (e) {} }
    urows.forEach(x => { USD[x.id] = x.price; USDO[x.id] = x.old_price; });
    $('#priceMsg').textContent = '✓ اتحفظت. الأسعار الجديدة ظاهرة في الموقع دلوقتي.';
  };
  $('#sect').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $$('#sect button').forEach(x => x.classList.toggle('on', x === b));
    $('#ordersView').hidden = b.dataset.s !== 'orders'; $('#pricesView').hidden = b.dataset.s !== 'prices'; $('#licView').hidden = b.dataset.s !== 'licenses';
    $('#reportsView').hidden = b.dataset.s !== 'reports'; if (b.dataset.s === 'reports') rpLoad();
    if (b.dataset.s === 'prices') loadPrices(); if (b.dataset.s === 'licenses') licOpen(); });

  // ---------- licenses (talks to the license server) ----------
  const LS = (C.LICENSE_SERVER || '').replace(/\/$/, '');
  const PKG_AR = { starter: 'Starter', pro: 'Pro', advanced: 'Advanced', master: 'Master', custom: 'مخصص' };
  const FNAMES = { lib: 'المكتبة', top: 'المنظر العلوي', b3d: '3D', data: 'الداتا', live: 'مباشر', output: 'بث' };
  const FALLBACK_FEAT = { lib: 1, top: 2, b3d: 4, data: 8, live: 16, output: 32 };
  const FALLBACK_PKG = {
    starter: { pkg: 1, name: 'Starter', days: 30, f6: 0 },
    pro: { pkg: 2, name: 'Pro', days: 90, f6: 1 },
    advanced: { pkg: 3, name: 'Advanced', days: 180, f6: 7 },
    master: { pkg: 4, name: 'Master', days: 365, f6: 63 },
    custom: { pkg: 9, name: 'مخصص', days: 30, f6: 63 }
  };
  let LIC_PKG = null, LIC_FEAT = FALLBACK_FEAT, ncPkg = 'advanced', licRows = [], made = null;

  const licPass = () => { try { return sessionStorage.getItem('tc_licpass') || ''; } catch (e) { return ''; } };
  const setLicPass = p => { try { p ? sessionStorage.setItem('tc_licpass', p) : sessionStorage.removeItem('tc_licpass'); } catch (e) {} };
  const licFeats = f6 => Object.keys(LIC_FEAT).filter(k => f6 & LIC_FEAT[k]).map(k => FNAMES[k] || k).join('، ') || '—';

  async function accessToken() {
    try { const r = await sb.auth.getSession(); return (r && r.data && r.data.session && r.data.session.access_token) || ''; } catch (e) { return ''; }
  }
  // Signs with the admin's own Supabase session (new license server), and falls
  // back to the panel password if one is stored (old server). No secret lives in
  // this file: the session token belongs to whoever is signed in.
  async function licCall(path, body, forcePass) {
    const tok = forcePass ? '' : await accessToken();
    const pass = licPass();
    const auths = [];
    if (tok) auths.push({ Authorization: 'Bearer ' + tok });
    if (pass) auths.push({ 'x-admin-pass': pass });
    if (!auths.length) auths.push({});
    let last = { status: 0, data: null };
    for (const extra of auths) {
      const opt = { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...extra } };
      if (body) opt.body = JSON.stringify(body);
      try {
        const r = await fetch(LS + path, opt);
        last = { status: r.status, data: r.ok ? await r.json().catch(() => null) : null };
        if (r.status !== 401) return last;
      } catch (e) { last = { status: 0, data: null }; }
    }
    return last;
  }

  function licGate(msg) {
    $('#licPanel').hidden = true; $('#licGate').hidden = false;
    $('#licErr').textContent = msg || '';
  }

  async function licOpen() {
    if (!LS) return licGate('مفيش لينك لسيرفر التراخيص في config.js');
    const r = await licCall('/admin/list');
    if (r.status === 200) {
      $('#licGate').hidden = true; $('#licPanel').hidden = false;
      await licPackages();
      return licRender(r.data);
    }
    // 401 = not signed in as an admin on the license server yet; 0 = the old
    // server refused the request (no CORS for the auth header) or it is down.
    // Both fall back to the panel password box.
    if (r.status === 401 || r.status === 0) { setLicPass(''); return licGate(''); }
    return licGate('خطأ من السيرفر (' + r.status + ')');
  }

  // ---- packages + features: same list and defaults as the old panel ----
  async function licPackages() {
    if (LIC_PKG) return;
    const r = await licCall('/admin/packages');
    if (r.status === 200 && r.data && r.data.packages) { LIC_PKG = r.data.packages; LIC_FEAT = r.data.feat || FALLBACK_FEAT; }
    else { LIC_PKG = FALLBACK_PKG; LIC_FEAT = FALLBACK_FEAT; }
    $('#ncPkgs').innerHTML = Object.entries(LIC_PKG).map(([k, v]) =>
      `<div class="pkg" data-pk="${esc(k)}">${esc(v.name)}<small>${v.pkg === 9 ? 'تحددها' : esc(v.days) + ' يوم'}</small></div>`).join('');
    $('#ncFeats').innerHTML = Object.keys(LIC_FEAT).map(k =>
      `<label><input type="checkbox" data-f="${esc(k)}"> ${esc(FNAMES[k] || k)}</label>`).join('');
    selectPkg(ncPkg);
  }
  function selectPkg(k) {
    ncPkg = k; const v = LIC_PKG && LIC_PKG[k]; if (!v) return;
    $$('#ncPkgs .pkg').forEach(e => e.classList.toggle('on', e.dataset.pk === k));
    if (k !== 'custom') { $('#ncDays').value = v.days; $('#ncLife').checked = false; }
    $('#ncPkgName').value = v.name;
    const f = v.f6 | 0;
    $$('#ncFeats [data-f]').forEach(cb => cb.checked = !!(f & LIC_FEAT[cb.dataset.f]));
  }
  const curF6 = () => { let f = 0; $$('#ncFeats [data-f]').forEach(cb => { if (cb.checked) f |= LIC_FEAT[cb.dataset.f]; }); return f; };

  // ---- the code that was just made, with the message to send ----
  const waNum = p => { let ph = String(p || '').replace(/[^\d]/g, ''); if (ph.startsWith('0')) ph = '2' + ph; return ph; };
  function msgText(code, info) {
    const dur = info.life ? 'مدى الحياة' : (info.days ? info.days + ' يوم' : '');
    return 'كود تفعيل TACTICORE\nالباقة: ' + (info.pkgName || '') + (dur ? ' — ' + dur : '') +
      '\nافتح البرنامج ودوس «تفعيل» والصق الكود:\n\n' + code;
  }
  function showMade(code, info) {
    made = { code, info };
    $('#ncMade').hidden = false;
    $('#ncMadeCode').textContent = code;
    $('#ncMsgPreview').textContent = msgText(code, info);
    const w = $('#ncWa');
    if (info.phone) { w.hidden = false; w.href = 'https://wa.me/' + waNum(info.phone) + '?text=' + encodeURIComponent(msgText(code, info)); }
    else { w.hidden = true; w.removeAttribute('href'); }
    try { $('#ncMade').scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
  }

  // ---- list ----
  function licRender(d) {
    licRows = (d && d.licenses) || [];
    const q = ($('#licSearch') ? $('#licSearch').value : '').trim().toLowerCase();
    const rows = q ? licRows.filter(l => [l.code, l.name, l.pkgName, l.orderNo].some(v => String(v || '').toLowerCase().includes(q))) : licRows;
    $('#licCount').textContent = licRows.length + ' كود' + (q ? ' · ظاهر ' + rows.length : '');
    $('#licList').innerHTML = rows.length ? rows.map(l => `
      <div class="card lic" data-code="${esc(l.code)}">
        <div><b dir="ltr" style="font-family:'JetBrains Mono',monospace">${esc(l.code)}</b><div class="note">${esc(l.name || '')}${l.orderNo ? ' · ' + esc(l.orderNo) : ''}</div></div>
        <div><b class="sx" dir="ltr">${esc(l.pkgName || PKG_AR[l.package] || l.package)}</b> · ${l.life ? 'مدى الحياة' : esc(l.days) + ' يوم'}<div class="note">${esc(licFeats(l.f6))}</div></div>
        <div>${l.device ? `<span class="st activated" dir="ltr" style="font-family:'JetBrains Mono',monospace">${esc(l.device)}</span>` : '<span class="note">لسه متفعّلش</span>'}</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end">
          <button class="btn btn-o" type="button" data-lcopy style="padding:6px 12px;min-height:38px">نسخ</button>
          ${l.revoked ? '<span class="st rejected">ملغي</span><button class="btn btn-o" type="button" data-lx="unrevoke" style="padding:6px 12px;min-height:38px">تفعيل</button>'
            : '<span class="st paid">فعّال</span><button class="btn btn-o" type="button" data-lx="revoke" style="padding:6px 12px;min-height:38px;color:#ff8a8a">إلغاء</button>'}
          ${l.device ? '<button class="btn btn-o" type="button" data-lx="resetdevice" style="padding:6px 12px;min-height:38px">فكّ الجهاز</button>' : ''}
          <button class="btn btn-o" type="button" data-lx="delete" style="padding:6px 12px;min-height:38px">مسح</button>
        </div>
      </div>`).join('') : '<p class="note" style="text-align:center;padding:30px">' + (q ? 'مفيش نتائج للبحث' : 'مفيش أكواد لسه') + '</p>';
  }

  $('#licList').addEventListener('click', async e => {
    const card = e.target.closest('[data-code]'); if (!card) return;
    const code = card.dataset.code;
    const cp = e.target.closest('[data-lcopy]');
    if (cp) {
      const row = licRows.find(l => l.code === code) || { code };
      try { await navigator.clipboard.writeText(msgText(code, { pkgName: row.pkgName || row.package, days: row.days, life: row.life })); } catch (x) {}
      cp.textContent = 'اتنسخ ✓'; setTimeout(() => cp.textContent = 'نسخ', 1000); return;
    }
    const b = e.target.closest('[data-lx]'); if (!b) return;
    const op = b.dataset.lx;
    if (op === 'delete' && !confirm('تمسح الكود ده نهائياً؟')) return;
    if (op === 'revoke' && !confirm('تلغي الكود ده؟ البرنامج عند العميل هيتقفل.')) return;
    b.disabled = true;
    const r = await licCall('/admin/' + op, { code });
    b.disabled = false;
    if (r.status !== 200) return alert('تعذّر تنفيذ الطلب (' + (r.status || 'اتصال') + ')');
    licOpen();
  });

  $('#licRefresh').onclick = async () => { $('#licRefresh').textContent = '…'; await licOpen(); $('#licRefresh').textContent = 'تحديث'; };
  $('#licSearch').addEventListener('input', () => licRender({ licenses: licRows }));

  $('#ncPkgs').addEventListener('click', e => { const t = e.target.closest('[data-pk]'); if (t) selectPkg(t.dataset.pk); });

  $('#ncCreate').onclick = async () => {
    const name = $('#ncName').value.trim() || 'عميل';
    const base = (LIC_PKG && LIC_PKG[ncPkg]) || FALLBACK_PKG[ncPkg] || {};
    const pkgName = $('#ncPkgName').value.trim() || base.name || '';
    const days = parseInt($('#ncDays').value, 10) || 0;
    const life = $('#ncLife').checked;
    const f6 = curF6();
    const btn = $('#ncCreate'); btn.disabled = true; $('#ncMsg').textContent = 'جاري الإنشاء…';
    const r = await licCall('/admin/create', { name, package: ncPkg, pkgName, life, f6, days: days || undefined });
    btn.disabled = false;
    if (r.status !== 200 || !r.data || !r.data.code) {
      $('#ncMsg').textContent = r.status === 401 ? 'مش مسموح — سجّل دخول الأدمن تاني' : 'تعذّر إنشاء الكود';
      return;
    }
    $('#ncMsg').textContent = '';
    showMade(r.data.code, { name, pkgName, life, days });
    $('#ncName').value = '';
    licOpen();
  };

  $('#ncCopyCode').onclick = async () => {
    if (!made) return; const b = $('#ncCopyCode');
    try { await navigator.clipboard.writeText(made.code); } catch (x) {}
    b.textContent = 'اتنسخ ✓'; setTimeout(() => b.textContent = 'نسخ الكود', 1200);
  };
  $('#ncCopyMsg').onclick = async () => {
    if (!made) return; const b = $('#ncCopyMsg');
    try { await navigator.clipboard.writeText(msgText(made.code, made.info)); } catch (x) {}
    b.textContent = 'اتنسخت ✓'; setTimeout(() => b.textContent = 'نسخ رسالة واتساب', 1200);
  };

  $('#licConnBtn').onclick = async () => {
    const p = $('#licPass').value.trim(); $('#licErr').textContent = '';
    if (!p) return $('#licErr').textContent = 'اكتب الباسورد';
    setLicPass(p);
    const r = await licCall('/admin/list', null, true);
    if (r.status !== 200) { setLicPass(''); return $('#licErr').textContent = r.status === 401 ? 'الباسورد غلط' : 'تعذّر الاتصال بالسيرفر'; }
    $('#licPass').value = ''; licOpen();
  };

  async function makeCode(o, btn) {
    if (!o) return;
    const old = btn ? btn.textContent : ''; if (btn) { btn.disabled = true; btn.textContent = 'جاري الإنشاء…'; }
    const r = await licCall('/admin/create', { name: o.name || 'عميل', package: o.plan, pkgName: PKG_AR[o.plan] || o.plan, orderNo: o.order_no });
    if (btn) { btn.disabled = false; btn.textContent = old; }
    if (r.status !== 200 || !r.data || !r.data.code) {
      alert(r.status === 401 ? 'مش مسموح — افتح تاب «التراخيص» واتأكد من الاتصال بالسيرفر الأول.' : 'تعذّر إنشاء الكود — جرّب تاني.');
      return;
    }
    const code = r.data.code;
    const lic = $('#lic'); if (lic) { lic.value = code; lic.dispatchEvent(new Event('input')); }
    const noteEl = $('#note');
    await update(o.id, { status: 'activated', license_code: code, admin_note: (noteEl ? noteEl.value.trim() : '') || null });
    showMade(code, { name: o.name, pkgName: PKG_AR[o.plan] || o.plan, days: o.months ? o.months * 30 : '', phone: o.phone });
  }


  // ---------- reports archive ----------
  // Publishing a report = upload the PDF to the private 'reports' bucket and add a
  // row. The public page reads the rows and asks for a short-lived signed link on
  // click, so unpublishing closes the file and not just the row.
  const rpEl = id => document.getElementById(id);
  const rpVal = id => (rpEl(id) ? rpEl(id).value.trim() : '');
  const rpSlug = t => String(t || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

  async function rpPages(file) {
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      let txt = '';
      for (let i = 0; i < buf.length; i += 8192) txt += String.fromCharCode.apply(null, buf.subarray(i, i + 8192));
      const m = txt.match(/\/Type\s*\/Page[^s]/g);
      return m ? m.length : 0;
    } catch (e) { return 0; }
  }

  async function rpMe() {
    try { const r = await sb.auth.getSession(); return (r && r.data && r.data.session && r.data.session.user && r.data.session.user.email) || ''; } catch (e) { return ''; }
  }

  async function rpLoad() {
    if (!LIVE) return;
    const box = rpEl('rpAdminList'); if (!box) return;
    const r = await sb.from('reports').select('*').order('match_date', { ascending: false }).limit(500);
    if (r.error) { box.innerHTML = `<p class="err">${esc(r.error.message)}</p>`; return; }
    const rows = r.data || [];
    rpEl('rpCount').textContent = rows.length + ' تقرير';
    box.innerHTML = rows.length ? rows.map(x => `
      <div class="card lic">
        <div class="st ${x.permanent ? 'activated' : x.published ? 'paid' : 'pending'}">${x.permanent ? 'دائم' : x.published ? 'منشور' : 'مسودة'}${x.is_test ? ' · تجريبي' : ''}</div>
        <div><b>${esc(x.home_ar)} × ${esc(x.away_ar)}</b>
          <span class="note" style="display:block">${esc(x.match_date)} · ${esc(x.competition_ar)} · ${esc(String(x.pages))} صفحة · ${Number(x.size_bytes) < 1048576 ? Math.max(1, Math.round(Number(x.size_bytes) / 1024)) + ' كيلوبايت' : (Number(x.size_bytes) / 1048576).toFixed(1) + ' ميجا'} · ${esc(x.created_by || '')}</span></div>
        <div class="note">${x.permanent ? 'ملف ثابت على الموقع — مبيتخبّاش' : 'ملف في التخزين الخاص'}</div>
        <div class="acts">
          ${x.permanent
            ? '<span class="note">مينفعش يتخبّى أو يتمسح</span>'
            : `<button class="btn btn-o" type="button" data-rp-toggle="${esc(x.id)}" data-pub="${x.published}">${x.published ? 'إلغاء النشر' : 'نشر'}</button>`}
          ${x.is_test && !x.permanent ? `<button class="btn btn-o" type="button" data-rp-del="${esc(x.id)}">حذف التجريبي</button>` : ''}
        </div>
      </div>`).join('') : '<p class="note">مفيش تقارير لسه.</p>';
  }

  const rpFileEl = rpEl('rpFile');
  if (rpFileEl) rpFileEl.addEventListener('change', async () => {
    const f = rpFileEl.files && rpFileEl.files[0]; if (!f) return;
    const n = await rpPages(f);
    if (n) rpEl('rpPages').value = n;
    rpEl('rpMsg').textContent = `${f.name} · ${f.size < 1048576 ? Math.max(1, Math.round(f.size / 1024)) + ' كيلوبايت' : (f.size / 1048576).toFixed(1) + ' ميجا'}`;
  });

  const rpBtn = rpEl('rpPublish');
  if (rpBtn) rpBtn.onclick = async () => {
    const msg = rpEl('rpMsg');
    if (!LIVE) return (msg.textContent = 'مش متصل بـ Supabase');
    const f = rpFileEl.files && rpFileEl.files[0];
    const need = ['rpDate', 'rpCompAr', 'rpCompEn', 'rpHoAr', 'rpHoEn', 'rpAwAr', 'rpAwEn', 'rpScAr', 'rpScEn'];
    const missing = need.filter(id => !rpVal(id));
    if (missing.length) return (msg.textContent = 'ناقص: ' + missing.map(id => (document.querySelector(`label[for="${id}"]`) || {}).textContent || id).join('، '));
    if (!f) return (msg.textContent = 'اختار ملف الـ PDF');
    if (f.type && f.type !== 'application/pdf') return (msg.textContent = 'الملف لازم يكون PDF');
    if (f.size > 26214400) return (msg.textContent = 'الملف أكبر من ٢٥ ميجا');

    const path = `${rpVal('rpDate')}-${rpSlug(rpVal('rpCompEn'))}-${rpSlug(rpVal('rpHoEn'))}-${rpSlug(rpVal('rpAwEn'))}.pdf`;
    rpBtn.disabled = true; msg.textContent = 'جاري الرفع…';
    const up = await sb.storage.from('reports').upload(path, f, { contentType: 'application/pdf', upsert: false });
    if (up.error) { rpBtn.disabled = false; return (msg.textContent = 'الرفع فشل: ' + up.error.message); }

    const row = {
      match_date: rpVal('rpDate'),
      competition_ar: rpVal('rpCompAr'), competition_en: rpVal('rpCompEn'),
      home_ar: rpVal('rpHoAr'), home_en: rpVal('rpHoEn'),
      away_ar: rpVal('rpAwAr'), away_en: rpVal('rpAwEn'),
      round_ar: rpVal('rpRdAr') || null, round_en: rpVal('rpRdEn') || null,
      venue_ar: rpVal('rpVeAr') || null, venue_en: rpVal('rpVeEn') || null,
      score_ar: rpVal('rpScAr') || null, score_en: rpVal('rpScEn') || null,
      pages: parseInt(rpEl('rpPages').value, 10) || 1,
      size_bytes: f.size,
      file_path: path,
      download_name: 'TACTICORE-' + [rpSlug(rpVal('rpHoEn')), rpSlug(rpVal('rpAwEn'))].filter(Boolean).join('-') + '-Report-' + rpVal('rpDate') + '.pdf',
      published: true,
      created_by: await rpMe() || 'panel'
    };
    const ins = await sb.from('reports').insert(row);
    rpBtn.disabled = false;
    if (ins.error) {
      await sb.storage.from('reports').remove([path]);
      return (msg.textContent = 'الحفظ فشل: ' + ins.error.message);
    }
    msg.textContent = '✓ اتنشر — هيظهر في صفحة التقارير على طول';
    rpFileEl.value = '';
    rpLoad();
  };

  document.addEventListener('click', async e => {
    const t = e.target.closest && e.target.closest('[data-rp-toggle],[data-rp-del]');
    if (!t) return;
    if (t.dataset.rpToggle) {
      const pub = t.dataset.pub !== 'true';
      if (!pub && !confirm('إلغاء نشر التقرير؟ هيختفي من صفحة التقارير والملف هيبقى مش متاح.')) return;
      const r = await sb.from('reports').update({ published: pub }).eq('id', t.dataset.rpToggle);
      if (r.error) alert(r.error.message);
      rpLoad();
    } else if (t.dataset.rpDel) {
      if (!confirm('حذف التقرير التجريبي؟')) return;
      const r = await sb.from('reports').select('file_path').eq('id', t.dataset.rpDel).single();
      const p = r.data && r.data.file_path;
      const d = await sb.from('reports').delete().eq('id', t.dataset.rpDel);
      if (d.error) alert(d.error.message);
      else if (p) await sb.storage.from('reports').remove([p]);
      rpLoad();
    }
  });

  start().catch(() => { $('#login').hidden = false; });
})();
