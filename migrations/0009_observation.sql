-- Somebody who is being seen may stay under observation, without leaving the service.
alter table clinic_emergency add column observed_at bigint;
