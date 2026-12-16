package models

import (
	"os"
	"path/filepath"
	"testing"

	"golang.org/x/crypto/bcrypt"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func TestSeedDataAndDemoShowcaseIdempotent(t *testing.T) {
	uploadDir := t.TempDir()
	t.Setenv("UPLOAD_DIR", uploadDir)

	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		t.Fatalf("failed to open in-memory sqlite: %v", err)
	}

	if err := Migrate(db); err != nil {
		t.Fatalf("Migrate failed: %v", err)
	}

	assertCount := func(model interface{}, want int64, name string) {
		t.Helper()
		var got int64
		if err := db.Model(model).Count(&got).Error; err != nil {
			t.Fatalf("count %s failed: %v", name, err)
		}
		if got != want {
			t.Fatalf("%s count = %d, want %d", name, got, want)
		}
	}

	// 1. Core SeedData must remain minimal and idempotent for integration tests.
	SeedData(db)
	SeedData(db)
	assertCount(&User{}, 4, "core users")
	assertCount(&Exam{}, 1, "core exams")
	assertCount(&Question{}, 5, "core questions")
	assertCount(&QuestionBankItem{}, 5, "core bank items")

	// 2. Demo showcase seed must top up cleanly and stay idempotent across restarts.
	SeedDemoShowcaseData(db)
	SeedDemoShowcaseData(db)

	assertCount(&User{}, 31, "showcase users")
	assertCount(&Classroom{}, 12, "showcase classrooms")
	assertCount(&ClassroomMember{}, 130, "showcase classroom_members")
	assertCount(&ClassAnnouncement{}, 27, "showcase class_announcements")
	assertCount(&Exam{}, 24, "showcase exams")
	assertCount(&Question{}, 140, "showcase exam_questions")
	assertCount(&QuestionBankItem{}, 115, "showcase question_bank_items")
	assertCount(&ExamAttempt{}, 50, "showcase exam_attempts")
	assertCount(&Appeal{}, 12, "showcase appeals")
	assertCount(&Notification{}, 16, "showcase notifications")
	assertCount(&AuditLog{}, 26, "showcase audit_logs")

	// Verify role split (8 teachers + 23 students), approval queues, locks, passwords, and fixed-order exams.
	var teacherCount, studentCount, pendingMembers, lockedClasses, passwordExams, fixedOrderExams, fileAnns int64
	db.Model(&User{}).Where("role = ?", RoleTeacher).Count(&teacherCount)
	db.Model(&User{}).Where("role = ?", RoleStudent).Count(&studentCount)
	db.Model(&ClassroomMember{}).Where("status = ?", MemberStatusPending).Count(&pendingMembers)
	db.Model(&Classroom{}).Where("is_enrollment_locked = ?", true).Count(&lockedClasses)
	db.Model(&Exam{}).Where("access_password <> ''").Count(&passwordExams)
	db.Model(&Exam{}).Where("shuffle_questions = ?", false).Count(&fixedOrderExams)
	db.Model(&ClassAnnouncement{}).Where("attachment_file_path <> ''").Count(&fileAnns)

	var liveAttempts int64
	db.Model(&ExamAttempt{}).Where("status = ?", "in_progress").Count(&liveAttempts)
	if liveAttempts != 3 {
		t.Fatalf("live in_progress attempts = %d, want 3", liveAttempts)
	}
	if teacherCount != 8 || studentCount != 23 {
		t.Fatalf("role split = %d teachers / %d students, want 8 / 23", teacherCount, studentCount)
	}
	if pendingMembers != 9 {
		t.Fatalf("pending members = %d, want 9", pendingMembers)
	}
	if lockedClasses != 1 {
		t.Fatalf("locked classrooms = %d, want 1", lockedClasses)
	}
	if passwordExams != 3 {
		t.Fatalf("password-protected exams = %d, want 3", passwordExams)
	}
	if fixedOrderExams != 2 {
		t.Fatalf("fixed-order exams (shuffle_questions=false) = %d, want 2", fixedOrderExams)
	}
	if fileAnns != 8 {
		t.Fatalf("announcements with downloadable files = %d, want 8", fileAnns)
	}

	// Verify all 8 seeded downloadable/previewable files (PDF, TXT, PNG, MD, CSV, ZIP) exist on disk.
	for _, fname := range []string{
		"demo-web-syllabus.pdf",
		"demo-sql-cheatsheet.txt",
		"demo-dsa-review.pdf",
		"demo-se-docker-guide.txt",
		"demo-osi-architecture.png",
		"demo-syllabus-notes.md",
		"demo-kpi-sample.csv",
		"demo-lab-starter-kit.zip",
	} {
		info, statErr := os.Stat(filepath.Join(uploadDir, "class_files", fname))
		if statErr != nil || info.Size() == 0 {
			t.Fatalf("expected seeded class attachment %s to exist and be non-empty: err=%v", fname, statErr)
		}
	}

	// Verify GV008 (teacher8@test.com) remains a clean teacher (0 owned resources) for demotion QA tests.
	var teacher8 User
	if err := db.Where("email = ?", "teacher8@test.com").First(&teacher8).Error; err != nil {
		t.Fatalf("expected teacher8@test.com to exist: %v", err)
	}
	var t8Classes, t8Exams, t8Bank int64
	db.Model(&Classroom{}).Where("teacher_id = ?", teacher8.ID).Count(&t8Classes)
	db.Model(&Exam{}).Where("teacher_id = ?", teacher8.ID).Count(&t8Exams)
	db.Model(&QuestionBankItem{}).Where("teacher_id = ?", teacher8.ID).Count(&t8Bank)
	if t8Classes != 0 || t8Exams != 0 || t8Bank != 0 {
		t.Fatalf("expected clean teacher8@test.com to own 0 resources for demote QA, got classes=%d exams=%d bank=%d",
			t8Classes, t8Exams, t8Bank)
	}

	// Verify v1.6.0 showcase variety in BOTH exam questions and question bank.
	var multiQ, tfQ, imgQ, audioQ, explainedQ int64
	db.Model(&Question{}).Where("question_type = ?", QuestionTypeMultiple).Count(&multiQ)
	db.Model(&Question{}).Where("question_type = ?", QuestionTypeTrueFalse).Count(&tfQ)
	db.Model(&Question{}).Where("media_type = ? AND media_url <> ''", MediaTypeImage).Count(&imgQ)
	db.Model(&Question{}).Where("media_type = ? AND media_url <> ''", MediaTypeAudio).Count(&audioQ)
	db.Model(&Question{}).Where("explanation <> ''").Count(&explainedQ)
	if multiQ < 10 || tfQ < 10 || imgQ < 5 || audioQ < 5 || explainedQ < 50 {
		t.Fatalf("insufficient v1.6.0 exam question variety: multi=%d tf=%d img=%d audio=%d explained=%d",
			multiQ, tfQ, imgQ, audioQ, explainedQ)
	}

	var multiBank, tfBank, imgBank, audioBank, explainedBank int64
	db.Model(&QuestionBankItem{}).Where("question_type = ?", QuestionTypeMultiple).Count(&multiBank)
	db.Model(&QuestionBankItem{}).Where("question_type = ?", QuestionTypeTrueFalse).Count(&tfBank)
	db.Model(&QuestionBankItem{}).Where("media_type = ? AND media_url <> ''", MediaTypeImage).Count(&imgBank)
	db.Model(&QuestionBankItem{}).Where("media_type = ? AND media_url <> ''", MediaTypeAudio).Count(&audioBank)
	db.Model(&QuestionBankItem{}).Where("explanation <> ''").Count(&explainedBank)
	if multiBank < 15 || tfBank < 14 || imgBank < 4 || audioBank < 3 || explainedBank < 50 {
		t.Fatalf("insufficient v1.6.0 question bank variety: multi=%d tf=%d img=%d audio=%d explained=%d",
			multiBank, tfBank, imgBank, audioBank, explainedBank)
	}

	// Verify all 4 appeal statuses are present, plus at least 2 score-adjusted appeals.
	for _, st := range []string{AppealStatusPending, AppealStatusReplied, AppealStatusResolved, AppealStatusRejected} {
		var c int64
		db.Model(&Appeal{}).Where("status = ?", st).Count(&c)
		if c < 1 {
			t.Fatalf("expected at least 1 appeal with status %s, got 0", st)
		}
	}
	var adjustedAppeals int64
	db.Model(&Appeal{}).Where("old_score IS NOT NULL AND new_score IS NOT NULL").Count(&adjustedAppeals)
	if adjustedAppeals < 2 {
		t.Fatalf("expected at least 2 score-adjusted appeals, got %d", adjustedAppeals)
	}

	// Verify same-faculty shared showcase flags (4 shared exams + 12 shared bank items across Khoa CNTT).
	var sharedExams, sharedBankItems int64
	db.Model(&Exam{}).Where("is_shared = ?", true).Count(&sharedExams)
	db.Model(&QuestionBankItem{}).Where("is_shared = ?", true).Count(&sharedBankItems)
	if sharedExams != 4 || sharedBankItems != 12 {
		t.Fatalf("same-faculty shared showcase counts: exams=%d bank=%d, want 4 / 12", sharedExams, sharedBankItems)
	}

	// Every one of the 31 demo accounts must have a distinct non-empty avatar URL.
	var allUsers []User
	if err := db.Find(&allUsers).Error; err != nil {
		t.Fatalf("list seeded users failed: %v", err)
	}
	seenAvatars := make(map[string]string, len(allUsers))
	for _, u := range allUsers {
		if u.AvatarURL == "" {
			t.Fatalf("user %s has empty avatar_url", u.Email)
		}
		if prev, dup := seenAvatars[u.AvatarURL]; dup {
			t.Fatalf("duplicate avatar_url %q shared by %s and %s", u.AvatarURL, prev, u.Email)
		}
		seenAvatars[u.AvatarURL] = u.Email
	}
}

func TestResetAllData_RestoresPristineDemoSnapshot(t *testing.T) {
	t.Setenv("UPLOAD_DIR", t.TempDir())

	db, err := gorm.Open(sqlite.Open(":memory:"), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		t.Fatalf("failed to open in-memory sqlite: %v", err)
	}
	if err := Migrate(db); err != nil {
		t.Fatalf("Migrate failed: %v", err)
	}

	SeedData(db)
	SeedDemoShowcaseData(db)

	// Simulate destructive manual QA mutations: junk records, deletions, password & profile tampering, unlocked class.
	if err := db.Create(&User{
		Email:        "junk_qa@test.com",
		PasswordHash: "x",
		FullName:     "Junk User",
		Role:         RoleStudent,
		TokenVersion: 1,
	}).Error; err != nil {
		t.Fatalf("create junk user failed: %v", err)
	}
	if err := db.Model(&User{}).Where("email = ?", "teacher@test.com").Updates(map[string]interface{}{
		"full_name":     "Tên Bị Sửa Lung Tung",
		"password_hash": "broken-hash",
	}).Error; err != nil {
		t.Fatalf("tamper teacher failed: %v", err)
	}
	if err := db.Where("email = ?", "student4@test.com").Delete(&User{}).Error; err != nil {
		t.Fatalf("delete student4 failed: %v", err)
	}
	if err := db.Where("exam_code = ?", "WEB-GK").Delete(&Exam{}).Error; err != nil {
		t.Fatalf("delete WEB-GK failed: %v", err)
	}
	if err := db.Model(&Classroom{}).Where("code = ?", "OS2026").Update("is_enrollment_locked", false).Error; err != nil {
		t.Fatalf("unlock OS2026 failed: %v", err)
	}
	if err := db.Where("1 = 1").Delete(&ClassAnnouncement{}).Error; err != nil {
		t.Fatalf("delete announcements failed: %v", err)
	}
	if err := db.Model(&ClassroomMember{}).Where("status = ?", MemberStatusPending).Update("status", MemberStatusApproved).Error; err != nil {
		t.Fatalf("approve all pending failed: %v", err)
	}

	// Reset and re-seed: everything must return to the exact initial snapshot.
	if err := ResetAllData(db); err != nil {
		t.Fatalf("ResetAllData failed: %v", err)
	}
	SeedData(db)
	SeedDemoShowcaseData(db)

	var userCount, classCount, memberCount, pendingCount, annCount, examCount, bankCount, notifCount, auditCount int64
	db.Model(&User{}).Count(&userCount)
	db.Model(&Classroom{}).Count(&classCount)
	db.Model(&ClassroomMember{}).Count(&memberCount)
	db.Model(&ClassroomMember{}).Where("status = ?", MemberStatusPending).Count(&pendingCount)
	db.Model(&ClassAnnouncement{}).Count(&annCount)
	db.Model(&Exam{}).Count(&examCount)
	db.Model(&QuestionBankItem{}).Count(&bankCount)
	db.Model(&Notification{}).Count(&notifCount)
	db.Model(&AuditLog{}).Count(&auditCount)

	if userCount != 31 || classCount != 12 || memberCount != 130 || pendingCount != 9 || annCount != 27 || examCount != 24 || bankCount != 115 || notifCount != 16 || auditCount != 26 {
		t.Fatalf("unexpected counts after reset: users=%d classes=%d members=%d pending=%d anns=%d exams=%d bank=%d notif=%d audit=%d",
			userCount, classCount, memberCount, pendingCount, annCount, examCount, bankCount, notifCount, auditCount)
	}

	var teacher User
	if err := db.Where("email = ?", "teacher@test.com").First(&teacher).Error; err != nil {
		t.Fatalf("teacher missing after reset: %v", err)
	}
	if teacher.FullName != "Nguyễn Minh Tuấn" {
		t.Fatalf("teacher full_name = %q, want Nguyễn Minh Tuấn", teacher.FullName)
	}
	if err := bcrypt.CompareHashAndPassword([]byte(teacher.PasswordHash), []byte("123456")); err != nil {
		t.Fatalf("teacher password was not restored to 123456: %v", err)
	}

	var osClass Classroom
	if err := db.Where("code = ?", "OS2026").First(&osClass).Error; err != nil || !osClass.IsEnrollmentLocked {
		t.Fatalf("OS2026 locked flag was not restored: err=%v locked=%v", err, osClass.IsEnrollmentLocked)
	}
}
