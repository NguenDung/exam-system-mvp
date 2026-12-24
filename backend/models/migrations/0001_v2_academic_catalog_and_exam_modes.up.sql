-- Versioned Migration 0001: Academic Catalog (Departments, Semesters), Class Archiving, Exam Modes & Shuffle Options
-- Safe/idempotent across PostgreSQL and SQLite after schema bootstrap.
CREATE INDEX IF NOT EXISTS idx_classrooms_semester_archived ON classrooms (semester_id, is_archived);
CREATE INDEX IF NOT EXISTS idx_exams_mode_status ON exams (exam_mode, status);
CREATE INDEX IF NOT EXISTS idx_semesters_current_archived ON semesters (is_current, is_archived);
CREATE INDEX IF NOT EXISTS idx_departments_active_name ON departments (is_active, name);
