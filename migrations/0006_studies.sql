-- Data for studies, without identity (docs/STUDIES.md). Whoever asks for it sees no patient; who
-- takes care of the data of the centre says whether it goes out, and it is never the same person.
alter table app_org_member drop constraint app_org_member_role_id_check;
alter table app_org_member add constraint app_org_member_role_id_check
  check (role_id in ('director', 'registration', 'nursing', 'medicine', 'privacy', 'research'));

create table clinic_study (
  seq bigint generated always as identity primary key,
  id text not null unique,
  org_id text not null references app_org (id) on delete restrict,
  title text not null,
  purpose text not null,
  -- Whole months, both of them in it.
  from_month text not null check (from_month ~ '^\d{4}-\d{2}$'),
  to_month text not null check (to_month ~ '^\d{4}-\d{2}$'),
  report text not null,
  -- Sealed with the key of the installation, and empty once it is refused or its time is over.
  file text not null,
  digest text not null,
  actor_id text not null,
  actor_name text not null,
  at bigint not null,
  until bigint not null,
  review text check (review in ('approved', 'refused')),
  note text not null default '',
  reviewer_id text,
  reviewer_name text,
  reviewed_at bigint,
  constraint clinic_study_months check (from_month <= to_month),
  constraint clinic_study_reviewed check (
    (review is null) = (reviewer_id is null) and (review is null) = (reviewed_at is null)
  ),
  constraint clinic_study_by_another check (reviewer_id <> actor_id)
);
create index clinic_study_of on clinic_study (org_id, seq desc);

-- It is reviewed once. Of the rest only the file changes: emptied, or sealed with another key. What
-- it said is in its digest, which does not.
create function clinic_study_stays() returns trigger as $$
declare
  reviewed constant text[] := array['review', 'note', 'reviewer_id', 'reviewer_name', 'reviewed_at', 'until'];
begin
  if tg_op = 'UPDATE' and not (old.file = '' and new.file <> '')
    and to_jsonb(old) - reviewed - 'file'::text = to_jsonb(new) - reviewed - 'file'::text
    and (old.review is null
      or (select bool_and(to_jsonb(old) -> one is not distinct from to_jsonb(new) -> one)
          from unnest(reviewed) one)) then
    return new;
  end if;
  raise exception 'clinic: % is only added to', tg_table_name;
end
$$ language plpgsql;
create trigger clinic_study_stays before delete or update on clinic_study
  for each row execute function clinic_study_stays();
