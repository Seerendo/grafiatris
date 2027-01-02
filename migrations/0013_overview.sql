-- Who was registered in each centre, counted by period for its dashboard (docs/DESIGN.md).
create index clinic_access_created on clinic_access (org_id, at) where action = 'create';
