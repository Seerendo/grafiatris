-- Accounts and sessions (Better Auth; its columns keep their case).
create table if not exists "user" (
  "id" text not null primary key,
  "name" text not null,
  "email" text not null unique,
  "emailVerified" boolean not null,
  "image" text,
  "createdAt" timestamptz default CURRENT_TIMESTAMP not null,
  "updatedAt" timestamptz default CURRENT_TIMESTAMP not null
);

create table if not exists "session" (
  "id" text not null primary key,
  "expiresAt" timestamptz not null,
  "token" text not null unique,
  "createdAt" timestamptz default CURRENT_TIMESTAMP not null,
  "updatedAt" timestamptz not null,
  "ipAddress" text,
  "userAgent" text,
  "userId" text not null references "user" ("id") on delete cascade
);

create table if not exists "account" (
  "id" text not null primary key,
  "accountId" text not null,
  "providerId" text not null,
  "userId" text not null references "user" ("id") on delete cascade,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  "scope" text,
  "password" text,
  "createdAt" timestamptz default CURRENT_TIMESTAMP not null,
  "updatedAt" timestamptz not null
);

create table if not exists "verification" (
  "id" text not null primary key,
  "identifier" text not null,
  "value" text not null,
  "expiresAt" timestamptz not null,
  "createdAt" timestamptz default CURRENT_TIMESTAMP not null,
  "updatedAt" timestamptz default CURRENT_TIMESTAMP not null
);

create index if not exists "session_userId_idx" on "session" ("userId");
create index if not exists "account_userId_idx" on "account" ("userId");
create index if not exists "verification_identifier_idx" on "verification" ("identifier");

-- What an account is here, besides its identity.
create table app_person (
  user_id text primary key references "user" (id) on delete restrict,
  login text not null unique,
  active boolean not null default true,
  -- Made or reset by somebody else: nothing opens until they choose a password of their own.
  must_change boolean not null default true,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);

-- A centre, and the one it is under. The top one is the institution a patient is of.
create table app_org (
  id text primary key,
  name text not null check (length(name) between 1 and 120),
  parent_id text references app_org (id) on delete restrict,
  created_at timestamptz not null default now()
);
create unique index app_org_name on app_org (coalesce(parent_id, ''), lower(name));

-- Who runs the installation: accounts, centres and parts. Never patients.
create table app_admin (
  user_id text primary key references "user" (id) on delete restrict,
  granted_by text,
  at timestamptz not null default now()
);

-- What somebody does in a centre. There is no role for all of them (docs/ACCESS.md).
create table app_org_member (
  org_id text not null references app_org (id) on delete restrict,
  user_id text not null references "user" (id) on delete restrict,
  role_id text not null
    check (role_id in ('director', 'registration', 'nursing', 'medicine', 'privacy')),
  granted_by text,
  -- Since when it waits for a director to confirm it: the password was reset by somebody else.
  held_at timestamptz,
  at timestamptz not null default now(),
  primary key (org_id, user_id, role_id),
  -- Nobody gives one to themselves. Whoever opens a centre under theirs directs it too.
  check (role_id = 'director' or granted_by is distinct from user_id)
);
create index app_org_member_of on app_org_member (user_id);

-- Whoever runs the installation has no role in a centre, and the other way round. Both sides take
-- the same row first, so two at once cannot get past each other.
create function app_apart() returns trigger as $$
begin
  perform 1 from "user" where id = new.user_id for update;
  if tg_table_name = 'app_admin' then
    if exists (select 1 from app_org_member where user_id = new.user_id) then
      raise exception 'apart: % has a role in a centre', new.user_id;
    end if;
  elsif exists (select 1 from app_admin where user_id = new.user_id) then
    raise exception 'apart: % runs the installation', new.user_id;
  end if;
  return new;
end
$$ language plpgsql;
create trigger app_admin_apart before insert or update on app_admin
  for each row execute function app_apart();
create trigger app_org_member_apart before insert or update on app_org_member
  for each row execute function app_apart();

-- The parts that may be off, for every centre.
create table app_part (id text primary key, enabled boolean not null default true);
insert into app_part (id) values ('admission'), ('appointments'), ('nursing'), ('care');
create function part_open(part text) returns boolean as $$
  select coalesce((select p.enabled from app_part p where p.id = part), true)
$$ language sql stable;

create table app_setting (key text primary key, value text not null);

-- What was done with accounts, roles, centres and catalogues. It is only added to, and it never
-- says anything of a patient: who saw each one is in clinic_access.
create table audit_event (
  seq bigint generated always as identity primary key,
  org_id text,
  actor_id text,
  actor_name text not null default '',
  area text not null,
  outcome text not null default 'ok' check (outcome in ('ok', 'denied')),
  message text not null,
  ip text not null default '',
  at timestamptz not null default now()
);
create index audit_event_org on audit_event (org_id, seq desc);
create function audit_stays() returns trigger as $$
begin
  raise exception 'audit: % is only added to', tg_table_name;
end
$$ language plpgsql;
create trigger audit_event_stays before update or delete on audit_event
  for each row execute function audit_stays();
