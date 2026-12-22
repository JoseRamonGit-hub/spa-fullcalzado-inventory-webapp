create schema api;
grant usage on schema api to authenticated;

create view api.entry_products
with (security_invoker = true) as
select business_id, id, code, description, price_usd, stock, active, created_at
from public.products;

grant select on api.entry_products to authenticated;
