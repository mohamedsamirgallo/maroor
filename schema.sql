-- ===== مكتب المرور: بنية قاعدة البيانات =====
-- يتنفذ مرة واحدة في SQL Editor

create table if not exists public.maroor_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  service text not null check (service in ('transfer_public','transfer_weight','renew_normal','renew_weight')),
  price numeric(10,2) check (price is null or price >= 0),
  status text not null default 'pending' check (status in ('pending','confirmed')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create index if not exists maroor_clients_created_idx
  on public.maroor_clients (created_at desc);

alter table public.maroor_clients enable row level security;

-- دالة تتأكد إن اللي داخل هو الأدمن
create or replace function public.is_maroor_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from auth.users u
    where u.id = auth.uid() and u.email = 'admin@maroor.app'
  );
$$;

-- العرض العام: الأسماء المؤكدة بس، من غير أسعار
create or replace view public.maroor_public
with (security_invoker = false) as
select id, name, service, created_at
from public.maroor_clients
where status = 'confirmed';

-- الصلاحيات
grant usage on schema public to anon, authenticated;
grant select on public.maroor_public to anon, authenticated;
grant insert on public.maroor_clients to anon;
grant select, insert, update, delete on public.maroor_clients to authenticated;

-- السياسات
drop policy if exists "maroor anon insert pending" on public.maroor_clients;
create policy "maroor anon insert pending"
  on public.maroor_clients
  for insert
  to anon
  with check (
    status = 'pending'
    and price is null
    and confirmed_at is null
    and char_length(btrim(name)) between 2 and 60
  );

drop policy if exists "maroor admin all" on public.maroor_clients;
create policy "maroor admin all"
  on public.maroor_clients
  for all
  to authenticated
  using (public.is_maroor_admin())
  with check (public.is_maroor_admin());

-- أسعار الخدمات (الأدمن بس — الصفحة العامة ملهاش أي صلاحية هنا)
create table if not exists public.maroor_service_prices (
  service text primary key check (service in ('transfer_public','transfer_weight','renew_normal','renew_weight')),
  price numeric(10,2) not null default 0 check (price >= 0),
  updated_at timestamptz not null default now()
);

alter table public.maroor_service_prices enable row level security;

grant select, insert, update, delete on public.maroor_service_prices to authenticated;

drop policy if exists "maroor admin prices" on public.maroor_service_prices;
create policy "maroor admin prices"
  on public.maroor_service_prices
  for all
  to authenticated
  using (public.is_maroor_admin())
  with check (public.is_maroor_admin());

insert into public.maroor_service_prices (service, price) values
  ('transfer_public', 0), ('transfer_weight', 0), ('renew_normal', 0), ('renew_weight', 0)
on conflict (service) do nothing;
