-- To change who directs a centre (docs/ACCESS.md). Whoever directs it hands it over themself. When
-- whoever runs the installation asks for it, somebody of the centre says yes or no.
create table app_handover (
  seq bigint generated always as identity primary key,
  id text not null unique,
  org_id text not null references app_org (id) on delete restrict,
  -- Who leaves it: nobody, if nobody had it. The same as who takes it, if they only waited.
  from_id text references "user" (id) on delete restrict,
  to_id text not null references "user" (id) on delete restrict,
  reason text not null check (length(reason) between 1 and 300),
  actor_id text not null references "user" (id) on delete restrict,
  at timestamptz not null default now(),
  review text check (review in ('approved', 'refused', 'withdrawn')),
  note text not null default '' check (length(note) <= 300),
  reviewer_id text references "user" (id) on delete restrict,
  reviewed_at timestamptz,
  check ((review is null) = (reviewer_id is null) and (review is null) = (reviewed_at is null)),
  check (actor_id <> to_id),
  -- It is not said by whoever asks for it, nor by whoever wins or loses with it.
  check (review is null or review = 'withdrawn'
    or (reviewer_id <> actor_id and reviewer_id <> to_id and reviewer_id is distinct from from_id))
);
create unique index app_handover_waits on app_handover (org_id) where review is null;

-- It is answered once, and what was asked does not change.
create function app_handover_stays() returns trigger as $$
declare
  answer constant text[] := array['review', 'note', 'reviewer_id', 'reviewed_at'];
begin
  if tg_op = 'UPDATE' and old.review is null
    and to_jsonb(old) - answer = to_jsonb(new) - answer then
    return new;
  end if;
  raise exception 'handover: % is only added to', tg_table_name;
end
$$ language plpgsql;
create trigger app_handover_stays before delete or update on app_handover
  for each row execute function app_handover_stays();

-- Whether there is anything of a patient in a centre, or in another of the same tree.
create function centre_has_patients(centre text) returns boolean as $$
  with recursive up as (
    select id, parent_id from app_org where id = centre
    union select o.id, o.parent_id from app_org o join up on o.id = up.parent_id
  ), tree as (
    select id from up where parent_id is null
    union select o.id from app_org o join tree on o.parent_id = tree.id
  )
  select exists (select 1 from clinic_patient p join tree on tree.id = p.org_id)
    or exists (select 1 from clinic_emergency e join tree on tree.id = e.org_id)
$$ language sql stable;

-- Whoever runs the installation does not give the direction of a centre that has patients: with an
-- account of their own in it, they would reach them.
create function app_direction_apart() returns trigger as $$
begin
  if new.role_id = 'director' and new.held_at is null
    and (tg_op = 'INSERT' or old.held_at is not null
      or old.granted_by is distinct from new.granted_by or old.user_id <> new.user_id)
    and exists (select 1 from app_admin where user_id = new.granted_by)
    and centre_has_patients(new.org_id) then
    raise exception 'direction: somebody of % has to approve it', new.org_id;
  end if;
  return new;
end
$$ language plpgsql;
create trigger app_org_member_direction before insert or update on app_org_member
  for each row execute function app_direction_apart();
