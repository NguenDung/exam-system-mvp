-- Rollback Migration 0001
DROP INDEX IF EXISTS idx_departments_active_name;
DROP INDEX IF EXISTS idx_semesters_current_archived;
DROP INDEX IF EXISTS idx_exams_mode_status;
DROP INDEX IF EXISTS idx_classrooms_semester_archived;
