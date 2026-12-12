-- ============================================================
--  TACTICORE — أرشيف التقارير من لوحة التحكم (اتضاف 2026-12-12)
--  انسخ الملف ده كله والصقه في Supabase > SQL Editor > Run
--  بيشتغل مرة واحدة بس. مفيش أي حذف لبيانات موجودة.
-- ============================================================

-- 1) مين مسموح له ينشر تقارير (سالما ليها حساب لوحدها هنا، مش في admins)
create table if not exists public.report_publishers (
  email text primary key,
  note  text
);
alter table public.report_publishers enable row level security;
-- مفيش سياسات: الجدول ده بيتقرا ويتعدل من SQL Editor أو service role بس.

create or replace function public.is_report_publisher() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.report_publishers
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- الناشر بيحتاج ينفّذ الدالة دي من الـ API (الصلاحية الافتراضية في Postgres بتمنحها لـ PUBLIC، بنأكدها هنا)
grant execute on function public.is_report_publisher() to anon, authenticated;

-- 2) جدول التقارير
create table if not exists public.reports (
  id             uuid primary key default gen_random_uuid(),
  match_date     date not null,
  competition_ar text not null,
  competition_en text not null,
  home_ar        text not null,
  home_en        text not null,
  away_ar        text not null,
  away_en        text not null,
  round_ar       text,
  round_en       text,
  venue_ar       text,
  venue_en       text,
  score_ar       text,
  score_en       text,
  pages          int  not null check (pages between 1 and 400),
  size_bytes     bigint not null check (size_bytes > 0),
  file_path      text,          -- مسار الملف جوه bucket التقارير
  file_url       text,          -- رابط خارجي بديل (لو الملفات اتنقلت لـ R2 مثلًا)
  download_name  text not null,
  published      boolean not null default false,
  is_test        boolean not null default false,
  permanent      boolean not null default false,   -- تقرير قديم ملفه على الموقع نفسه: مبيتشالش ومبيتخبّاش

  created_at     timestamptz not null default now(),
  created_by     text,
  constraint reports_has_a_file check (file_path is not null or file_url is not null),
  -- الروابط الخارجية: مسار على الموقع أو http(s) بس. ممنوع javascript: أو //host
  constraint reports_file_url_safe check (
    file_url is null or (
      (file_url like '/%' and file_url not like '//%')
      or file_url ~* '^https?://[^[:space:]]+$'
    )
  ),
  -- تقرير دائم لازم يفضل منشور، ومينفعش يكون ملفه في الـ bucket الخاص
  constraint reports_permanent_is_public check (
    permanent = false or (published = true and file_url is not null and file_path is null)
  )
);

create index if not exists reports_published_date on public.reports (published, match_date desc);
alter table public.reports enable row level security;

-- حماية التقارير القديمة: مفيش إلغاء نشر ولا حذف ولا تحويلها لملف في التخزين
create or replace function public.reports_permanent_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare is_admin_user boolean;
begin
  select exists (select 1 from public.admins where lower(email) = lower(coalesce(auth.jwt() ->> 'email','')))
    into is_admin_user;

  if tg_op = 'UPDATE' then
    if old.permanent then
      if new.published is distinct from true then
        raise exception 'التقرير ده ملفه على الموقع ومينفعش يتخبّى من الأرشيف';
      end if;
      if new.permanent is distinct from true then
        raise exception 'التقرير ده دائم ومينفعش يتحول لتقرير عادي';
      end if;
      if new.file_url is distinct from old.file_url or new.file_path is distinct from old.file_path then
        raise exception 'مينفعش تغيير ملف تقرير دائم';
      end if;
    elsif new.permanent and not is_admin_user then
      raise exception 'تحويل تقرير لتقرير دائم للأدمن بس';
    end if;
  end if;

  if tg_op = 'DELETE' and old.permanent then
    raise exception 'التقرير ده دائم ومينفعش يتمسح';
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end $$;

drop trigger if exists reports_permanent_guard on public.reports;
create trigger reports_permanent_guard before update or delete on public.reports
  for each row execute function public.reports_permanent_guard();

-- الصلاحيات: Supabase مش بيمنحها تلقائي للجداول الجديدة في المشروع ده (public.orders اتاخدت يدوي زمان)
grant select on public.reports to anon;
grant select, insert, update, delete on public.reports to authenticated;
revoke all on public.report_publishers from anon, authenticated;

-- 3) سياسات القراءة والكتابة
-- الزائر بيشوف المنشور بس
drop policy if exists "everyone reads published reports" on public.reports;
create policy "everyone reads published reports" on public.reports
  for select to anon, authenticated
  using (published);

-- الناشر (سالما) والأدمن بيشوفوا كل حاجة، عشان يقدروا يلغوا النشر
drop policy if exists "publishers read all reports" on public.reports;
create policy "publishers read all reports" on public.reports
  for select to authenticated
  using (public.is_admin() or public.is_report_publisher());

drop policy if exists "publishers insert reports" on public.reports;
create policy "publishers insert reports" on public.reports
  for insert to authenticated
  with check (public.is_admin() or public.is_report_publisher());

drop policy if exists "publishers update reports" on public.reports;
create policy "publishers update reports" on public.reports
  for update to authenticated
  using (public.is_admin() or public.is_report_publisher())
  with check (public.is_admin() or public.is_report_publisher());

-- الحذف: للأدمن فقط، وللتقارير التجريبية فقط. التقارير الحقيقية مبتتشالش أبدًا.
drop policy if exists "admin deletes test reports" on public.reports;
create policy "admin deletes test reports" on public.reports
  for delete to authenticated
  using (public.is_admin() and is_test and not permanent);

-- 4) مكان الملفات: bucket خاص (مش عام) — مفيش رابط دائم لأي ملف
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reports', 'reports', false, 26214400, array['application/pdf'])
on conflict (id) do update set
  public = false,
  file_size_limit = 26214400,
  allowed_mime_types = array['application/pdf'];

-- الرفع والتعديل والحذف: الأدمن والناشر بس
drop policy if exists "publishers upload report pdfs" on storage.objects;
create policy "publishers upload report pdfs" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'reports' and (public.is_admin() or public.is_report_publisher()));

drop policy if exists "publishers update report pdfs" on storage.objects;
create policy "publishers update report pdfs" on storage.objects
  for update to authenticated
  using (bucket_id = 'reports' and (public.is_admin() or public.is_report_publisher()));

drop policy if exists "publishers delete report pdfs" on storage.objects;
create policy "publishers delete report pdfs" on storage.objects
  for delete to authenticated
  using (bucket_id = 'reports' and (public.is_admin() or public.is_report_publisher()));

-- الناشر والأدمن بيقروا أي ملف في الـ bucket (محتاجينه بعد الرفع، وقبل النشر)
drop policy if exists "publishers read report objects" on storage.objects;
create policy "publishers read report objects" on storage.objects
  for select to authenticated
  using (bucket_id = 'reports' and (public.is_admin() or public.is_report_publisher()));

-- القراءة العامة (اللي بيتبني عليها الرابط الموقّع): للمنشور بس.
-- يعني إلغاء النشر بيقفل الملف فورًا، والروابط اللي اتسلّمت قبل كده بتموت في دقيقة.
drop policy if exists "read published report pdfs" on storage.objects;
create policy "read published report pdfs" on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'reports'
    and exists (
      select 1 from public.reports r
      where r.file_path = storage.objects.name and r.published
    )
  );

-- 5) التقارير الموجودة حاليًا على الموقع (مرة واحدة، عشان الصفحة تفضل زي ما هي)
insert into public.reports
  (match_date, competition_ar, competition_en, home_ar, home_en, away_ar, away_en,
   round_ar, round_en, venue_ar, venue_en, score_ar, score_en,
   pages, size_bytes, file_path, file_url, download_name, published, created_by, permanent)
values
  ('2026-12-10', 'الدوري المصري الممتاز', 'Egyptian Premier League', 'الأهلي', 'Al Ahly', 'غزل المحلة', 'Ghazl El Mahalla',
   'الجولة العاشرة', 'Round 10', 'استاد غزل المحلة، المحلة الكبرى', 'Ghazl El Mahalla Stadium, El Mahalla El Kubra',
   'النتيجة 2 – 1 للأهلي', 'Result 2 – 1 to Al Ahly',
   19, 3698849, null, '/reports/egyptian-premier-ahly-mahalla-2026-12-10.pdf',
   'TACTICORE-Ahly-Mahalla-Report-2026-12-10.pdf', true, 'migration', true),
  ('2026-12-11', 'الدوري الألماني', 'Bundesliga', 'هامبورج', 'Hamburg', 'شالكه 04', 'Schalke 04',
   'الجولة 13', 'Round 13', 'ملعب فولكسبارك، هامبورج', 'Volksparkstadion, Hamburg',
   'النتيجة 1 – 3 لشالكه 04', 'Result 1 – 3 to Schalke 04',
   19, 3656203, null, '/reports/bundesliga-hamburg-schalke-2026-12-11.pdf',
   'TACTICORE-Hamburg-Schalke-Report-2026-12-11.pdf', true, 'migration', true)
on conflict do nothing;

-- 6) حساب النشر بتاع سالما: اتعمل من لوحة Supabase (Authentication > Add user)،
--    وبعدها سجّل إيميله هنا. غيّر الإيميل ده لإيميل الحساب اللي هتعمله.
--    (سيب السطر متعلّق لحد ما الحساب يتعمل، وبعدها شيل التعليق)
-- insert into public.report_publishers (email, note)
-- values ('reports@tacticoreapp.com', 'Salma - report publishing only')
-- on conflict do nothing;
