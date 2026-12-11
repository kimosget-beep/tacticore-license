# تقارير TACTICORE — Reports archive

هذا المجلد هو أرشيف تقارير المباريات: كل تقرير ملف PDF، ولكل ملف سطر واحد في `index.html`.
مفيش تقرير بيتشال من هنا أبدًا.

## الملفات
- `index.html` — صفحة الأرشيف (عربي، RTL، أحدث تقرير فوق).
- `<competition>-<team1>-<team2>-<YYYY-MM-DD>.pdf` — التقرير نفسه، في نفس المجلد.

## اسم الملف (ASCII فقط، والنمط ثابت)
```
reports/<competition>-<team1>-<team2>-<YYYY-MM-DD>.pdf
reports/egyptian-premier-ahly-mahalla-2026-12-10.pdf
```
حروف إنجليزي صغيرة، شرطات، مفيش مسافات ومفيش عربي ومفيش شرطة سفلية.
نفس النمط كل يوم، عشان اللينك يبقى متوقع وميتكسرش.

## نشر تقرير جديد (نفس الخطوات كل يوم)
1. حط ملف الـPDF في `reports/` بالاسم اللي فوق.
2. افتح `reports/index.html` ودوّر على السطر:
   `<!-- INSERT THE NEWEST REPORT DIRECTLY BELOW THIS LINE (newest first) -->`
   وانزل تحته مباشرة بكود السطر الجاهز (تحت)، مليان ببيانات المباراة الجديدة.
3. اعمل commit للملفين على `main` في `kimosget-beep/tacticore-license`.
   Cloudflare Pages بيبني لوحده على الـpush. لو الصفحة مكتبتش، المشروع مش متوصل بالريبو
   ولازم يتعمل Create deployment من لوحة Cloudflare.
4. اتأكد إن النشر نجح:
   - `curl -sI https://tacticoreapp.com/reports/<file>.pdf` → `200` و`content-type: application/pdf`، والـsize مطابق
   - `https://tacticoreapp.com/reports/` بيفتح والتقرير الجديد أول سطر فيه
5. متلمسش أي حاجة تانية: `index.html` الأصلي، `styles.css`، ولا أي صفحة تانية.

## السطر الجاهز (انسخه وعدّل القيم)
```html
<li class="rp-item">
  <div class="rp-date"><b>DD</b><span>شهر YYYY</span></div>
  <div class="rp-main">
    <h3>الفريق الأول <em>×</em> الفريق التاني</h3>
    <p class="rp-sub">البطولة · الجولة · الملعب، المدينة</p>
    <div class="rp-meta">
      <span class="sc">النتيجة <bdi dir="ltr">2 – 1</bdi> للفريق الفايز</span>
      <span>NN صفحة</span>
      <span>N.N ميجابايت</span>
      <span dir="ltr">PDF</span>
    </div>
  </div>
  <a class="btn btn-l rp-btn" href="FILE-NAME.pdf" download="TACTICORE-<Match>-Report-<YYYY-MM-DD>.pdf">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 21h16"/></svg>
    تحميل التقرير
  </a>
</li>
```

## قيم السطر
- **التاريخ**: رقم اليوم في `<b>`، والشهر والسنة في `<span>` (ديسمبر / نوفمبر …).
- **الاسم**: الفريقين حوالين `<em>×</em>`، والنتيجة كـchip لو المباراة خلصت.
- **rp-sub**: البطولة · الجولة · الملعب، المدينة.
- **الأرقام**: عدد الصفحات من `pdfinfo <file> | grep Pages`، والحجم من `ls -l` بايت ÷ 1048576، رقم عشري واحد + «ميجابايت».
- **href**: اسم ملف الـPDF زي ما هو في المجلد، نسبي (من غير `/reports/`).
- **download**: سيب `download` في اللينك، وهو اللي بيخلي الضغطة تنزّل الملف بدل ما تفتح صفحة.

## قواعد
- تقرير واحد لكل مباراة. مباراة جديدة = سطر جديد، مش تعديل على سطر قديم.
- الترتيب دايمًا من الأحدث للأقدم.
- لو نسيت خطوة، الصفحة بتفضل شغالة؛ السطر بس هو اللي ناقص. متعملش commit لصفحة ناقصة.
- حد حجم الملف في Cloudflare Pages هو 25 ميجابايت للملف الواحد. التقرير الحالي 3.8 ميجا.
