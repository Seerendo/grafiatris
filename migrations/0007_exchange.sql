-- Other systems, and the patients that are there twice (docs/INTEROPERABILITY.md).
insert into app_part (id, enabled) values ('exchange', false);

-- A record that turned out to be of somebody who had another. It stays as it was, and what was done
-- with them goes to the other one (server/clinic/pairs.ts).
alter table clinic_patient add column joined_to text
  references clinic_patient (id) on delete restrict check (joined_to <> id);
create index clinic_patient_joined on clinic_patient (joined_to) where joined_to is not null;

-- Nothing is written in the record that was left.
create function clinic_not_joined() returns trigger as $$
declare
  other text;
begin
  select joined_to into other from clinic_patient where id = new.patient_id for share;
  if other is not null then
    raise exception 'clinic: that record was joined to another';
  end if;
  return new;
end
$$ language plpgsql;
create trigger clinic_care_not_joined before insert or update on clinic_care
  for each row execute function clinic_not_joined();
create trigger clinic_nursing_not_joined before insert or update on clinic_nursing
  for each row execute function clinic_not_joined();
create trigger clinic_appointment_not_joined before insert or update on clinic_appointment
  for each row execute function clinic_not_joined();
create trigger clinic_background_not_joined before insert or update on clinic_background
  for each row execute function clinic_not_joined();

-- Two records that may be of one person, and what was decided.
create table clinic_pair (
  seq bigint generated always as identity primary key,
  id text not null unique,
  -- The institution.
  org_id text not null references app_org (id) on delete restrict,
  keep_id text not null references clinic_patient (id) on delete restrict,
  join_id text not null references clinic_patient (id) on delete restrict,
  status text not null check (status in ('asked', 'joined', 'different', 'parted')),
  -- What went from one to the other, by its ids, to take it back.
  moved text not null default '',
  actor_id text not null,
  actor_name text not null,
  at bigint not null,
  reviewer_id text,
  reviewer_name text,
  reviewed_at bigint,
  check (keep_id <> join_id),
  constraint clinic_pair_by_another check (status <> 'joined' or reviewer_id <> actor_id)
);
create unique index clinic_pair_once
  on clinic_pair (least(keep_id, join_id), greatest(keep_id, join_id)) where status <> 'parted';
create index clinic_pair_of on clinic_pair (org_id, status, seq desc);

-- Another system that may come in, with a key of its own. Who directs a centre makes it, and who
-- takes care of the data lets it in: never the same person.
create table clinic_system (
  id text primary key,
  org_id text not null references app_org (id) on delete restrict,
  name text not null,
  key_digest text not null unique,
  asks boolean not null,
  sends boolean not null,
  actor_id text not null,
  actor_name text not null,
  at bigint not null,
  until bigint not null,
  approver_id text,
  approver_name text,
  approved_at bigint,
  ended_by text,
  ended_at bigint,
  last_at bigint,
  check (asks or sends),
  constraint clinic_system_by_another check (approver_id <> actor_id)
);
create unique index clinic_system_name on clinic_system (org_id, lower(name)) where ended_at is null;

-- The record of a patient as another system wrote it. Until somebody says whose it is, sealed with
-- the key of the installation; from then on, with that of the patient. It is never mixed with ours.
create table clinic_foreign (
  seq bigint generated always as identity primary key,
  id text not null unique,
  org_id text not null references app_org (id) on delete restrict,
  system_id text references clinic_system (id) on delete restrict,
  source text not null,
  status text not null check (status in ('waiting', 'linked', 'refused', 'removed')),
  patient_id text references clinic_patient (id) on delete restrict,
  file text not null,
  digest text not null,
  note text not null default '',
  at bigint not null,
  actor_id text,
  actor_name text not null default '',
  decided_at bigint,
  check ((patient_id is not null) = (status in ('linked', 'removed')))
);
create unique index clinic_foreign_once on clinic_foreign (org_id, digest)
  where status in ('waiting', 'linked');
create index clinic_foreign_waiting on clinic_foreign (org_id, seq) where status = 'waiting';
create index clinic_foreign_of on clinic_foreign (patient_id, seq desc);

create function clinic_kept() returns trigger as $$
begin
  raise exception 'clinic: % is not deleted', tg_table_name;
end
$$ language plpgsql;
create trigger clinic_pair_kept before delete on clinic_pair
  for each row execute function clinic_kept();
create trigger clinic_system_kept before delete on clinic_system
  for each row execute function clinic_kept();
create trigger clinic_foreign_kept before delete on clinic_foreign
  for each row execute function clinic_kept();
