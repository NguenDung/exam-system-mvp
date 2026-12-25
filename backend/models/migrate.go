package models

import (
	"fmt"

	"exam-system-mvp/utils"

	"gorm.io/gorm"
)

func Migrate(db *gorm.DB) error {
	if err := db.AutoMigrate(
		&User{},
		&Department{},
		&Semester{},
		&Classroom{},
		&ClassroomMember{},
		&ClassAnnouncement{},
		&Exam{},
		&Question{},
		&QuestionBankItem{},
		&ExamAttempt{},
		&AttemptAnswer{},
		&Appeal{},
		&AuditLog{},
		&Notification{},
		&UploadedFile{},
		&PasswordResetToken{},
		&RefreshToken{},
		&SchemaMigration{},
	); err != nil {
		return fmt.Errorf("auto migrate schema: %w", err)
	}

	if err := db.Exec(`
		UPDATE exams
		SET published_at = updated_at
		WHERE status = 'published' AND published_at IS NULL
	`).Error; err != nil {
		return fmt.Errorf("backfill exams published_at: %w", err)
	}

	if err := db.Exec(`
		UPDATE exams
		SET exam_mode = 'official'
		WHERE exam_mode IS NULL OR exam_mode = ''
	`).Error; err != nil {
		return fmt.Errorf("backfill exams exam_mode: %w", err)
	}

	if err := db.Exec(`
		UPDATE questions
		SET difficulty = 'medium'
		WHERE difficulty IS NULL OR difficulty = ''
	`).Error; err != nil {
		return fmt.Errorf("backfill questions difficulty: %w", err)
	}

	if err := db.Exec(`
		UPDATE exam_attempts
		SET attempt_number = 1
		WHERE attempt_number IS NULL OR attempt_number < 1
	`).Error; err != nil {
		return fmt.Errorf("backfill exam_attempts attempt_number: %w", err)
	}

	// Migrate legacy (exam_id, user_id) unique constraint to (exam_id, user_id, attempt_number)
	// plus a partial unique index guaranteeing at most one active in_progress attempt per (exam_id, user_id).
	_ = db.Exec(`DROP INDEX IF EXISTS idx_exam_attempts_exam_user`).Error
	if err := db.Exec(`
		CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_attempts_exam_user_num
		ON exam_attempts (exam_id, user_id, attempt_number)
	`).Error; err != nil {
		return fmt.Errorf("create unique index idx_exam_attempts_exam_user_num: %w", err)
	}
	if err := db.Exec(`
		CREATE UNIQUE INDEX IF NOT EXISTS idx_exam_attempts_one_in_progress
		ON exam_attempts (exam_id, user_id)
		WHERE status = 'in_progress'
	`).Error; err != nil {
		return fmt.Errorf("create unique index idx_exam_attempts_one_in_progress: %w", err)
	}

	if err := db.Exec(`
		CREATE UNIQUE INDEX IF NOT EXISTS idx_attempt_answers_attempt_question
		ON attempt_answers (attempt_id, question_id)
	`).Error; err != nil {
		return fmt.Errorf("create unique index idx_attempt_answers_attempt_question: %w", err)
	}

	if err := db.Exec(`
		UPDATE users
		SET token_version = 1
		WHERE token_version IS NULL OR token_version < 1
	`).Error; err != nil {
		return fmt.Errorf("backfill users token_version: %w", err)
	}

	if err := db.Exec(`
		CREATE UNIQUE INDEX IF NOT EXISTS idx_classroom_members_class_student
		ON classroom_members (classroom_id, student_id)
	`).Error; err != nil {
		return fmt.Errorf("create unique index idx_classroom_members_class_student: %w", err)
	}

	var missingInviteClassIDs []uint
	if err := db.Raw(`
		SELECT id FROM classrooms
		WHERE invite_token IS NULL OR invite_token = ''
	`).Scan(&missingInviteClassIDs).Error; err != nil {
		return fmt.Errorf("query classrooms missing invite_token: %w", err)
	}
	for _, cid := range missingInviteClassIDs {
		if err := db.Exec(`
			UPDATE classrooms SET invite_token = ? WHERE id = ?
		`, utils.GenerateUUIDv7(), cid).Error; err != nil {
			return fmt.Errorf("backfill classroom invite_token (id=%d): %w", cid, err)
		}
	}
	if err := db.Exec(`
		CREATE UNIQUE INDEX IF NOT EXISTS idx_classrooms_invite_token
		ON classrooms (invite_token)
	`).Error; err != nil {
		return fmt.Errorf("create unique index idx_classrooms_invite_token: %w", err)
	}

	if err := db.Exec(`
		UPDATE classroom_members
		SET status = 'approved'
		WHERE status IS NULL OR status = ''
	`).Error; err != nil {
		return fmt.Errorf("backfill classroom_members status: %w", err)
	}

	if err := db.Exec(`
		UPDATE questions
		SET question_type = 'single'
		WHERE question_type IS NULL OR question_type = ''
	`).Error; err != nil {
		return fmt.Errorf("backfill questions question_type: %w", err)
	}

	if err := db.Exec(`
		UPDATE question_bank_items
		SET question_type = 'single'
		WHERE question_type IS NULL OR question_type = ''
	`).Error; err != nil {
		return fmt.Errorf("backfill question_bank_items question_type: %w", err)
	}

	// On PostgreSQL upgrades from <= v2.0.0 (where option columns were VARCHAR(10)), widen to TEXT for short_answer support.
	if db.Dialector.Name() == "postgres" {
		widenStmts := []string{
			`ALTER TABLE questions ALTER COLUMN correct_option TYPE TEXT`,
			`ALTER TABLE question_bank_items ALTER COLUMN correct_option TYPE TEXT`,
			`ALTER TABLE attempt_answers ALTER COLUMN chosen_option TYPE TEXT`,
		}
		for _, stmt := range widenStmts {
			if err := db.Exec(stmt).Error; err != nil {
				return fmt.Errorf("widen option column (%s): %w", stmt, err)
			}
		}
	}

	if err := db.Exec(`
		CREATE INDEX IF NOT EXISTS idx_class_announcements_class_pin_created
		ON class_announcements (classroom_id, is_pinned DESC, created_at DESC)
	`).Error; err != nil {
		return fmt.Errorf("create index idx_class_announcements_class_pin_created: %w", err)
	}

	if err := db.Exec(`
		CREATE UNIQUE INDEX IF NOT EXISTS idx_appeals_submission_unique
		ON appeals (submission_id)
	`).Error; err != nil {
		return fmt.Errorf("create unique index idx_appeals_submission_unique: %w", err)
	}

	if err := db.Exec(`
		CREATE INDEX IF NOT EXISTS idx_exam_attempts_status_started_at
		ON exam_attempts (status, started_at)
	`).Error; err != nil {
		return fmt.Errorf("create index idx_exam_attempts_status_started_at: %w", err)
	}

	if err := db.Exec(`
		CREATE INDEX IF NOT EXISTS idx_exam_attempts_user_status
		ON exam_attempts (user_id, status)
	`).Error; err != nil {
		return fmt.Errorf("create index idx_exam_attempts_user_status: %w", err)
	}

	if err := db.Exec(`
		CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created
		ON notifications (user_id, is_read, created_at)
	`).Error; err != nil {
		return fmt.Errorf("create index idx_notifications_user_read_created: %w", err)
	}

	if err := db.Exec(`
		CREATE INDEX IF NOT EXISTS idx_notifications_user_created
		ON notifications (user_id, created_at DESC, id DESC)
	`).Error; err != nil {
		return fmt.Errorf("create index idx_notifications_user_created: %w", err)
	}

	if err := db.Exec(`
		CREATE INDEX IF NOT EXISTS idx_exams_status_classroom_start
		ON exams (status, classroom_id, start_time)
	`).Error; err != nil {
		return fmt.Errorf("create index idx_exams_status_classroom_start: %w", err)
	}

	if err := db.Exec(`
		CREATE INDEX IF NOT EXISTS idx_audit_logs_created_id
		ON audit_logs (created_at DESC, id DESC)
	`).Error; err != nil {
		return fmt.Errorf("create index idx_audit_logs_created_id: %w", err)
	}

	if err := db.Exec(`
		CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created_id
		ON audit_logs (actor_id, created_at DESC, id DESC)
	`).Error; err != nil {
		return fmt.Errorf("create index idx_audit_logs_actor_created_id: %w", err)
	}

	if err := RunVersionedMigrations(db); err != nil {
		return fmt.Errorf("run versioned migrations: %w", err)
	}

	return nil
}
