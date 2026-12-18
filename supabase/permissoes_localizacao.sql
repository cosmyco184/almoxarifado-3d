-- Rode uma vez no SQL Editor. O RLS continua decidindo quem pode gravar (só administradores).
alter table public.product_locations enable row level security;
alter table public.warehouse_layout enable row level security;
grant select, insert, update on public.product_locations to authenticated;
grant select, insert, update on public.warehouse_layout to authenticated;
