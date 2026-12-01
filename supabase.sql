-- ============================================================
--  TACTICORE — قاعدة البيانات (انسخ الملف كله والصقه في Supabase > SQL Editor > Run)
--  غيّر الإيميل في آخر سطر لإيميلك اللي هتدخل بيه لوحة التحكم
-- ============================================================

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_no text unique not null,
  created_at timestamptz not null default now(),
  plan text not null check (plan in ('starter','pro','advanced','master')),
  months int not null,
  amount int not null,
  currency text not null default 'EGP',
  name text not null check (char_length(name) between 2 and 120),
  phone text not null check (char_length(phone) between 8 and 20),
  email text,
  country text,
  request_code text,
  pay_method text,
  pay_ref text,
  receipt_path text,
  lang text default 'ar',
  status text not null default 'pending' check (status in ('pending','paid','activated','rejected')),
  license_code text,
  admin_note text
);

create table if not exists public.admins ( email text primary key );

alter table public.orders enable row level security;
alter table public.admins enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where email = auth.jwt() ->> 'email');
$$;

-- الزوار: يقدروا يسجلوا طلب جديد بس (من غير ما يشوفوا أي طلبات)
drop policy if exists "visitors create orders" on public.orders;
create policy "visitors create orders" on public.orders for insert to anon, authenticated
  with check (status = 'pending' and license_code is null and admin_note is null);

-- الأدمن: يشوف ويعدّل كل الطلبات
drop policy if exists "admin read" on public.orders;
create policy "admin read" on public.orders for select to authenticated using (public.is_admin());
drop policy if exists "admin update" on public.orders;
create policy "admin update" on public.orders for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin delete" on public.orders;
create policy "admin delete" on public.orders for delete to authenticated using (public.is_admin());

-- مكان صور الإيصالات (خاص، 8 ميجا كحد أقصى)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 8388608, array['image/jpeg','image/png','image/webp','image/heic','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = 8388608;

drop policy if exists "visitors upload receipts" on storage.objects;
create policy "visitors upload receipts" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'receipts');
drop policy if exists "admin read receipts" on storage.objects;
create policy "admin read receipts" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and public.is_admin());

-- تحديث لوحة التحكم لحظيًا لما يوصل طلب جديد
do $$ begin
  alter publication supabase_realtime add table public.orders;
exception when others then null; end $$;

-- أسعار الباقات (بتتغيّر من لوحة التحكم > الأسعار)
create table if not exists public.plan_prices (
  id text primary key check (id in ('starter','pro','advanced','master')),
  price int not null check (price > 0),
  old_price int not null default 0 check (old_price >= 0),
  updated_at timestamptz not null default now()
);
alter table public.plan_prices enable row level security;
drop policy if exists "everyone reads prices" on public.plan_prices;
create policy "everyone reads prices" on public.plan_prices for select to anon, authenticated using (true);
drop policy if exists "admin writes prices" on public.plan_prices;
create policy "admin writes prices" on public.plan_prices for all to authenticated using (public.is_admin()) with check (public.is_admin());
insert into public.plan_prices (id, price, old_price) values
  ('starter', 2000, 0), ('pro', 5000, 0), ('advanced', 9000, 0), ('master', 18000, 0)
on conflict (id) do nothing;

-- أسعار الدولار (بتظهر جنب سعر الجنيه، والعميل من خارج مصر بيدفعها)
create table if not exists public.usd_prices (
  id text primary key check (id in ('starter','pro','advanced','master')),
  price int not null check (price > 0),
  old_price int not null default 0 check (old_price >= 0),
  updated_at timestamptz not null default now()
);
alter table public.usd_prices add column if not exists old_price int not null default 0;
alter table public.usd_prices enable row level security;
drop policy if exists "everyone reads usd prices" on public.usd_prices;
create policy "everyone reads usd prices" on public.usd_prices for select to anon, authenticated using (true);
drop policy if exists "admin writes usd prices" on public.usd_prices;
create policy "admin writes usd prices" on public.usd_prices for all to authenticated using (public.is_admin()) with check (public.is_admin());
insert into public.usd_prices (id, price, old_price) values
  ('starter', 45, 0), ('pro', 110, 132), ('advanced', 200, 267), ('master', 400, 533)
on conflict (id) do nothing;

-- حماية السعر: مبلغ الطلب لازم يطابق سعر الباقة الرسمي في عملته.
-- يعني محدش يقدر يبعت طلب بمبلغ أقل من السعر حتى لو عدّل الصفحة.
create or replace function public.orders_price_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare expected int;
begin
  if new.currency = 'EGP' then
    select price into expected from public.plan_prices where id = new.plan;
  elsif new.currency = 'USD' then
    select price into expected from public.usd_prices where id = new.plan;
  else
    raise exception 'unsupported currency %', new.currency;
  end if;
  if expected is null then return new; end if;  -- مفيش سعر مسجل = نسيب الطلب يعدي
  if new.amount is distinct from expected then
    raise exception 'amount % does not match the official price % for % in %', new.amount, expected, new.plan, new.currency;
  end if;
  return new;
end $$;

drop trigger if exists orders_price_guard on public.orders;
create trigger orders_price_guard before insert on public.orders
  for each row execute function public.orders_price_guard();

-- ⬇⬇ اكتب إيميلك هنا ⬇⬇
insert into public.admins (email) values ('kimosget@gmail.com') on conflict do nothing;
