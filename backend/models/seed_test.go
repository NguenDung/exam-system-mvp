package models

import (
	"testing"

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

	assertCount(&User{}, 8, "showcase users")
	assertCount(&Classroom{}, 3, "showcase classrooms")
	assertCount(&ClassroomMember{}, 8, "showcase classroom_members")
	assertCount(&Exam{}, 7, "showcase exams")
	assertCount(&Question{}, 34, "showcase exam_questions")
	assertCount(&QuestionBankItem{}, 22, "showcase question_bank_items")
	assertCount(&ExamAttempt{}, 4, "showcase exam_attempts")
	assertCount(&Appeal{}, 2, "showcase appeals")
}
