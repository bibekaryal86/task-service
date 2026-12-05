-- Up Migration
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE recurrence_frequencies AS ENUM (
    'once',
    'daily',
    'weekly',
    'biweekly',
    'monthly',
    'quarterly',
    'semiannually',
    'annually'
);

CREATE TYPE task_instance_status AS ENUM (
    'pending',
    'completed',
    'skipped'
);

CREATE TYPE notification_type AS ENUM (
    'manual',
    'automatic'
);

CREATE TYPE notification_status AS ENUM (
    'pending',
    'sent',
    'failed',
    'cancelled'
);

CREATE TYPE task_priority AS ENUM (
    'low',
    'medium',
    'high',
    'urgent'
);

CREATE TYPE task_effort AS ENUM (
    'small',
    'medium',
    'large',
    'extra_large'
);

CREATE TYPE audit_action AS ENUM (
    'INSERT',
    'UPDATE',
    'DELETE'
);

CREATE TYPE job_status AS ENUM (
    'running',
    'successful',
    'failed'
);

CREATE TABLE members
(
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name       VARCHAR(255) NOT NULL UNIQUE,
    email      CITEXT       NOT NULL UNIQUE,
    timezone   VARCHAR(100) NOT NULL DEFAULT 'UTC',
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by BIGINT,
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by BIGINT,

    CONSTRAINT chk_members_email_format CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

CREATE TABLE tasks
(
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title       TEXT                   NOT NULL CHECK (char_length(trim(title)) > 0),
    description TEXT,
    recurrence  INTEGER NOT NULL DEFAULT 0 CHECK (recurrence BETWEEN 0 AND 365),
    priority    task_priority          NOT NULL DEFAULT 'medium',
    effort      task_effort            NOT NULL DEFAULT 'medium',
    task_area   TEXT[] NOT NULL DEFAULT '{}',
    assigned_to BIGINT                 NOT NULL REFERENCES members (id),
    start_date  TIMESTAMPTZ            NOT NULL,
    end_date    TIMESTAMPTZ,
    is_active   BOOLEAN                NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by BIGINT,
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by BIGINT,
    CHECK (end_date IS NULL OR end_date > start_date)
);

CREATE TABLE task_instances
(
    id                   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    task_id              BIGINT               NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    due_date             TIMESTAMPTZ          NOT NULL,
    assigned_to          BIGINT               NOT NULL REFERENCES members (id),
    status               task_instance_status NOT NULL DEFAULT 'pending',
    notes                TEXT,
    original_due_date    TIMESTAMPTZ          NOT NULL,
    original_assigned_to BIGINT               NOT NULL REFERENCES members (id),
    completed_by         BIGINT REFERENCES members (id),
    completed_at         TIMESTAMPTZ,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by BIGINT,
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by BIGINT,
    CHECK (
        (status = 'completed' AND completed_at IS NOT NULL AND completed_by IS NOT NULL)
            OR (status != 'completed' AND completed_at IS NULL AND completed_by IS NULL)
        ),
    UNIQUE (task_id, original_due_date),
    UNIQUE (id, task_id)
);

CREATE TABLE task_items
(
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    task_id     BIGINT      NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    title       TEXT        NOT NULL CHECK (char_length(trim(title)) > 0),
    description TEXT,
    position    INTEGER     NOT NULL DEFAULT 0 CHECK (position >= 0),
    is_active   BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by  BIGINT,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by  BIGINT,
    UNIQUE (id, task_id),
    UNIQUE (task_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE task_instance_items
(
    id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    task_id          BIGINT      NOT NULL,
    task_instance_id BIGINT      NOT NULL,
    task_item_id     BIGINT      NOT NULL,
    title            TEXT        NOT NULL,  -- snapshot of task_items.title
    position         INTEGER     NOT NULL,  -- snapshot of task_items.position
    is_completed     BOOLEAN     NOT NULL DEFAULT FALSE,
    notes            TEXT,
    completed_by     BIGINT REFERENCES members (id),
    completed_at     TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by       BIGINT,
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by       BIGINT,
    FOREIGN KEY (task_instance_id, task_id) REFERENCES task_instances (id, task_id) ON DELETE CASCADE,
    FOREIGN KEY (task_item_id, task_id) REFERENCES task_items (id, task_id),
    CONSTRAINT chk_task_instance_items_completion CHECK (
        (is_completed AND completed_at IS NOT NULL AND completed_by IS NOT NULL)
            OR (NOT is_completed AND completed_at IS NULL AND completed_by IS NULL)
        ),
    UNIQUE (task_instance_id, task_item_id)
);

CREATE TABLE notification_configs
(
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    task_id    BIGINT      NOT NULL REFERENCES tasks (id) ON DELETE CASCADE,
    lead_time INTERVAL NOT NULL DEFAULT '0 seconds' CHECK (lead_time >= '0 seconds'), -- '7 days', '1 day', '2 hours'; 0 = at due time
    send_time  TIME        NOT NULL DEFAULT '08:00:00',
    is_active  BOOLEAN     NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    created_by BIGINT,
    updated_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_by BIGINT,
    UNIQUE (id, task_id),
    UNIQUE (task_id, lead_time, send_time)
);

CREATE TABLE notification_logs
(
    id                     BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    notification_config_id BIGINT,
    task_id                BIGINT              NOT NULL,
    task_instance_id       BIGINT              NOT NULL,
    notification_type      notification_type   NOT NULL,
    recipient_member_id    BIGINT              NOT NULL REFERENCES members (id),
    sent_at                TIMESTAMPTZ         NOT NULL DEFAULT now(),
    status                 notification_status NOT NULL,
    message_details        TEXT, -- subject, body, etc.
    provider_response      TEXT, -- response from the email provider
    error_details          TEXT,
    attempt_count          INTEGER             NOT NULL DEFAULT 1,
    FOREIGN KEY (notification_config_id, task_id) REFERENCES notification_configs (id, task_id),
    FOREIGN KEY (task_instance_id, task_id) REFERENCES task_instances (id, task_id),
    CHECK (notification_type = 'manual' OR notification_config_id IS NOT NULL)
);

CREATE TABLE audit_logs
(
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    table_name TEXT         NOT NULL,
    record_id  BIGINT       NOT NULL,
    action     audit_action NOT NULL,
    old_data   JSONB, -- NULL on insert; changed fields only on update; full row on delete
    new_data   JSONB, -- full row on insert; changed fields only on update; NULL on delete
    changed_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    changed_by BIGINT
);

CREATE TABLE job_runs
(
    name             TEXT PRIMARY KEY,
    status           job_status NOT NULL,
    next_run_at      TIMESTAMPTZ NOT NULL,
    last_started_at  TIMESTAMPTZ,
    last_finished_at TIMESTAMPTZ,
    last_success_at  TIMESTAMPTZ,
    last_duration_ms INTEGER,
    last_result      JSONB,
    last_error       TEXT,
    run_count        BIGINT      NOT NULL DEFAULT 0,
    failure_count    BIGINT      NOT NULL DEFAULT 0
);

CREATE INDEX idx_audit_logs_record ON audit_logs (table_name, record_id, changed_at DESC, id DESC);
CREATE UNIQUE INDEX uq_notification_logs_automatic ON notification_logs (task_instance_id, notification_config_id) WHERE notification_type = 'automatic';
CREATE INDEX idx_task_instances_pending_due ON task_instances (due_date) WHERE status = 'pending';
CREATE INDEX idx_task_items_task ON task_items (task_id, position);
CREATE INDEX idx_task_instance_items_instance ON task_instance_items (task_instance_id, position);
CREATE INDEX idx_task_instance_items_item ON task_instance_items (task_item_id);
CREATE INDEX idx_job_runs_lookup ON job_runs (name);

-- VALIDATION FUNCTIONS AND TRIGGERS begin
-- Validate timezone for members
CREATE OR REPLACE FUNCTION trg_members_validate_timezone() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
        IF
            NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone) THEN
            RAISE EXCEPTION 'Invalid timezone: %', NEW.timezone USING ERRCODE = '22023';
        END IF;
        RETURN NEW;
    END $$;

CREATE OR REPLACE TRIGGER members_validate_timezone
    BEFORE INSERT OR UPDATE OF timezone
    ON members
    FOR EACH ROW EXECUTE FUNCTION trg_members_validate_timezone();

CREATE OR REPLACE FUNCTION trg_tasks_window_guard() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF
        EXISTS (
                SELECT 1 FROM task_instances ti
                WHERE ti.task_id = NEW.id
                  AND (ti.original_due_date < NEW.start_date
                       OR (NEW.end_date IS NOT NULL AND ti.original_due_date > NEW.end_date))
            ) THEN
                RAISE EXCEPTION 'Task % has instances outside the new date window', NEW.id;
    END IF;
    RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER tasks_window_guard
    BEFORE UPDATE OF start_date, end_date
    ON tasks
    FOR EACH ROW EXECUTE FUNCTION trg_tasks_window_guard();

-- Validate task_instances against task window and enforce immutability of certain fields
CREATE OR REPLACE FUNCTION trg_task_instances_validate() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    t tasks%ROWTYPE;
BEGIN
    SELECT * INTO t FROM tasks WHERE id = NEW.task_id;
    IF
        NEW.original_due_date < t.start_date
               OR (t.end_date IS NOT NULL AND NEW.original_due_date > t.end_date) THEN
                RAISE EXCEPTION
                    'original_due_date % is outside task % window (% .. %)',
                    NEW.original_due_date, t.id, t.start_date, t.end_date;
    END IF;
    IF
        TG_OP = 'INSERT' THEN
            NEW.original_assigned_to := t.assigned_to;
            NEW.assigned_to := COALESCE(NEW.assigned_to, t.assigned_to);
    ELSE
        IF
            NEW.task_id IS DISTINCT FROM OLD.task_id
            OR NEW.original_due_date IS DISTINCT FROM OLD.original_due_date
            OR NEW.original_assigned_to IS DISTINCT FROM OLD.original_assigned_to THEN
            RAISE EXCEPTION 'task_id, original_due_date and original_assigned_to are immutable';
        END IF;
    END IF;
    RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER task_instances_validate
    BEFORE INSERT OR UPDATE ON task_instances
    FOR EACH ROW EXECUTE FUNCTION trg_task_instances_validate();

-- Validate task_instances can't be closed with open tasks
CREATE OR REPLACE FUNCTION trg_task_instances_items_guard() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status = 'completed'
       AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'completed')
       AND EXISTS (SELECT 1
                   FROM task_instance_items i
                   WHERE i.task_instance_id = NEW.id
                     AND NOT i.is_completed) THEN
        RAISE EXCEPTION 'Task instance % has incomplete items', NEW.id
            USING ERRCODE = '23514', CONSTRAINT = 'chk_task_instance_all_items_completed';
    END IF;
RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER task_instances_items_guard
    BEFORE INSERT OR UPDATE OF status ON task_instances
    FOR EACH ROW EXECUTE FUNCTION trg_task_instances_items_guard();

-- Validate task_items on completed tasks can't be updated
CREATE OR REPLACE FUNCTION trg_task_instance_items_guard() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    v_status task_instance_status;
BEGIN
    IF NOT NEW.is_completed THEN
        SELECT status INTO v_status
        FROM task_instances
        WHERE id = NEW.task_instance_id
        FOR SHARE;

        IF v_status = 'completed' THEN
            RAISE EXCEPTION 'Task instance % is completed; reopen it before adding or reopening items',
                NEW.task_instance_id
                USING ERRCODE = '23514', CONSTRAINT = 'chk_task_instance_items_instance_open';
        END IF;
    END IF;
RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER task_instance_items_guard
    BEFORE INSERT OR UPDATE OF is_completed ON task_instance_items
    FOR EACH ROW EXECUTE FUNCTION trg_task_instance_items_guard();
-- VALIDATION FUNCTIONS AND TRIGGERS end

-- UPDATED_AT and UPDATED_BY TRIGGER begin
CREATE OR REPLACE FUNCTION app_user_id() RETURNS BIGINT
    LANGUAGE sql STABLE AS
$$
SELECT NULLIF(current_setting('app.user_id', true), '')::BIGINT
$$;

CREATE OR REPLACE FUNCTION trg_set_updated_at_by() RETURNS trigger
    LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.created_by := app_user_id();
        NEW.updated_by := app_user_id();
        NEW.created_at := COALESCE(NEW.created_at, now());
        NEW.updated_at := COALESCE(NEW.updated_at, now());
    ELSE
        NEW.created_by := OLD.created_by; -- immutable
        NEW.created_at := OLD.created_at; -- immutable
        IF (to_jsonb(NEW) - 'updated_at' - 'updated_by')
           = (to_jsonb(OLD) - 'updated_at' - 'updated_by') THEN
            NEW.updated_by := OLD.updated_by; -- no real change
            NEW.updated_at := OLD.updated_at;
        ELSE
            NEW.updated_by := app_user_id();
            NEW.updated_at := now();
        END IF;
    END IF;
RETURN NEW;
END $$;

CREATE OR REPLACE TRIGGER members_set_updated_at_by
    BEFORE INSERT OR UPDATE ON members
        FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at_by();
CREATE OR REPLACE TRIGGER tasks_set_updated_at_by
    BEFORE INSERT OR UPDATE ON tasks
        FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at_by();
CREATE OR REPLACE TRIGGER task_instances_set_updated_at_by
    BEFORE INSERT OR UPDATE ON task_instances
        FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at_by();
CREATE OR REPLACE TRIGGER notification_configs_set_updated_at_by
    BEFORE INSERT OR UPDATE ON notification_configs
        FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at_by();
CREATE OR REPLACE TRIGGER task_items_set_updated_at_by
    BEFORE INSERT OR UPDATE ON task_items
        FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at_by();
CREATE OR REPLACE TRIGGER task_instance_items_set_updated_at_by
    BEFORE INSERT OR UPDATE ON task_instance_items
        FOR EACH ROW EXECUTE FUNCTION trg_set_updated_at_by();
-- UPDATED_AT and UPDATED_BY TRIGGER end

-- AUDIT FUNCTIONS AND TRIGGERS begin
CREATE OR REPLACE FUNCTION trg_audit_row() RETURNS trigger
    LANGUAGE plpgsql AS $$
DECLARE
    v_old       JSONB;
    v_new       JSONB;
    v_old_diff  JSONB;
    v_new_diff  JSONB;
BEGIN
    IF
        TG_OP = 'INSERT' THEN
            INSERT INTO audit_logs (table_name, record_id, action, new_data, changed_by)
            VALUES (TG_TABLE_NAME, NEW.id, 'INSERT', to_jsonb(NEW), app_user_id());
        ELSIF
            TG_OP = 'UPDATE' THEN
            v_old := to_jsonb(OLD) - 'updated_at' - 'updated_by';
            v_new := to_jsonb(NEW) - 'updated_at' - 'updated_by';
          -- skip no-op updates (updated_at alone doesn't count as a change)
        IF
            v_old = v_new THEN
            RETURN NULL;
        END IF;

        SELECT
            jsonb_object_agg(n.key, v_old -> n.key), jsonb_object_agg(n.key, n.value)
        INTO v_old_diff, v_new_diff
        FROM jsonb_each(v_new) n
        WHERE v_old -> n.key IS DISTINCT FROM n.value;

        INSERT INTO audit_logs (table_name, record_id, action, old_data, new_data, changed_by)
        VALUES (TG_TABLE_NAME, NEW.id, 'UPDATE', v_old_diff, v_new_diff, app_user_id());
    ELSE
        INSERT INTO audit_logs (table_name, record_id, action, old_data, changed_by)
        VALUES (TG_TABLE_NAME, OLD.id, 'DELETE', to_jsonb(OLD), app_user_id());
    END IF;
    RETURN NULL;
END $$;

CREATE TRIGGER members_audit
    AFTER INSERT OR UPDATE OR DELETE ON members
    FOR EACH ROW EXECUTE FUNCTION trg_audit_row();
CREATE TRIGGER tasks_audit
    AFTER INSERT OR UPDATE OR DELETE ON tasks
    FOR EACH ROW EXECUTE FUNCTION trg_audit_row();
CREATE TRIGGER task_instances_audit
    AFTER INSERT OR UPDATE OR DELETE ON task_instances
    FOR EACH ROW EXECUTE FUNCTION trg_audit_row();
CREATE TRIGGER notification_configs_audit
    AFTER INSERT OR UPDATE OR DELETE ON notification_configs
    FOR EACH ROW EXECUTE FUNCTION trg_audit_row();
CREATE TRIGGER task_items_audit
    AFTER INSERT OR UPDATE OR DELETE ON task_items
    FOR EACH ROW EXECUTE FUNCTION trg_audit_row();
CREATE TRIGGER task_instance_items_audit
    AFTER INSERT OR UPDATE OR DELETE ON task_instance_items
    FOR EACH ROW EXECUTE FUNCTION trg_audit_row();
-- AUDIT FUNCTIONS AND TRIGGERS end

-- Down Migration
DROP TABLE job_runs;
DROP TABLE audit_logs;
DROP TABLE notification_logs;
DROP TABLE notification_configs;
DROP TABLE task_instance_items;
DROP TABLE task_items;
DROP TABLE task_instances;
DROP TABLE tasks;
DROP TABLE members;

DROP TYPE recurrence_frequencies;
DROP TYPE task_instance_status;
DROP TYPE notification_status;
DROP TYPE notification_type;
DROP TYPE task_priority;
DROP TYPE task_effort;
DROP TYPE audit_action;

DROP FUNCTION trg_task_instances_validate;
DROP FUNCTION trg_tasks_window_guard;
DROP FUNCTION trg_members_validate_timezone;
DROP FUNCTION trg_set_updated_at_by;
DROP FUNCTION trg_audit_row;
