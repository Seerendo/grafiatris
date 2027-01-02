-- What was left of emergency (docs/EMERGENCY.md): how long they may stay and where they are, the
-- conditions of each level, the screen of the waiting room, and the triages that are looked at again.
alter table clinic_triage_scale
  add column boxes integer not null default 240 check (boxes between 30 and 1380),
  add column observation integer not null default 720 check (observation between 30 and 1380),
  -- The places of the service, by their names. Without it, those of the norm.
  add column areas text;
alter table clinic_emergency add column area text;
create index clinic_emergency_arrived on clinic_emergency (org_id, arrived_at);

-- The conditions of each level that a centre uses, whose they are, and with what permission. What a
-- triage chose of it goes written in the triage.
create table clinic_triage_list (
  id text primary key,
  org_id text not null references app_org (id) on delete restrict,
  source text not null,
  permission text not null,
  conditions text not null,
  actor_id text not null,
  actor_name text not null,
  at bigint not null,
  ended_at bigint
);
create unique index clinic_triage_list_one on clinic_triage_list (org_id) where ended_at is null;
create trigger clinic_triage_list_kept before delete on clinic_triage_list
  for each row execute function clinic_kept();

-- The screen of the waiting room opens with a key of its own, and says numbers and no names.
create table clinic_emergency_screen (
  org_id text primary key references app_org (id) on delete restrict,
  key_digest text not null unique,
  actor_name text not null,
  at bigint not null
);

-- A triage that somebody else looked at again.
create table clinic_triage_review (
  triage_id text primary key references clinic_triage (id) on delete restrict,
  level smallint not null check (level between 1 and 5),
  complete boolean not null,
  note text not null,
  actor_id text not null,
  actor_name text not null,
  at bigint not null
);
create trigger clinic_triage_review_stays before delete or update on clinic_triage_review
  for each row execute function clinic_stays();
