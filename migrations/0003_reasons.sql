-- Why somebody opened the record of a patient they were not attending, and what whoever takes care
-- of the data said of it. It is only added to, and the review is written once, by another person.
create table clinic_reason (
  seq bigint generated always as identity primary key,
  id text not null unique,
  org_id text not null references app_org (id) on delete restrict,
  patient_id text not null references clinic_patient (id) on delete restrict,
  kind text not null check (kind in ('walkin', 'emergency', 'opinion', 'results', 'other')),
  note text not null,
  actor_id text not null,
  actor_name text not null,
  at bigint not null,
  until bigint not null,
  review text check (review in ('right', 'wrong')),
  reviewer_id text,
  reviewer_name text,
  reviewed_at bigint,
  constraint clinic_reason_reviewed check (
    (review is null) = (reviewer_id is null) and (review is null) = (reviewed_at is null)
  ),
  constraint clinic_reason_by_another check (reviewer_id <> actor_id)
);

create index clinic_reason_of on clinic_reason (patient_id, actor_id, until desc);
create index clinic_reason_waiting on clinic_reason (org_id, seq desc);

create function clinic_reason_stays() returns trigger as $$
begin
  if tg_op = 'UPDATE' and old.review is null and new.review is not null
    and to_jsonb(old) - array['review', 'reviewer_id', 'reviewer_name', 'reviewed_at']
      = to_jsonb(new) - array['review', 'reviewer_id', 'reviewer_name', 'reviewed_at'] then
    return new;
  end if;
  raise exception 'clinic: % is only added to', tg_table_name;
end
$$ language plpgsql;

create trigger clinic_reason_stays before delete or update on clinic_reason
  for each row execute function clinic_reason_stays();
