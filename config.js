// ============================================================
//  TACTICORE — إعدادات الموقع (عدّل القيم هنا فقط)
// ============================================================
window.TC = {
  // --- Supabase (قاعدة البيانات ورفع الإيصالات) ---
  // سيبهم فاضيين = الموقع يشتغل "وضع تجربة" والطلبات تتحفظ في المتصفح بس
  SUPABASE_URL: 'https://utoobwnfbnvkbbyujtqg.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_YNAx5SBrcFwrGuE4T7-iLQ_-Flche7A',

  // --- التواصل والدفع ---
  WHATSAPP: '201514149777',            // بصيغة دولية من غير +
  WHATSAPP_DISPLAY: '01514149777',
  VODAFONE_CASH: '01005804512',        // بيظهر للعميل بعد ما يسجّل طلبه
  INSTAPAY_HANDLE: 'kimocib@instapay',
  INSTAPAY_QR: 'assets/instapay-qr.jpg',
  EMAIL: 'support@tacticoreapp.com',

  // --- سيرفر التراخيص (لوحة التحكم بتصدر الأكواد منه) ---
  LICENSE_SERVER: 'https://tacticore-license.onrender.com',

  // --- روابط التحميل (حطّ اللينكات لما تجهز) ---
  DOWNLOAD_WINDOWS: 'https://github.com/kimosget-beep/tacticore-license/releases/download/trial-48h/TACTICORE-Windows-PUBLIC-TRIAL48H.zip',
  DOWNLOAD_MAC: 'https://github.com/kimosget-beep/tacticore-license/releases/download/trial-48h/TACTICORE-Mac-PUBLIC-TRIAL48H.zip',
  WINDOWS_INFO: 'Windows 10 / 11',
  MAC_INFO: 'macOS 12+',

  // --- فيديو يوتيوب (اكتب ID الفيديو بس، مثال: dQw4w9WgXcQ) ---
  YOUTUBE_ID: '',

  // --- الباقات ---
  // الأسعار دي افتراضية بس: بعد تشغيل Supabase بتغيّرها من لوحة التحكم (admin.html > الأسعار)
  // old = السعر قبل الخصم (0 = مفيش خصم)
  PLANS: [
    { id: 'starter',  name: 'STARTER',  ar: 'شهر واحد',  en: '1 month',  months: 1,  price: 2000,  old: 0, feat: 0 },
    { id: 'pro',      name: 'PRO',      ar: '3 أشهر',    en: '3 months', months: 3,  price: 5000,  old: 0, feat: 1 },
    { id: 'advanced', name: 'ADVANCED', ar: '6 أشهر',    en: '6 months', months: 6,  price: 9000,  old: 0, feat: 2 },
    { id: 'master',   name: 'MASTER',   ar: 'سنة كاملة', en: '1 year',   months: 12, price: 18000, old: 0, feat: 4, best: true },
  ],
  CURRENCY_AR: 'جنيه',
  CURRENCY_EN: 'EGP',

  // --- أسعار الدولار (بتظهر جنب سعر الجنيه في كل مكان، والعميل من خارج مصر بيدفعها) ---
  // الأسعار المعتمدة 1 ديسمبر 2026: 45 / 110 / 200 / 400 دولار
  // الأفضل تعدّلها من لوحة التحكم > الأسعار (بتتخزن في قاعدة البيانات)، ودي القيمة الافتراضية.
  USD_PLANS: { starter: 45, pro: 110, advanced: 200, master: 400 },
  // السعر القديم بالدولار (بيتشطب جنب السعر الحالي). 0 = مفيش خصم.
  // دي قيم البداية بنفس نسبة خصم الجنيه، وتتغيّر من لوحة التحكم > الأسعار.
  USD_OLD: { starter: 0, pro: 132, advanced: 267, master: 533 },
  CURRENCY_USD: 'USD',
};
