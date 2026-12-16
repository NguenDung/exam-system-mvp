package models

import (
	"testing"

	"golang.org/x/crypto/bcrypt"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func TestSeedDataAndDemoShowcaseIdempotent(t *testing.T) {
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

	assertCount(&User{}, 20, "showcase users")
	assertCount(&Classroom{}, 9, "showcase classrooms")
	assertCount(&ClassroomMember{}, 76, "showcase classroom_members")
	assertCount(&ClassAnnouncement{}, 14, "showcase class_announcements")
	assertCount(&Exam{}, 15, "showcase exams")
	assertCount(&Question{}, 90, "showcase exam_questions")
	assertCount(&QuestionBankItem{}, 57, "showcase question_bank_items")
	assertCount(&ExamAttempt{}, 21, "showcase exam_attempts")
	assertCount(&Appeal{}, 6, "showcase appeals")

	// Verify role split (5 teachers + 15 students) and pending approval queue
	var teacherCount, studentCount, pendingMembers, lockedClasses, passwordExams int64
	db.Model(&User{}).Where("role = ?", RoleTeacher).Count(&teacherCount)
	db.Model(&User{}).Where("role = ?", RoleStudent).Count(&studentCount)
	db.Model(&ClassroomMember{}).Where("status = ?", MemberStatusPending).Count(&pendingMembers)
	db.Model(&Classroom{}).Where("is_enrollment_locked = ?", true).Count(&lockedClasses)
	db.Model(&Exam{}).Where("access_password <> ''").Count(&passwordExams)

	if teacherCount != 5 || studentCount != 15 {
		t.Fatalf("role split = %d teachers / %d students, want 5 / 15", teacherCount, studentCount)
	}
	if pendingMembers != 5 {
		t.Fatalf("pending members = %d, want 5", pendingMembers)
	}
	if lockedClasses != 1 {
		t.Fatalf("locked classrooms = %d, want 1", lockedClasses)
	}
	if passwordExams != 2 {
		t.Fatalf("password-protected exams = %d, want 2", passwordExams)
	}

	// Every one of the 20 demo accounts must have a distinct non-empty avatar URL.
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

	var userCount, classCount, memberCount, pendingCount, annCount, examCount, bankCount int64
	db.Model(&User{}).Count(&userCount)
	db.Model(&Classroom{}).Count(&classCount)
	db.Model(&ClassroomMember{}).Count(&memberCount)
	db.Model(&ClassroomMember{}).Where("status = ?", MemberStatusPending).Count(&pendingCount)
	db.Model(&ClassAnnouncement{}).Count(&annCount)
	db.Model(&Exam{}).Count(&examCount)
	db.Model(&QuestionBankItem{}).Count(&bankCount)

	if userCount != 20 || classCount != 9 || memberCount != 76 || pendingCount != 5 || annCount != 14 || examCount != 15 || bankCount != 57 {
		t.Fatalf("unexpected counts after reset: users=%d classes=%d members=%d pending=%d anns=%d exams=%d bank=%d",
			userCount, classCount, memberCount, pendingCount, annCount, examCount, bankCount)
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
