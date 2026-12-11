# تقارير TACTICORE — Reports archive

هذا المجلد هو أرشيف تقارير المباريات: كل تقرير ملف PDF، ولكل ملف سطر واحد في `index.html`.
مفيش تقرير بيتشال من هنا أبدًا.

## الملفات
- `index.html` — صفحة الأرشيف. أربع لغات: العربي والإنجليزي في الصفحة نفسها، والإسبانية والبرتغالية عن طريق `i18n.js` في جذر الموقع.
- `<competition>-<team1>-<team2>-<YYYY-MM-DD>.pdf` — التقرير نفسه، في نفس المجلد.

## اسم الملف (ASCII فقط، والنمط ثابت)
```
reports/<competition>-<team1>-<team2>-<YYYY-MM-DD>.pdf
reports/egyptian-premier-ahly-mahalla-2026-12-10.pdf
```
حروف إنجليزي صغيرة، شرطات، مفيش مسافات ومفيش عربي ومفيش شرطة سفلية.

## نشر تقرير جديد
1. حط ملف الـPDF في `reports/` بالاسم اللي فوق.
2. افتح `reports/index.html` ودوّر على السطر:
   `<!-- INSERT THE NEWEST REPORT DIRECTLY BELOW THIS LINE (newest first) -->`
   وانزل تحته بكود السطر الجاهز، مليان ببيانات المباراة.
3. لو عايز السطر يظهر بالإسباني والبرتغالي كمان، ضيف نصوصه الإنجليزية في قاموس `i18n.js` في جذر الموقع
   (المفتاح = النص الإنجليزي، والقيمة = [إسباني, برتغالي]). لو مضفتش، الإسباني والبرتغالي هيشوفوا النص الإنجليزي للسطر ده.
4. اعمل commit للملفات على `main` في `kimosget-beep/tacticore-license`، وبعدين ارفع الموقع زي ما هو متبع.
5. اتأكد إن النشر نجح:
   - `curl -sI https://tacticoreapp.com/reports/<file>.pdf` → `200` و`content-type: application/pdf`، والـsize مطابق
   - `https://tacticoreapp.com/reports/` بيفتح والتقرير الجديد أول سطر فيه

## السطر الجاهز (انسخه وعدّل القيم)
كل نص في السطر ليه نسختين: `<span class="ar">` و`<span class="en">`. متشيلش واحدة منهم.

```html
<li class="rp-item">
  <div class="rp-date"><b>DD</b><span><span class="ar">شهر YYYY</span><span class="en">Month YYYY</span></span></div>
  <div class="rp-main">
    <h3><span class="ar">الفريق الأول <em>×</em> الفريق التاني</span><span class="en">Team One <em>×</em> Team Two</span></h3>
    <p class="rp-sub"><span class="ar">البطولة · الجولة · الملعب، المدينة</span><span class="en">Competition · Round · Stadium, City</span></p>
    <div class="rp-meta">
      <span class="sc"><span class="ar">النتيجة <bdi dir="ltr">2 – 1</bdi> للفريق الفايز</span><span class="en">Result 2 – 1 to Team One</span></span>
      <span><span class="ar">NN صفحة</span><span class="en">NN pages</span></span>
      <span><span class="ar">N.N ميجابايت</span><span class="en">N.N MB</span></span>
      <span dir="ltr">PDF</span>
    </div>
  </div>
  <a class="btn btn-l rp-btn" href="FILE-NAME.pdf" download="TACTICORE-<Match>-Report-<YYYY-MM-DD>.pdf">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 21h16"/></svg>
    <span class="ar">تحميل التقرير</span><span class="en">Download report</span>
  </a>
</li>
```

## قيم السطر
- **التاريخ**: رقم اليوم في `<b>`، والشهر والسنة في النسختين (ديسمبر / December …).
- **الأرقام**: عدد الصفحات من `pdfinfo <file> | grep Pages`، والحجم من `ls -l` بايت ÷ 1048576، رقم عشري واحد.
- **href**: اسم ملف الـPDF زي ما هو في المجلد، نسبي (من غير `/reports/`).
- **download**: سيب `download` في اللينك، وهو اللي بيخلي الضغطة تنزّل الملف بدل ما تفتح صفحة.

## قواعد
- تقرير واحد لكل مباراة. مباراة جديدة = سطر جديد، مش تعديل على سطر قديم.
- الترتيب دايمًا من الأحدث للأقدم.
- متشيلش `<span class="ar">` ولا `<span class="en">` من أي سطر، ومتغيّرش `i18n.js` إلا لإضافة نصوص السطر الجديد.
- حد حجم الملف في Cloudflare Pages هو 25 ميجابايت للملف الواحد. التقرير الحالي 3.8 ميجا.
