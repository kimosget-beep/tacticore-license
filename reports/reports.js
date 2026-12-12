/* TACTICORE — reports archive, rendered from Supabase.
   Rows come from public.reports (published only). Files live in a private bucket,
   so a download asks Supabase for a 60-second signed link instead of exposing a
   permanent URL: unpublishing a report closes the file, not just the row.
   The rows written in reports/index.html stay as a fallback if the fetch fails. */
(function () {
  var C = window.TC || {};
  var list = document.getElementById('rpList');
  if (!list || !window.supabase || !C.SUPABASE_URL || !C.SUPABASE_ANON_KEY) return;

  var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY);
  var MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 21h16"/></svg>';

  // only a site-relative path or an http(s) URL is turned into a link
  function safeUrl(u) {
    var v = String(u || '').trim();
    if (!v) return '';
    if (v.charAt(0) === '/' && v.charAt(1) !== '/') return v;
    if (/^https?:\/\/[^\s]+$/i.test(v)) return v;
    return '';
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function bi(cls, ar, en) {
    var s = el('span', cls);
    s.appendChild(el('span', 'ar', ar == null ? '' : ar));
    s.appendChild(el('span', 'en', en == null ? '' : en));
    return s;
  }
  function dateBits(iso) {
    var p = String(iso || '').split('-');
    var y = +p[0], m = +p[1], d = +p[2];
    if (!y || !m || !d) return { day: '', ar: '', en: '' };
    return { day: String(d), ar: MONTHS_AR[m - 1] + ' ' + y, en: MONTHS_EN[m - 1] + ' ' + y };
  }
  function mb(bytes) {
    var b = Number(bytes || 0);
    if (b < 1048576) return Math.max(1, Math.round(b / 1024)) + ' KB';
    return (b / 1048576).toFixed(1) + ' MB';
  }
  function mbAr(bytes) {
    var b = Number(bytes || 0);
    if (b < 1048576) return Math.max(1, Math.round(b / 1024)) + ' كيلوبايت';
    return (b / 1048576).toFixed(1) + ' ميجابايت';
  }

  function buildRow(r) {
    var d = dateBits(r.match_date);
    var li = el('li', 'rp-item');

    var date = el('div', 'rp-date');
    date.appendChild(el('b', null, d.day));
    date.appendChild(bi(null, d.ar, d.en));
    li.appendChild(date);

    var main = el('div', 'rp-main');
    var h3 = el('h3');
    h3.appendChild(el('span', 'ar', (r.home_ar || '') + ' '));
    var em = el('em', null, '×'); h3.lastChild.appendChild(em);
    h3.lastChild.appendChild(document.createTextNode(' ' + (r.away_ar || '')));
    h3.appendChild(el('span', 'en', (r.home_en || '') + ' '));
    var em2 = el('em', null, '×'); h3.lastChild.appendChild(em2);
    h3.lastChild.appendChild(document.createTextNode(' ' + (r.away_en || '')));
    main.appendChild(h3);

    var sub = function (arParts, enParts) {
      var p = el('p', 'rp-sub');
      p.appendChild(el('span', 'ar', arParts.filter(Boolean).join(' · ')));
      p.appendChild(el('span', 'en', enParts.filter(Boolean).join(' · ')));
      main.appendChild(p);
    };
    sub([r.competition_ar, r.round_ar, r.venue_ar], [r.competition_en, r.round_en, r.venue_en]);

    var meta = el('div', 'rp-meta');
    var sc = el('span', 'sc');
    var arScore = el('span', 'ar', (r.score_ar || '').replace(/[\d.]+/g, function (m) { return m; }));
    sc.appendChild(arScore);
    sc.appendChild(el('span', 'en', r.score_en || ''));
    meta.appendChild(sc);
    var pages = el('span');
    pages.appendChild(el('span', 'ar', r.pages + ' صفحة'));
    pages.appendChild(el('span', 'en', r.pages + ' pages'));
    meta.appendChild(pages);
    var size = el('span');
    size.appendChild(el('span', 'ar', mbAr(r.size_bytes)));
    size.appendChild(el('span', 'en', mb(r.size_bytes)));
    meta.appendChild(size);
    var pdf = el('span', null, 'PDF'); pdf.setAttribute('dir', 'ltr');
    meta.appendChild(pdf);
    main.appendChild(meta);
    li.appendChild(main);

    var a = el('a', 'btn btn-l rp-btn rp-dl');
    var href = safeUrl(r.file_url);
    if (href) {
      a.setAttribute('href', href);
      if (r.download_name) a.setAttribute('download', r.download_name);
    } else if (!r.file_path) {
      a.setAttribute('href', '#');
      a.setAttribute('aria-disabled', 'true');
      a.setAttribute('data-nofile', '1');
    } else {
      a.setAttribute('href', '#');
      a.setAttribute('data-path', r.file_path || '');
      if (r.download_name) a.setAttribute('data-name', r.download_name);
    }
    a.innerHTML = SVG;
    a.appendChild(bi(null, 'تحميل التقرير', 'Download report'));
    li.appendChild(a);
    return li;
  }

  function render(rows) {
    list.textContent = '';
    rows.forEach(function (r) { list.appendChild(buildRow(r)); });
    if (window.TC18N && window.TC18N.apply) window.TC18N.apply();
  }

  function renderEmpty() {
    list.textContent = '';
    var li = el('li', 'rp-item');
    var p = el('p', 'rp-sub');
    p.appendChild(el('span', 'ar', 'مفيش تقارير منشورة دلوقتي.'));
    p.appendChild(el('span', 'en', 'No published reports right now.'));
    li.appendChild(p);
    list.appendChild(li);
    if (window.TC18N && window.TC18N.apply) window.TC18N.apply();
  }

  sb.from('reports')
    .select('match_date,competition_ar,competition_en,home_ar,home_en,away_ar,away_en,round_ar,round_en,venue_ar,venue_en,score_ar,score_en,pages,size_bytes,file_path,file_url,download_name')
    .eq('published', true)
    .order('match_date', { ascending: false })
    .then(function (res) {
      if (res.error || !res.data) return;      // database unreachable: keep the static fallback
      if (!res.data.length) return renderEmpty(); // answered, and there is nothing published
      render(res.data);
    });

  list.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a.rp-dl');
    if (!a) return;
    if (a.getAttribute('data-nofile')) { e.preventDefault(); return; }
    var path = a.getAttribute('data-path');
    if (!path) return; // external file_url: normal link
    e.preventDefault();
    if (a.getAttribute('data-busy')) return;
    a.setAttribute('data-busy', '1');
    sb.storage.from('reports').createSignedUrl(path, 60, { download: a.getAttribute('data-name') || true }).then(function (r) {
      a.removeAttribute('data-busy');
      if (r.error || !r.data) {
        a.setAttribute('data-busy', '');
        return; // unpublished or removed: nothing to hand over
      }
      var tmp = document.createElement('a');
      tmp.href = r.data.signedUrl;
      tmp.rel = 'noopener';
      document.body.appendChild(tmp);
      tmp.click();
      tmp.remove();
    });
  });
})();
