-- Emergency: who came, how urgent they are, and how they left (docs/EMERGENCY.md).
insert into app_part (id, enabled) values ('emergency', false);

-- Within how many minutes each level is to be seen, and everybody is to have a level.
create table clinic_triage_scale (
  org_id text primary key references app_org (id) on delete restrict,
  minutes text not null,
  triage integer not null check (triage between 1 and 60),
  version integer not null default 1,
  last_number bigint not null default 0
);

-- One time somebody came. They may be seen before anybody knows who they are, so what is written is
-- sealed with a key of its own, and not with that of a patient.
create table clinic_emergency (
  id text primary key,
  org_id text not null references app_org (id) on delete restrict,
  number bigint not null,
  patient_id text references clinic_patient (id) on delete restrict,
  -- Who said that it is them.
  linked_by text,
  key text not null,
  data text not null,
  status text not null check (status in ('waiting', 'care', 'left')),
  arrived_at bigint not null,
  level smallint check (level between 1 and 5),
  triages integer not null default 0,
  first_triage_at bigint,
  triaged_at bigint,
  care_at bigint,
  care_by text,
  care_name text,
  left_at bigint,
  leaving text,
  -- It was written by mistake: nobody came.
  mistaken boolean not null default false,
  version integer not null default 1,
  actor_id text not null,
  actor_name text not null,
  created_at bigint not null,
  unique (org_id, number),
  check ((status = 'left') = (left_at is not null)),
  check ((left_at is null) = (leaving is null)),
  check ((patient_id is null) = (linked_by is null)),
  check ((level is null) = (triaged_at is null) and (level is null) = (triages = 0)),
  check (status <> 'care' or care_at is not null)
);
create index clinic_emergency_open on clinic_emergency (org_id, arrived_at) where left_at is null;
create index clinic_emergency_left on clinic_emergency (org_id, left_at desc) where left_at is not null;
create index clinic_emergency_of on clinic_emergency (patient_id, arrived_at desc);

-- Each triage as it was. Another one is made; none is changed.
create table clinic_triage (
  id text primary key,
  emergency_id text not null references clinic_emergency (id) on delete restrict,
  turn integer not null,
  level smallint not null check (level between 1 and 5),
  data text not null,
  actor_id text not null,
  actor_name text not null,
  at bigint not null,
  unique (emergency_id, turn)
);

-- All that was done, with what was written each time.
create table clinic_emergency_event (
  seq bigint generated always as identity primary key,
  emergency_id text not null references clinic_emergency (id) on delete restrict,
  what text not null,
  data text,
  actor_id text not null,
  actor_name text not null,
  at bigint not null
);
create index clinic_emergency_event_of on clinic_emergency_event (emergency_id, seq);

-- What a physician writes of somebody who came this way.
alter table clinic_care add column emergency_id text
  references clinic_emergency (id) on delete restrict;
create index clinic_care_emergency on clinic_care (emergency_id) where emergency_id is not null;

create trigger clinic_emergency_not_joined before insert or update on clinic_emergency
  for each row execute function clinic_not_joined();
create trigger clinic_emergency_kept before delete on clinic_emergency
  for each row execute function clinic_kept();
create trigger clinic_triage_stays before delete or update on clinic_triage
  for each row execute function clinic_stays();
create trigger clinic_emergency_event_stays before delete or update on clinic_emergency_event
  for each row execute function clinic_stays();
