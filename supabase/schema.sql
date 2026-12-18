-- Almoxarifado 3D: estrutura inicial do banco Supabase.
-- Execute no SQL Editor do projeto Supabase.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'funcionario' check (role in ('admin','funcionario')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  description text not null,
  category text not null,
  diameter_mm integer,
  brand text,
  unit text not null default 'UN',
  storage_type text not null default 'sacaria' check (storage_type in ('sacaria','caixa','prateleira','outro')),
  pieces_per_package integer,
  active boolean not null default true,
  notes text,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.locations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  location_type text not null check (location_type in ('fileira_sacaria','area_caixas','prateleira','outro')),
  description text,
  scene_object_id text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.stock_balances (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id),
  location_id uuid not null references public.locations(id),
  quantity numeric(14,2) not null default 0 check (quantity >= 0),
  updated_at timestamptz not null default now(),
  unique(product_id, location_id)
);

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id),
  movement_type text not null check (movement_type in ('entrada','retirada','ajuste','transferencia')),
  quantity numeric(14,2) not null check (quantity > 0),
  from_location_id uuid references public.locations(id),
  to_location_id uuid references public.locations(id),
  destination_description text,
  note text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create index if not exists products_code_idx on public.products(code);
create index if not exists products_description_idx on public.products using gin (to_tsvector('portuguese', description));
create index if not exists movements_product_created_idx on public.stock_movements(product_id, created_at desc);
create index if not exists balances_location_idx on public.stock_balances(location_id);

alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.locations enable row level security;
alter table public.stock_balances enable row level security;
alter table public.stock_movements enable row level security;

-- Funcionários autenticados podem consultar os dados operacionais.
create policy "authenticated users read profiles" on public.profiles for select to authenticated using (true);
create policy "users update own profile" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);
create policy "authenticated users read products" on public.products for select to authenticated using (true);
create policy "authenticated users create products" on public.products for insert to authenticated with check (true);
create policy "authenticated users update products" on public.products for update to authenticated using (true) with check (true);
create policy "authenticated users read locations" on public.locations for select to authenticated using (true);
create policy "authenticated users manage locations" on public.locations for all to authenticated using (true) with check (true);
create policy "authenticated users read balances" on public.stock_balances for select to authenticated using (true);
create policy "authenticated users manage balances" on public.stock_balances for all to authenticated using (true) with check (true);
create policy "authenticated users read movements" on public.stock_movements for select to authenticated using (true);
create policy "authenticated users record movements" on public.stock_movements for insert to authenticated with check (auth.uid() = created_by);

-- Cria automaticamente um perfil quando um usuário é cadastrado no Auth.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), 'funcionario');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();
