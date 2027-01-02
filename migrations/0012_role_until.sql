-- Until when somebody has a role (docs/ACCESS.md): from then on it opens nothing, and it stays
-- written so that the direction sees that it ended. None is until it is taken away.
alter table app_org_member add column ends_at timestamptz;
-- A centre is never left without its direction by the clock.
alter table app_org_member add constraint app_org_member_director_stays
  check (role_id <> 'director' or ends_at is null);
