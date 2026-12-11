(() => {
  const C = window.TC, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
  const LIVE = !!(C.SUPABASE_URL && C.SUPABASE_ANON_KEY && window.supabase);
  const sb = LIVE ? window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY) : null;
  const fmt = n => Number(n).toLocaleString('en-US');

  // ---------- language ----------
  const q = new URLSearchParams(location.search).get('lang');
  const LANGS = ['ar', 'en', 'es', 'pt'];
  const N18 = window.TC18N;
  let lang = LANGS.includes(q) ? q : (LANGS.includes(store.get('tc_lang')) ? store.get('tc_lang') : 'ar');
  const setLang = l => { lang = l; document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr'; store.set('tc_lang', l);
    document.title = N18 ? N18.t(l === 'ar' ? 'TACTICORE — منصة تحليل كرة القدم' : 'TACTICORE — Football Analysis Platform') : (l === 'ar' ? 'TACTICORE — منصة تحليل كرة القدم' : 'TACTICORE — Football Analysis Platform'); renderPlans(); updateSum(); if (typeof renderTools === 'function') renderTools(); if (N18) N18.apply(); };
  const T = (ar, en, es, pt) => N18 ? N18.tt(ar, en, es, pt) : (lang === 'ar' ? ar : en);
  const B = (ar, en) => `<span class="ar">${ar}</span><span class="en">${N18 ? N18.t(en) : en}</span>`;

  // ---------- prices ----------
  // Every price is shown in BOTH currencies (EGP and USD). The buyer's choice of
  // "inside Egypt" / "outside Egypt" at checkout only switches the payment method
  // (InstaPay/Vodafone vs international), never the price. Language is text only.
  const usdOf = p => +((C.USD_PLANS || {})[p.id] || 0);
  const usdOldOf = p => +((C.USD_OLD || {})[p.id] || 0);
  const pctOf = (old, cur) => (old > cur ? Math.round((1 - cur / old) * 100) : 0);
  const priceOf = p => +p.price;
  const oldOf = p => +(p.old || 0);
  const EG = () => T(C.CURRENCY_AR, C.CURRENCY_EN), USDt = () => (C.CURRENCY_USD || 'USD');
  const isEG = () => { const r = document.querySelector('input[name="where"]:checked'); return !r || r.value === 'EG'; };

  // ---------- tools ----------
  const TOOLS = [
    ['الأسهم والخطوط', 'Arrows & lines', [['سهم التمريرة', 'Pass arrow'], ['مسار الجري', 'Run path'], ['خط الربط', 'Link line'], ['قياس المسافة', 'Distance'], ['خط التسلل', 'Offside line'], ['القلم الحر', 'Pen']]],
    ['تمييز اللاعبين', 'Player highlights', [['دائرة اللاعب', 'Player ring'], ['قاعدة اللاعب', 'Player base'], ['اسم اللاعب', 'Player tag'], ['الاسم على الأرض', 'Slanted name'], ['تتبّع اللاعب', 'Track'], ['الإضاءة', 'Light'], ['عمود الضوء', 'Overhead spot']]],
    ['المساحات والمناطق', 'Areas & zones', [['المساحة بين اللاعبين', 'Area between players'], ['المنطقة', 'Zone'], ['المنطقة المخططة', 'Hatched zone'], ['مساحة حرة', 'Free area'], ['مناطق الملعب', 'Pitch zones']]],
    ['التمرير والرؤية', 'Passing & vision', [['زاوية التمرير', 'Passing angle'], ['خيارات التمرير', 'Passing options'], ['التمرير إلى الزملاء', 'Team-mate passes'], ['مجال الرؤية', 'Vision']]],
    ['أدوات خاصة', 'Special tools', [['الركلة الحرة 9.15', 'Free kick 9.15'], ['سرعة التسديدة', 'Shot speed'], ['عدسة التكبير', 'Magnifier']]],
    ['أدوات أساسية', 'Basics', [['التحديد', 'Select'], ['النص', 'Text'], ['الترقيم', 'Number'], ['الممحاة', 'Eraser']]],
  ];
  const renderTools = () => { const g = $('#toolGrid'); if (!g) return; g.innerHTML = TOOLS.map(([ar, en, list]) => `<div class="card tl"><h3>${B(ar, en)}</h3>${list.map(([a, e]) => `<div><span>${B(a, e)}</span><span dir="ltr">${N18 ? N18.t(e) : e}</span></div>`).join('')}</div>`).join(''); };
  renderTools();

  // ---------- plans ----------
  const FEATS = [[0, 'الأدوات الـ 29 كاملة', 'All 29 tools'], [0, 'تحليل اللقطات', 'Clip analysis'], [0, 'اللوحة التكتيكية', 'Tactics board'], [1, 'مكتبة الملاعب', 'Stadium library'],
    [2, 'المنظر العلوي و 3D اللوحة', 'Top view & 3D board'], [4, 'رسومات المباراة', 'Match graphics'], [4, 'التحليل المباشر وشاشة OUTPUT', 'Live analysis & OUTPUT screen']];
  function renderPlans() {
    const cur = EG();
    $('#plans').innerHTML = C.PLANS.map(p => {
      const price = priceOf(p), old = oldOf(p);
      const disc = old > price, pct = disc ? Math.round((1 - price / old) * 100) : 0;
      return `<div class="card plan${p.best ? ' best' : ''}">${disc ? `<span class="ribbon">${T('خصم ' + pct + '%', pct + '% OFF', pct + '% DTO', pct + '% OFF')}</span>` : ''}
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px"><div><div class="sx nm" dir="ltr">${p.name}</div><div class="note">${T(p.ar, p.en)}</div></div>${p.best ? `<span class="badge">${T('الأشمل', 'Best value')}</span>` : ''}</div>
      <div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap">${disc ? `<s style="font-size:15px;color:#7f8a95;text-decoration-color:#ff5a5a">${fmt(old)}</s>` : ''}<span class="pr">${fmt(price)}</span> <span class="note">${cur}</span></div>
      ${disc ? `<div class="save">${T('وفّر ' + fmt(old - price) + ' ' + cur, 'Save ' + fmt(old - price) + ' ' + cur, 'Ahorra ' + fmt(old - price) + ' ' + cur, 'Economize ' + fmt(old - price) + ' ' + cur)}</div>` : ''}
      <div style="margin-top:8px;display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;direction:ltr">${usdOldOf(p) > usdOf(p) ? `<s style="color:#7f8a95;font-weight:400;text-decoration-color:#ff5a5a;font-size:15px">$${fmt(usdOldOf(p))}</s>` : ''}<b style="font-size:22px;color:var(--lime)">$${fmt(usdOf(p))}</b>${usdOldOf(p) > usdOf(p) ? `<span class="off">-${pctOf(usdOldOf(p), usdOf(p))}%</span>` : ''}<span class="who">${T('خارج مصر', 'Outside Egypt')}</span></div>
      <ul>${FEATS.map(([lv, a, e]) => `<li class="${p.feat >= lv ? '' : 'no'}">${p.feat >= lv ? '✓' : '✕'} ${T(a, e)}</li>`).join('')}</ul>
      <button class="btn ${p.best ? 'btn-l' : 'btn-o'}" type="button" data-buy="${p.id}">${T('اشترِ الآن', 'Buy now')}</button></div>`;
    }).join('');
    $('#planPick').innerHTML = C.PLANS.map(p => {
      const price = priceOf(p), old = oldOf(p);
      const eg = isEG(), u = usdOf(p), uOld = usdOldOf(p);
      const money = eg ? `${old > price ? `<s>${fmt(old)}</s> ` : ''}${fmt(price)} ${cur}`
        : `${uOld > u ? `<s>$${fmt(uOld)}</s> ` : ''}$${fmt(u)}`;
      return `<label><input type="radio" name="plan" value="${p.id}"${p.id === cur_plan_id() ? ' checked' : ''}><b class="sx" dir="ltr">${p.name}</b><span class="note">${T(p.ar, p.en)} · ${money}</span></label>`;
    }).join('');
  }

  // ---------- static bits ----------
  const wa = (txt) => `https://wa.me/${C.WHATSAPP}${txt ? '?text=' + encodeURIComponent(txt) : ''}`;
  $$('.waNum').forEach(e => e.textContent = C.WHATSAPP_DISPLAY);
  $('#ftWa').href = wa(); $('#ftMail').href = 'mailto:' + C.EMAIL; $('#ftMail').textContent = C.EMAIL;
  const dlHelp = $('#dlHelp'); if (dlHelp) dlHelp.href = wa(T('محتاج مساعدة في تشغيل النسخة التجريبية', 'I need help running the TACTICORE trial'));
  $('#yr').textContent = new Date().getFullYear();
  $('#winInfo').textContent = C.WINDOWS_INFO; $('#macInfo').textContent = C.MAC_INFO;
  for (const [id, url] of [['#dlWin', C.DOWNLOAD_WINDOWS], ['#dlMac', C.DOWNLOAD_MAC]]) {
    const a = $(id); if (url) a.href = url; else { a.href = wa('أريد تحميل النسخة التجريبية من TACTICORE'); a.target = '_blank'; a.rel = 'noopener'; }
  }
  if (C.YOUTUBE_ID) { $('#video').hidden = false; $('#videoBox').innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(C.YOUTUBE_ID)}" title="TACTICORE" allow="accelerometer; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>`; }
  $('#qrImg').src = C.INSTAPAY_QR; $('#ipHandle').textContent = C.INSTAPAY_HANDLE; $('#vfNum').textContent = C.VODAFONE_CASH;
  if (!LIVE) $('#demoNote').hidden = false;

  // ---------- checkout ----------
  const cur = { plan: 'master', no: '' };
  const plan = () => C.PLANS.find(p => p.id === cur.plan);
  const cur_plan_id = () => (typeof cur !== 'undefined' && cur ? cur.plan : 'master');
  function updateSum() {
    const p = plan(); if (!p) return;
    const price = priceOf(p), old = oldOf(p), u = usdOf(p);
    const uOld = usdOldOf(p);
    $('#sumPrice').innerHTML = isEG()
      ? `${old > price ? `<s style="font-size:.72em;opacity:.75">${fmt(old)}</s> ` : ''}${fmt(price)} ${EG()}`
      : `<span style="direction:ltr;display:inline-flex;gap:6px;align-items:baseline">${uOld > u ? `<s style="color:#7f8a95;font-size:.75em">$${fmt(uOld)}</s>` : ''}<b style="color:var(--lime)">$${fmt(u)}</b>${uOld > u ? `<span class="off">-${pctOf(uOld, u)}%</span>` : ''}</span>`;
    // InstaPay and Vodafone Cash are Egyptian pounds only.
    $$('.amt').forEach(e => e.textContent = `${fmt(p.price)} ${EG()}`);
    $$('.usdAmt').forEach(e => e.textContent = `${fmt(u || p.price)} ${USDt()}`);
    const hint = $('#payHint');
    if (hint) hint.textContent = isEG()
      ? T(`هتدفع ${fmt(p.price)} ${EG()} — InstaPay أو فودافون كاش`, `You pay ${fmt(p.price)} ${EG()} — InstaPay or Vodafone Cash`, `Vas a pagar ${fmt(p.price)} ${EG()} — InstaPay o Vodafone Cash`, `Você paga ${fmt(p.price)} ${EG()} — InstaPay ou Vodafone Cash`)
      : T(`هتدفع ${fmt(u)} ${USDt()} — بطاقة أو تحويل دولي`, `You pay ${fmt(u)} ${USDt()} — card or international transfer`, `Vas a pagar ${fmt(u)} ${USDt()} — tarjeta o transferencia internacional`, `Você paga ${fmt(u)} ${USDt()} — cartão ou transferência internacional`);
  }
  const showStep = n => { ['#s1', '#s2', '#s3'].forEach((s, i) => $(s).hidden = i !== n); $$('.steps i').forEach((e, i) => e.classList.toggle('on', i <= n)); $('.modal').scrollIntoView({ block: 'start' }); };
  let lastFocus = null;
  const open = id => { cur.plan = id;
    renderPlans(); updateSum(); showStep(0); $('#e1').textContent = ''; lastFocus = document.activeElement; $('#ov').classList.add('on'); document.body.style.overflow = 'hidden'; setTimeout(() => $('#fName').focus(), 50); };
  const close = () => { $('#ov').classList.remove('on'); document.body.style.overflow = ''; lastFocus && lastFocus.focus && lastFocus.focus(); };
  document.addEventListener('click', e => { const b = e.target.closest('[data-buy]'); if (b) open(b.dataset.buy); });
  $('#coClose').onclick = close; $('#ov').addEventListener('click', e => { if (e.target.id === 'ov') close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#ov').classList.contains('on')) close(); });
  $('#planPick').addEventListener('change', e => { if (e.target.name === 'plan') { cur.plan = e.target.value; updateSum(); } });
  $$('input[name="where"]').forEach(r => r.addEventListener('change', () => { renderPlans(); updateSum(); }));
  const langSel = $('#langSel');
  if (langSel) langSel.onchange = () => { if (N18) N18.go(langSel.value); else setLang(langSel.value); };
  const langBtn = $('#langBtn'); if (langBtn) langBtn.onclick = () => setLang(lang === 'ar' ? 'en' : 'ar');

  const newNo = () => { const d = new Date(); const p = n => String(n).padStart(2, '0'); return `TC-${String(d.getFullYear()).slice(2)}${p(d.getMonth() + 1)}${p(d.getDate())}-${Math.floor(1000 + Math.random() * 9000)}`; };
  const normPhone = s => s.replace(/[^\d+]/g, '');
  $('#s1').addEventListener('submit', e => {
    e.preventDefault(); const name = $('#fName').value.trim(), phone = normPhone($('#fPhone').value);
    if (name.length < 2) return $('#e1').textContent = T('اكتب اسمك', 'Please enter your name');
    if (phone.replace('+', '').length < 8) return $('#e1').textContent = T('اكتب رقم واتساب صحيح', 'Please enter a valid WhatsApp number');
    $('#e1').textContent = ''; if (!cur.no) cur.no = newNo(); $('#oid1').textContent = cur.no;
    const eg = isEG(); $('#egPay').hidden = !eg; $('#intlPay').hidden = eg;
    const p0 = plan(), due = eg ? `${fmt(p0.price)} ${EG()}` : `${fmt(usdOf(p0))} ${USDt()}`;
    $$('.waLink').forEach(a => a.href = wa(T(`طلب رقم ${cur.no} — باقة ${p0.name} — ${due}`, `Order ${cur.no} — ${p0.name} plan — ${due}`, `Pedido ${cur.no} — plan ${p0.name} — ${due}`, `Pedido ${cur.no} — plano ${p0.name} — ${due}`)));
    $$('.paidLink').forEach(a => a.href = wa(T(`تم التحويل — طلب رقم ${cur.no} — باقة ${p0.name} — المبلغ ${due}`, `Payment sent — order ${cur.no} — ${p0.name} plan — ${due}`, `Transferencia hecha — pedido ${cur.no} — plan ${p0.name} — importe ${due}`, `Transferência feita — pedido ${cur.no} — plano ${p0.name} — valor ${due}`)));
    showStep(1);
  });
  $('#back1').onclick = () => showStep(0);
  $$('input[name=pm]').forEach(r => r.addEventListener('change', () => { const v = $('input[name=pm]:checked').value; $('#boxInsta').hidden = v !== 'instapay'; $('#boxVf').hidden = v !== 'vodafone'; }));
  $$('[data-copy]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText($('#' + b.dataset.copy).textContent); b.textContent = '✓'; setTimeout(() => b.innerHTML = B('نسخ', 'Copy'), 1500); } catch (e) {} });

  $('#s2').addEventListener('submit', async e => {
    e.preventDefault(); const eg = isEG(); const f = $('#fReceipt').files[0];
    if (eg && !f) return $('#e2').textContent = T('ارفع صورة إيصال التحويل', 'Please upload the transfer receipt');
    if (f && f.size > 8 * 1024 * 1024) return $('#e2').textContent = T('الملف أكبر من 8 ميجا', 'File is larger than 8 MB');
    $('#e2').textContent = ''; const btn = $('#s2Btn'); btn.disabled = true;
    const p = plan();
    const amount = eg ? p.price : (usdOf(p) || p.price);
    const row = { order_no: cur.no, plan: p.id, months: p.months, amount, currency: eg ? 'EGP' : 'USD', name: $('#fName').value.trim(), phone: normPhone($('#fPhone').value),
      email: $('#fEmail').value.trim() || null, country: eg ? 'EG' : 'OTHER', request_code: null,
      pay_method: eg ? $('input[name=pm]:checked').value : 'international', pay_ref: $('#fRef').value.trim() || null, lang, receipt_path: null };
    try {
      if (LIVE) {
        if (f) { const ext = (f.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
          const path = `${cur.no}/${Date.now()}.${ext}`; const up = await sb.storage.from('receipts').upload(path, f, { contentType: f.type || 'image/jpeg' });
          if (up.error) throw up.error; row.receipt_path = path; }
        let r = await sb.from('orders').insert(row);
        if (r.error && /duplicate|unique/i.test(r.error.message)) { cur.no = newNo(); row.order_no = cur.no; r = await sb.from('orders').insert(row); }
        if (r.error) throw r.error;
      } else {
        if (f) row.receipt_path = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(f); });
        const all = JSON.parse(store.get('tc_orders') || '[]'); all.unshift({ ...row, id: cur.no, created_at: new Date().toISOString(), status: 'pending' });
        try { localStorage.setItem('tc_orders', JSON.stringify(all)); } catch (er) { row.receipt_path = null; all[0].receipt_path = null; store.set('tc_orders', JSON.stringify(all)); }
      }
      $('#oid2').textContent = cur.no; $$('.waLink').forEach(a => a.href = wa(T(`طلب رقم ${cur.no} — باقة ${p.name} — تم رفع الإيصال`, `Order ${cur.no} — ${p.name} — receipt uploaded`, `Pedido ${cur.no} — plan ${p.name} — comprobante enviado`, `Pedido ${cur.no} — plano ${p.name} — comprovante enviado`)));
      showStep(2); cur.no = ''; $('#s1').reset(); $('#s2').reset(); $('#boxInsta').hidden = false; $('#boxVf').hidden = true;
    } catch (er) { console.error(er); $('#e2').textContent = T('حصلت مشكلة في الإرسال. جرّب تاني أو تواصل معنا على واتساب.', 'Something went wrong. Please try again or contact us on WhatsApp.'); }
    btn.disabled = false;
  });

  // ---------- live prices (from admin panel) ----------
  // SoftwareApplication structured data, rebuilt from the prices the page shows
  function schema() {
    const prev = document.getElementById('tc-schema'); if (prev) prev.remove();
    const el = document.createElement('script'); el.type = 'application/ld+json'; el.id = 'tc-schema';
    el.textContent = JSON.stringify({
      '@context': 'https://schema.org', '@type': 'SoftwareApplication',
      name: 'TACTICORE', url: 'https://tacticoreapp.com/', image: 'https://tacticoreapp.com/assets/hero.jpg',
      applicationCategory: 'MultimediaApplication',
      operatingSystem: 'Windows 10, Windows 11, macOS 12+',
      description: 'Football match analysis software: draw on the footage, measure distances in metres, top view and 3D pitch, live on-air analysis.',
      inLanguage: ['ar', 'en'],
      publisher: { '@id': 'https://tacticoreapp.com/#org' },
      offers: C.PLANS.map(p => ({
        '@type': 'Offer', name: p.name + ' — ' + p.en, price: String(p.price), priceCurrency: 'EGP',
        url: 'https://tacticoreapp.com/#pricing', availability: 'https://schema.org/InStock',
        category: p.months + ' month' + (p.months > 1 ? 's' : '')
      }))
    });
    document.head.appendChild(el);
  }
  const applyPrices = rows => { (rows || []).forEach(r => { const p = C.PLANS.find(x => x.id === r.id); if (p && r.price > 0) { p.price = +r.price; p.old = +r.old_price || 0; } }); renderPlans(); updateSum(); schema(); };
  setLang(lang);
  if (LIVE) {
    sb.from('plan_prices').select('id,price,old_price').then(r => { if (!r.error) applyPrices(r.data); });
    // USD figures come from the same panel (table usd_prices); config.js is the fallback.
    sb.from('usd_prices').select('id,price,old_price').then(r => {
      if (r.error || !r.data) return;
      const m = { ...(C.USD_PLANS || {}) }, mo = { ...(C.USD_OLD || {}) };
      r.data.forEach(x => { if (+x.price > 0) { m[x.id] = +x.price; mo[x.id] = +x.old_price || 0; } });
      C.USD_PLANS = m; C.USD_OLD = mo; renderPlans(); updateSum();
    });
  }
  else { try { applyPrices(JSON.parse(store.get('tc_prices') || '[]')); } catch (e) {} }
})();
