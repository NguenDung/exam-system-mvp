-- Versioned Migration 0003: Advanced Assessment v2.1.0 (Short Answer, Reading Passage Groups, Partial Credit, Dynamic Difficulty Matrix)
CREATE INDEX IF NOT EXISTS idx_questions_exam_difficulty ON questions (exam_id, difficulty);
CREATE INDEX IF NOT EXISTS idx_questions_exam_group ON questions (exam_id, group_key);
CREATE INDEX IF NOT EXISTS idx_question_bank_group ON question_bank_items (teacher_id, group_key);
