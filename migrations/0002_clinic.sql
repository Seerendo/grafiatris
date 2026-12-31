-- Patients, appointments, nursing, care and catalogues. What is written of a patient is sealed.
create function clinic_stays() returns trigger as $$
begin
  raise exception 'clinic: % is only added to', tg_table_name;
end
$$ language plpgsql;

create or replace function clinic_graph_note() returns trigger as $$
begin
  insert into clinic_graph_queue (person_id)
    values (case when tg_op = 'DELETE' then old.person_id else new.person_id end);
  return null;
end
$$ language plpgsql;

CREATE TABLE clinic_access (
    seq bigint NOT NULL,
    org_id text NOT NULL,
    patient_id text,
    action text NOT NULL,
    shown integer DEFAULT 1 NOT NULL,
    actor_id text NOT NULL,
    actor_name text NOT NULL,
    at bigint NOT NULL
);

ALTER TABLE clinic_access ALTER COLUMN seq ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME clinic_access_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE clinic_appointment (
    id text NOT NULL,
    org_id text NOT NULL,
    patient_id text NOT NULL,
    service_id text NOT NULL,
    professional_id text NOT NULL,
    room_id text,
    visit_id text,
    starts_at bigint NOT NULL,
    minutes integer NOT NULL,
    status text NOT NULL,
    reason text DEFAULT ''::text NOT NULL,
    notes text DEFAULT ''::text NOT NULL,
    encounter_id text,
    version integer DEFAULT 1 NOT NULL,
    created_at bigint NOT NULL,
    stage text,
    CONSTRAINT clinic_appointment_minutes_check CHECK (((minutes >= 5) AND (minutes <= 720))),
    CONSTRAINT clinic_appointment_stage_check CHECK ((stage = ANY (ARRAY['nursing'::text, 'ready'::text]))),
    CONSTRAINT clinic_appointment_status_check CHECK ((status = ANY (ARRAY['booked'::text, 'arrived'::text, 'fulfilled'::text, 'noshow'::text, 'cancelled'::text])))
);

CREATE TABLE clinic_appointment_event (
    seq bigint NOT NULL,
    appointment_id text NOT NULL,
    action text NOT NULL,
    before text DEFAULT ''::text NOT NULL,
    actor_id text NOT NULL,
    actor_name text NOT NULL,
    at bigint NOT NULL
);

ALTER TABLE clinic_appointment_event ALTER COLUMN seq ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME clinic_appointment_event_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE clinic_background (
    patient_id text NOT NULL,
    data text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    updated_at bigint NOT NULL
);

CREATE TABLE clinic_background_version (
    patient_id text NOT NULL,
    version integer NOT NULL,
    data text NOT NULL,
    actor_id text NOT NULL,
    actor_name text NOT NULL,
    at bigint NOT NULL
);

CREATE TABLE clinic_care (
    id text NOT NULL,
    org_id text NOT NULL,
    patient_id text NOT NULL,
    appointment_id text,
    status text NOT NULL,
    started_at bigint NOT NULL,
    ended_at bigint NOT NULL,
    data text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    actor_id text NOT NULL,
    actor_name text NOT NULL,
    created_at bigint NOT NULL,
    CONSTRAINT clinic_care_check CHECK ((ended_at >= started_at)),
    CONSTRAINT clinic_care_status_check CHECK ((status = ANY (ARRAY['draft'::text, 'done'::text])))
);

CREATE TABLE clinic_care_version (
    care_id text NOT NULL,
    version integer NOT NULL,
    status text NOT NULL,
    data text NOT NULL,
    actor_id text NOT NULL,
    actor_name text NOT NULL,
    at bigint NOT NULL
);

CREATE TABLE clinic_catalog (
    org_id text NOT NULL,
    id text NOT NULL,
    kind text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    details text DEFAULT '{}'::text NOT NULL,
    created_at bigint NOT NULL,
    parent_id text DEFAULT ''::text NOT NULL
);

CREATE TABLE clinic_code (
    system text NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    words text NOT NULL,
    active boolean DEFAULT true NOT NULL,
    load_id text NOT NULL,
    CONSTRAINT clinic_code_system_check CHECK ((system = ANY (ARRAY['icd10'::text, 'loinc'::text])))
);

CREATE TABLE clinic_code_source (
    system text NOT NULL,
    file text NOT NULL,
    codes integer NOT NULL,
    actor_name text NOT NULL,
    at bigint NOT NULL,
    CONSTRAINT clinic_code_source_system_check CHECK ((system = ANY (ARRAY['icd10'::text, 'loinc'::text])))
);

CREATE TABLE clinic_encounter (
    id text NOT NULL,
    org_id text NOT NULL,
    patient_id text NOT NULL,
    service_id text NOT NULL,
    kind text NOT NULL,
    status text NOT NULL,
    reason text DEFAULT ''::text NOT NULL,
    arrived_at bigint NOT NULL,
    started_at bigint,
    ended_at bigint,
    CONSTRAINT clinic_encounter_kind_check CHECK ((kind = ANY (ARRAY['ambulatory'::text, 'emergency'::text]))),
    CONSTRAINT clinic_encounter_status_check CHECK ((status = ANY (ARRAY['planned'::text, 'arrived'::text, 'triaged'::text, 'in-progress'::text, 'onleave'::text, 'finished'::text, 'cancelled'::text, 'entered-in-error'::text])))
);

CREATE TABLE clinic_encounter_event (
    seq bigint NOT NULL,
    encounter_id text NOT NULL,
    status text NOT NULL,
    actor_id text NOT NULL,
    actor_name text NOT NULL,
    at bigint NOT NULL,
    before text DEFAULT ''::text NOT NULL
);

ALTER TABLE clinic_encounter_event ALTER COLUMN seq ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME clinic_encounter_event_seq_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE clinic_graph_queue (
    id bigint NOT NULL,
    person_id text NOT NULL
);

ALTER TABLE clinic_graph_queue ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME clinic_graph_queue_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);

CREATE TABLE clinic_institution (
    org_id text NOT NULL,
    last_number bigint DEFAULT 0 NOT NULL,
    required_fields text DEFAULT '[]'::text NOT NULL
);

CREATE TABLE clinic_kin (
    person_id text NOT NULL,
    kind text NOT NULL,
    relative_id text NOT NULL,
    CONSTRAINT clinic_kin_check CHECK ((person_id <> relative_id)),
    CONSTRAINT clinic_kin_kind_check CHECK ((kind = ANY (ARRAY['father'::text, 'mother'::text, 'spouse'::text])))
);

CREATE TABLE clinic_nursing (
    id text NOT NULL,
    org_id text NOT NULL,
    patient_id text NOT NULL,
    appointment_id text,
    reason text NOT NULL,
    started_at bigint NOT NULL,
    ended_at bigint NOT NULL,
    data text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    actor_id text NOT NULL,
    actor_name text NOT NULL,
    created_at bigint NOT NULL,
    CONSTRAINT clinic_nursing_check CHECK ((ended_at >= started_at)),
    CONSTRAINT clinic_nursing_reason_check CHECK ((reason = ANY (ARRAY['visit'::text, 'vitals'::text, 'procedure'::text, 'contraceptive'::text])))
);

CREATE TABLE clinic_nursing_version (
    nursing_id text NOT NULL,
    version integer NOT NULL,
    data text NOT NULL,
    actor_id text NOT NULL,
    actor_name text NOT NULL,
    at bigint NOT NULL
);

CREATE TABLE clinic_patient (
    id text NOT NULL,
    org_id text NOT NULL,
    number bigint,
    key text NOT NULL,
    data text NOT NULL,
    version integer DEFAULT 1 NOT NULL,
    created_at bigint NOT NULL,
    updated_at bigint NOT NULL
);

CREATE TABLE clinic_patient_document (
    org_id text NOT NULL,
    digest text NOT NULL,
    patient_id text NOT NULL
);

CREATE TABLE clinic_patient_term (
    patient_id text NOT NULL,
    digest text NOT NULL
);

CREATE TABLE clinic_patient_version (
    patient_id text NOT NULL,
    version integer NOT NULL,
    data text NOT NULL,
    actor_id text NOT NULL,
    actor_name text NOT NULL,
    at bigint NOT NULL
);

CREATE TABLE clinic_secret (
    id text NOT NULL,
    secret text NOT NULL
);

CREATE TABLE clinic_service (
    id text NOT NULL,
    org_id text NOT NULL,
    name text NOT NULL,
    archived boolean DEFAULT false NOT NULL,
    created_at bigint NOT NULL,
    code text NOT NULL,
    specialty_id text,
    first_step text DEFAULT 'nursing'::text NOT NULL,
    CONSTRAINT clinic_service_first_step_check CHECK ((first_step = ANY (ARRAY['nursing'::text, 'care'::text])))
);

ALTER TABLE ONLY clinic_access
    ADD CONSTRAINT clinic_access_pkey PRIMARY KEY (seq);

ALTER TABLE ONLY clinic_appointment_event
    ADD CONSTRAINT clinic_appointment_event_pkey PRIMARY KEY (seq);

ALTER TABLE ONLY clinic_appointment
    ADD CONSTRAINT clinic_appointment_pkey PRIMARY KEY (id);

ALTER TABLE ONLY clinic_background
    ADD CONSTRAINT clinic_background_pkey PRIMARY KEY (patient_id);

ALTER TABLE ONLY clinic_background_version
    ADD CONSTRAINT clinic_background_version_pkey PRIMARY KEY (patient_id, version);

ALTER TABLE ONLY clinic_care
    ADD CONSTRAINT clinic_care_appointment_id_key UNIQUE (appointment_id);

ALTER TABLE ONLY clinic_care
    ADD CONSTRAINT clinic_care_pkey PRIMARY KEY (id);

ALTER TABLE ONLY clinic_care_version
    ADD CONSTRAINT clinic_care_version_pkey PRIMARY KEY (care_id, version);

ALTER TABLE ONLY clinic_catalog
    ADD CONSTRAINT clinic_catalog_pkey PRIMARY KEY (org_id, id);

ALTER TABLE ONLY clinic_code
    ADD CONSTRAINT clinic_code_pkey PRIMARY KEY (system, code);

ALTER TABLE ONLY clinic_code_source
    ADD CONSTRAINT clinic_code_source_pkey PRIMARY KEY (system);

ALTER TABLE ONLY clinic_encounter_event
    ADD CONSTRAINT clinic_encounter_event_pkey PRIMARY KEY (seq);

ALTER TABLE ONLY clinic_encounter
    ADD CONSTRAINT clinic_encounter_pkey PRIMARY KEY (id);

ALTER TABLE ONLY clinic_graph_queue
    ADD CONSTRAINT clinic_graph_queue_pkey PRIMARY KEY (id);

ALTER TABLE ONLY clinic_institution
    ADD CONSTRAINT clinic_institution_pkey PRIMARY KEY (org_id);

ALTER TABLE ONLY clinic_kin
    ADD CONSTRAINT clinic_kin_pkey PRIMARY KEY (person_id, kind);

ALTER TABLE ONLY clinic_nursing
    ADD CONSTRAINT clinic_nursing_appointment_id_key UNIQUE (appointment_id);

ALTER TABLE ONLY clinic_nursing
    ADD CONSTRAINT clinic_nursing_pkey PRIMARY KEY (id);

ALTER TABLE ONLY clinic_nursing_version
    ADD CONSTRAINT clinic_nursing_version_pkey PRIMARY KEY (nursing_id, version);

ALTER TABLE ONLY clinic_patient_document
    ADD CONSTRAINT clinic_patient_document_pkey PRIMARY KEY (org_id, digest);

ALTER TABLE ONLY clinic_patient
    ADD CONSTRAINT clinic_patient_org_id_number_key UNIQUE (org_id, number);

ALTER TABLE ONLY clinic_patient
    ADD CONSTRAINT clinic_patient_pkey PRIMARY KEY (id);

ALTER TABLE ONLY clinic_patient_term
    ADD CONSTRAINT clinic_patient_term_pkey PRIMARY KEY (digest, patient_id);

ALTER TABLE ONLY clinic_patient_version
    ADD CONSTRAINT clinic_patient_version_pkey PRIMARY KEY (patient_id, version);

ALTER TABLE ONLY clinic_secret
    ADD CONSTRAINT clinic_secret_pkey PRIMARY KEY (id);

ALTER TABLE ONLY clinic_service
    ADD CONSTRAINT clinic_service_pkey PRIMARY KEY (id);

CREATE INDEX clinic_access_actor ON clinic_access USING btree (actor_id, seq DESC);

CREATE INDEX clinic_access_patient ON clinic_access USING btree (patient_id, seq DESC);

CREATE INDEX clinic_appointment_event_of ON clinic_appointment_event USING btree (appointment_id, seq);

CREATE INDEX clinic_appointment_patient ON clinic_appointment USING btree (patient_id, starts_at DESC);

CREATE INDEX clinic_appointment_waiting ON clinic_appointment USING btree (org_id, starts_at) WHERE ((status = 'arrived'::text) AND (stage = 'nursing'::text));

CREATE INDEX clinic_appointment_when ON clinic_appointment USING btree (org_id, starts_at);

CREATE INDEX clinic_care_patient ON clinic_care USING btree (patient_id, started_at DESC);

CREATE INDEX clinic_care_when ON clinic_care USING btree (org_id, status, started_at DESC);

CREATE UNIQUE INDEX clinic_catalog_code ON clinic_catalog USING btree (org_id, kind, lower(code)) WHERE (kind <> ALL (ARRAY['document'::text, 'relation'::text, 'civil'::text, 'religion'::text, 'nationality'::text, 'language'::text, 'place'::text, 'visit'::text, 'country'::text]));

CREATE UNIQUE INDEX clinic_catalog_name ON clinic_catalog USING btree (org_id, kind, parent_id, lower(name));

CREATE INDEX clinic_encounter_event_of ON clinic_encounter_event USING btree (encounter_id, seq);

CREATE UNIQUE INDEX clinic_encounter_once ON clinic_encounter USING btree (patient_id, service_id) WHERE (status = ANY (ARRAY['arrived'::text, 'triaged'::text, 'in-progress'::text, 'onleave'::text]));

CREATE INDEX clinic_encounter_open ON clinic_encounter USING btree (org_id, arrived_at) WHERE (status = ANY (ARRAY['arrived'::text, 'triaged'::text, 'in-progress'::text, 'onleave'::text]));

CREATE INDEX clinic_encounter_patient ON clinic_encounter USING btree (patient_id, arrived_at DESC);

CREATE INDEX clinic_kin_of ON clinic_kin USING btree (relative_id);

CREATE INDEX clinic_nursing_patient ON clinic_nursing USING btree (patient_id, started_at DESC);

CREATE INDEX clinic_nursing_when ON clinic_nursing USING btree (org_id, started_at DESC);

CREATE INDEX clinic_patient_document_of ON clinic_patient_document USING btree (patient_id);

CREATE INDEX clinic_patient_recent ON clinic_patient USING btree (org_id, updated_at DESC);

CREATE INDEX clinic_patient_term_of ON clinic_patient_term USING btree (patient_id);

CREATE UNIQUE INDEX clinic_service_code ON clinic_service USING btree (org_id, lower(code));

CREATE UNIQUE INDEX clinic_service_name ON clinic_service USING btree (org_id, lower(name));

CREATE TRIGGER clinic_access_stays BEFORE DELETE OR UPDATE ON clinic_access FOR EACH ROW EXECUTE FUNCTION clinic_stays();

CREATE TRIGGER clinic_appointment_event_stays BEFORE DELETE OR UPDATE ON clinic_appointment_event FOR EACH ROW EXECUTE FUNCTION clinic_stays();

CREATE TRIGGER clinic_background_version_stays BEFORE DELETE OR UPDATE ON clinic_background_version FOR EACH ROW EXECUTE FUNCTION clinic_stays();

CREATE TRIGGER clinic_care_version_stays BEFORE DELETE OR UPDATE ON clinic_care_version FOR EACH ROW EXECUTE FUNCTION clinic_stays();

CREATE TRIGGER clinic_encounter_event_stays BEFORE DELETE OR UPDATE ON clinic_encounter_event FOR EACH ROW EXECUTE FUNCTION clinic_stays();

CREATE TRIGGER clinic_graph_note AFTER INSERT OR DELETE OR UPDATE ON clinic_kin FOR EACH ROW EXECUTE FUNCTION clinic_graph_note();

CREATE TRIGGER clinic_nursing_version_stays BEFORE DELETE OR UPDATE ON clinic_nursing_version FOR EACH ROW EXECUTE FUNCTION clinic_stays();

CREATE TRIGGER clinic_patient_version_stays BEFORE DELETE OR UPDATE ON clinic_patient_version FOR EACH ROW EXECUTE FUNCTION clinic_stays();

ALTER TABLE ONLY clinic_access
    ADD CONSTRAINT clinic_access_org_id_fkey FOREIGN KEY (org_id) REFERENCES app_org(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_access
    ADD CONSTRAINT clinic_access_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES clinic_patient(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_appointment
    ADD CONSTRAINT clinic_appointment_encounter_id_fkey FOREIGN KEY (encounter_id) REFERENCES clinic_encounter(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_appointment_event
    ADD CONSTRAINT clinic_appointment_event_appointment_id_fkey FOREIGN KEY (appointment_id) REFERENCES clinic_appointment(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_appointment
    ADD CONSTRAINT clinic_appointment_org_id_fkey FOREIGN KEY (org_id) REFERENCES app_org(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_appointment
    ADD CONSTRAINT clinic_appointment_org_id_professional_id_fkey FOREIGN KEY (org_id, professional_id) REFERENCES clinic_catalog(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_appointment
    ADD CONSTRAINT clinic_appointment_org_id_room_id_fkey FOREIGN KEY (org_id, room_id) REFERENCES clinic_catalog(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_appointment
    ADD CONSTRAINT clinic_appointment_org_id_visit_id_fkey FOREIGN KEY (org_id, visit_id) REFERENCES clinic_catalog(org_id, id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_appointment
    ADD CONSTRAINT clinic_appointment_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES clinic_patient(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_appointment
    ADD CONSTRAINT clinic_appointment_service_id_fkey FOREIGN KEY (service_id) REFERENCES clinic_service(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_background
    ADD CONSTRAINT clinic_background_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES clinic_patient(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_background_version
    ADD CONSTRAINT clinic_background_version_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES clinic_patient(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_care
    ADD CONSTRAINT clinic_care_appointment_id_fkey FOREIGN KEY (appointment_id) REFERENCES clinic_appointment(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_care
    ADD CONSTRAINT clinic_care_org_id_fkey FOREIGN KEY (org_id) REFERENCES app_org(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_care
    ADD CONSTRAINT clinic_care_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES clinic_patient(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_care_version
    ADD CONSTRAINT clinic_care_version_care_id_fkey FOREIGN KEY (care_id) REFERENCES clinic_care(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_catalog
    ADD CONSTRAINT clinic_catalog_org_id_fkey FOREIGN KEY (org_id) REFERENCES app_org(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_encounter_event
    ADD CONSTRAINT clinic_encounter_event_encounter_id_fkey FOREIGN KEY (encounter_id) REFERENCES clinic_encounter(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_encounter
    ADD CONSTRAINT clinic_encounter_org_id_fkey FOREIGN KEY (org_id) REFERENCES app_org(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_encounter
    ADD CONSTRAINT clinic_encounter_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES clinic_patient(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_encounter
    ADD CONSTRAINT clinic_encounter_service_id_fkey FOREIGN KEY (service_id) REFERENCES clinic_service(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_institution
    ADD CONSTRAINT clinic_institution_org_id_fkey FOREIGN KEY (org_id) REFERENCES app_org(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_kin
    ADD CONSTRAINT clinic_kin_person_id_fkey FOREIGN KEY (person_id) REFERENCES clinic_patient(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_kin
    ADD CONSTRAINT clinic_kin_relative_id_fkey FOREIGN KEY (relative_id) REFERENCES clinic_patient(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_nursing
    ADD CONSTRAINT clinic_nursing_appointment_id_fkey FOREIGN KEY (appointment_id) REFERENCES clinic_appointment(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_nursing
    ADD CONSTRAINT clinic_nursing_org_id_fkey FOREIGN KEY (org_id) REFERENCES app_org(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_nursing
    ADD CONSTRAINT clinic_nursing_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES clinic_patient(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_nursing_version
    ADD CONSTRAINT clinic_nursing_version_nursing_id_fkey FOREIGN KEY (nursing_id) REFERENCES clinic_nursing(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_patient_document
    ADD CONSTRAINT clinic_patient_document_org_id_fkey FOREIGN KEY (org_id) REFERENCES clinic_institution(org_id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_patient_document
    ADD CONSTRAINT clinic_patient_document_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES clinic_patient(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_patient
    ADD CONSTRAINT clinic_patient_org_id_fkey FOREIGN KEY (org_id) REFERENCES clinic_institution(org_id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_patient_term
    ADD CONSTRAINT clinic_patient_term_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES clinic_patient(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_patient_version
    ADD CONSTRAINT clinic_patient_version_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES clinic_patient(id) ON DELETE RESTRICT;

ALTER TABLE ONLY clinic_service
    ADD CONSTRAINT clinic_service_org_id_fkey FOREIGN KEY (org_id) REFERENCES app_org(id) ON DELETE RESTRICT;
