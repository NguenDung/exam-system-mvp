-- Rollback Migration 0003 indexes
DROP INDEX IF EXISTS idx_questions_exam_difficulty;
DROP INDEX IF EXISTS idx_questions_exam_group;
DROP INDEX IF EXISTS idx_question_bank_group;
