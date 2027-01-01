-- What other systems know a centre by: the code the health authority gave it, and its tax number.
-- The branches of an institution may share the second one.
alter table app_org add column health_code text check (length(health_code) between 1 and 20);
alter table app_org add column tax_id text check (length(tax_id) = 13);
create unique index app_org_health_code on app_org (health_code);

-- One more type of document, for the institutions that have that catalogue already.
insert into clinic_catalog (org_id, id, kind, code, name, details, parent_id, created_at)
  select distinct org_id, 'provisional', 'document', 'PI', 'Código provisional', '{}', '',
    (extract(epoch from now()) * 1000)::bigint
  from clinic_catalog where kind = 'document'
  on conflict do nothing;
