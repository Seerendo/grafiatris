-- What each role may do in a centre, where its direction changed it, and the roles it made
-- (docs/ACCESS.md). A role that came with the system and has no row here does what
-- domain/permissions.ts says.
create table app_role (
  org_id text not null references app_org (id) on delete restrict,
  id text not null check (length(id) between 1 and 80),
  -- Only of the ones that were made here: the others keep theirs.
  name text check (length(name) between 1 and 60),
  about text not null default '' check (length(about) <= 200),
  keys text not null check (length(keys) <= 1000),
  version integer not null default 1,
  changed_by text,
  at timestamptz not null default now(),
  primary key (org_id, id),
  -- The direction is always the same, and who works in a centre is said by nobody else.
  check (id <> 'director' and keys !~ 'centre\.'),
  check ((id in ('registration', 'nursing', 'medicine', 'privacy', 'research')) = (name is null))
);
create unique index app_role_name on app_role (org_id, lower(name));

-- One that was made here has to be of this centre, and is not removed while somebody has it.
alter table app_org_member drop constraint app_org_member_role_id_check;
alter table app_org_member add column made_role text generated always as (
  case when role_id in ('director', 'registration', 'nursing', 'medicine', 'privacy', 'research')
    then null else role_id end) stored;
alter table app_org_member add constraint app_org_member_made_role
  foreign key (org_id, made_role) references app_role (org_id, id) on delete restrict;
