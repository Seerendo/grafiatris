-- What a centre says of itself to other systems, besides its codes: what it is part of, its type,
-- its telephone and where it is (domain/centres.ts). None of it is of a patient.
alter table app_org add column details text not null default '{}' check (length(details) <= 2000);
