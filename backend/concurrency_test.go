package main

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"exam-system-mvp/config"
	applogger "exam-system-mvp/logger"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"
	"exam-system-mvp/server"
	"exam-system-mvp/service"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

// setupConcurrentFileTestServer uses a real temp-file SQLite database in WAL mode
// with multiple pooled connections (MaxOpenConns=8) so concurrency tests exercise
// genuine multi-connection database locking rather than single-connection serialization.
func setupConcurrentFileTestServer(t *testing.T) *gin.Engine {
	t.Helper()

	slog.SetDefault(applogger.NewFromWriter("error", "json", io.Discard))

	dbFile := filepath.Join(t.TempDir(), "concurrency.db")
	dsn := fmt.Sprintf("file:%s?_journal_mode=WAL&_foreign_keys=on&_busy_timeout=10000&_txlock=immediate", filepath.ToSlash(dbFile))
	db, err := gorm.Open(sqlite.Dialector{DriverName: "sqlite3_test", DSN: dsn}, &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		t.Fatalf("failed to open concurrent test DB: %v", err)
	}
	sqlDB, err := db.DB()
	if err != nil {
		t.Fatalf("db.DB(): %v", err)
	}
	sqlDB.SetMaxOpenConns(8)
	sqlDB.SetMaxIdleConns(4)
	t.Cleanup(func() { _ = sqlDB.Close() })

	testDB = db
	t.Setenv("JWT_SECRET", testJWTSecret)
	cfg := config.LoadFromEnv()
	config.EnableSQLitePragmas(db, 10000)

	if err := models.Migrate(db); err != nil {
		t.Fatalf("migrate failed: %v", err)
	}
	models.SeedData(db)

	gin.SetMode(gin.TestMode)
	srv := server.New(cfg, db)
	return srv.Engine()
}

func createPublishedExamForConcurrency(t *testing.T, srv *gin.Engine, teacherToken string, durationMin int, qCount int) (uint, []uint) {
	t.Helper()
	now := time.Now()
	wExam := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":      "Concurrency Test Exam",
		"duration":   durationMin,
		"start_time": now.Add(-time.Minute),
		"end_time":   now.Add(2 * time.Hour),
	})
	if wExam.Code != http.StatusCreated {
		t.Fatalf("create exam: want 201, got %d (%s)", wExam.Code, wExam.Body.String())
	}
	examID := uint(parseJSON(t, wExam)["exam"].(map[string]interface{})["id"].(float64))

	qs := make([]gin.H, 0, qCount)
	for i := 0; i < qCount; i++ {
		qs = append(qs, gin.H{
			"prompt":         fmt.Sprintf("Question %d?", i+1),
			"option_a":       "Alpha",
			"option_b":       "Beta",
			"option_c":       "Gamma",
			"option_d":       "Delta",
			"correct_option": "A",
			"points":         2.0,
		})
	}
	wQ := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": qs,
	})
	if wQ.Code != http.StatusCreated {
		t.Fatalf("add questions: want 201, got %d (%s)", wQ.Code, wQ.Body.String())
	}
	rawQs := parseJSON(t, wQ)["questions"].([]interface{})
	qIDs := make([]uint, 0, len(rawQs))
	for _, item := range rawQs {
		qIDs = append(qIDs, uint(item.(map[string]interface{})["id"].(float64)))
	}

	wPub := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)
	if wPub.Code != http.StatusOK {
		t.Fatalf("publish exam: want 200, got %d (%s)", wPub.Code, wPub.Body.String())
	}
	return examID, qIDs
}

func TestResetAttempt_WithAppeals_ForeignKeyIntegrity(t *testing.T) {
	srv := setupTestServer(t)

	// Confirm SQLite foreign_keys enforcement is active in test DB (matches PostgreSQL).
	var fkEnabled int
	if err := testDB.Raw("PRAGMA foreign_keys;").Scan(&fkEnabled).Error; err != nil {
		t.Fatalf("check PRAGMA foreign_keys: %v", err)
	}
	if fkEnabled != 1 {
		t.Fatalf("expected PRAGMA foreign_keys=1 in test DB, got %d", fkEnabled)
	}

	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	examID, qIDs := createPublishedExamForConcurrency(t, srv, teacherToken, 30, 1)

	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	if wStart.Code != http.StatusOK {
		t.Fatalf("start exam: want 200, got %d (%s)", wStart.Code, wStart.Body.String())
	}
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))

	wSubmit := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, gin.H{
		"answers": []gin.H{{"question_id": qIDs[0], "chosen_option": "B"}},
	})
	if wSubmit.Code != http.StatusOK {
		t.Fatalf("submit exam: want 200, got %d (%s)", wSubmit.Code, wSubmit.Body.String())
	}

	// Move exam end_time into the past so appeal submission is allowed under rule 5A.
	testDB.Model(&models.Exam{}).Where("id = ?", examID).Update("end_time", time.Now().Add(-time.Minute))

	// Create an appeal referencing this submission (FK submission_id -> exam_attempts.id).
	wAppeal := do(t, srv, "POST", "/api/student/appeals", studentToken, gin.H{
		"submission_id": attemptID,
		"title":         "Review my grade",
		"content":       "Please recheck question 1",
	})
	if wAppeal.Code != http.StatusCreated {
		t.Fatalf("create appeal: want 201, got %d (%s)", wAppeal.Code, wAppeal.Body.String())
	}

	// ResetAttempt must refuse deleting attempts once the exam window has already ended.
	wResetEnded := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/attempts/%d", attemptID), teacherToken, nil)
	if wResetEnded.Code != http.StatusConflict || parseJSON(t, wResetEnded)["code"] != "EXAM_ENDED_RESET_FORBIDDEN" {
		t.Fatalf("reset attempt after exam ended: want 409 EXAM_ENDED_RESET_FORBIDDEN, got %d (%s)", wResetEnded.Code, wResetEnded.Body.String())
	}

	// Re-open exam window; ResetAttempt must cleanly delete related Appeals & AttemptAnswers
	// in the same transaction without FK 500.
	testDB.Model(&models.Exam{}).Where("id = ?", examID).Update("end_time", time.Now().Add(time.Hour))

	wReset := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/attempts/%d", attemptID), teacherToken, nil)
	if wReset.Code != http.StatusOK {
		t.Fatalf("reset attempt with appeal: want 200, got %d (%s)", wReset.Code, wReset.Body.String())
	}

	var attemptCount, answerCount, appealCount int64
	testDB.Model(&models.ExamAttempt{}).Where("id = ?", attemptID).Count(&attemptCount)
	testDB.Model(&models.AttemptAnswer{}).Where("attempt_id = ?", attemptID).Count(&answerCount)
	testDB.Model(&models.Appeal{}).Where("submission_id = ?", attemptID).Count(&appealCount)
	if attemptCount != 0 || answerCount != 0 || appealCount != 0 {
		t.Fatalf("expected 0 attempts/answers/appeals after reset, got attempts=%d answers=%d appeals=%d",
			attemptCount, answerCount, appealCount)
	}

	// Student can start a fresh attempt after reset.
	wRestart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	if wRestart.Code != http.StatusOK {
		t.Fatalf("restart exam after reset: want 200, got %d (%s)", wRestart.Code, wRestart.Body.String())
	}
}

func TestConcurrency_SaveAnswers_Vs_SubmitExam(t *testing.T) {
	srv := setupConcurrentFileTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	examID, qIDs := createPublishedExamForConcurrency(t, srv, teacherToken, 30, 3)

	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	if wStart.Code != http.StatusOK {
		t.Fatalf("start exam: want 200, got %d", wStart.Code)
	}
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))

	// Save initial correct answer for Q1 so grading always has real data.
	wInit := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attemptID), studentToken, gin.H{
		"question_id": qIDs[0], "chosen_option": "A",
	})
	if wInit.Code != http.StatusOK {
		t.Fatalf("initial save: want 200, got %d (%s)", wInit.Code, wInit.Body.String())
	}

	const (
		numSaves   = 10
		numSubmits = 3
	)
	startCh := make(chan struct{})
	var (
		wg         sync.WaitGroup
		mu         sync.Mutex
		submitOK   int
		submit409  int
		saveErrors []string
		submitErrs []string
	)

	for i := 0; i < numSaves; i++ {
		wg.Add(1)
		idx := i
		go func() {
			defer wg.Done()
			<-startCh
			opt := "A"
			if idx%2 == 1 {
				opt = "B"
			}
			w := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attemptID), studentToken, gin.H{
				"question_id": qIDs[1+(idx%2)], "chosen_option": opt,
			})
			if w.Code != http.StatusOK && w.Code != http.StatusConflict {
				mu.Lock()
				saveErrors = append(saveErrors, fmt.Sprintf("save #%d: %d %s", idx, w.Code, w.Body.String()))
				mu.Unlock()
			}
		}()
	}

	for i := 0; i < numSubmits; i++ {
		wg.Add(1)
		idx := i
		go func() {
			defer wg.Done()
			<-startCh
			w := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, gin.H{})
			mu.Lock()
			switch w.Code {
			case http.StatusOK:
				submitOK++
			case http.StatusConflict:
				submit409++
			default:
				submitErrs = append(submitErrs, fmt.Sprintf("submit #%d: %d %s", idx, w.Code, w.Body.String()))
			}
			mu.Unlock()
		}()
	}

	close(startCh)
	wg.Wait()

	if len(saveErrors) > 0 {
		t.Fatalf("unexpected save errors: %v", saveErrors)
	}
	if len(submitErrs) > 0 {
		t.Fatalf("unexpected submit errors: %v", submitErrs)
	}
	if submitOK != 1 || submit409 != numSubmits-1 {
		t.Fatalf("expected exactly 1 submit 200 and %d submit 409, got ok=%d conflict=%d", numSubmits-1, submitOK, submit409)
	}

	// Verify final DB integrity: status MUST remain completed (never reopened by SaveAnswers),
	// Q1 chosen_option MUST still be "A" (never overwritten during grading), and score MUST match graded answers.
	var attempt models.ExamAttempt
	if err := testDB.First(&attempt, attemptID).Error; err != nil {
		t.Fatalf("load attempt: %v", err)
	}
	if attempt.Status != "completed" || attempt.SubmittedAt == nil {
		t.Fatalf("attempt was reopened or unsubmitted: status=%s submitted_at=%v", attempt.Status, attempt.SubmittedAt)
	}

	var answers []models.AttemptAnswer
	if err := testDB.Where("attempt_id = ?", attemptID).Find(&answers).Error; err != nil {
		t.Fatalf("load attempt answers: %v", err)
	}
	if len(answers) != 3 {
		t.Fatalf("expected 3 graded answer rows, got %d", len(answers))
	}

	var expectedScore float64
	var q1Preserved bool
	for _, a := range answers {
		if a.QuestionID == qIDs[0] && a.ChosenOption != nil && *a.ChosenOption == "A" && a.IsCorrect && a.PointsAwarded == 2.0 {
			q1Preserved = true
		}
		if a.ChosenOption != nil && *a.ChosenOption == "A" {
			if !a.IsCorrect || a.PointsAwarded != 2.0 {
				t.Errorf("answer for Q%d has option A but is_correct=%v pts=%v", a.QuestionID, a.IsCorrect, a.PointsAwarded)
			}
		} else {
			if a.IsCorrect || a.PointsAwarded != 0 {
				t.Errorf("answer for Q%d has non-A option %v but is_correct=%v pts=%v", a.QuestionID, a.ChosenOption, a.IsCorrect, a.PointsAwarded)
			}
		}
		expectedScore += a.PointsAwarded
	}
	if !q1Preserved {
		t.Errorf("Q1 chosen_option='A' or grading was lost/overwritten: %+v", answers)
	}
	if attempt.Score != expectedScore {
		t.Errorf("attempt score %v != sum of answer points_awarded %v", attempt.Score, expectedScore)
	}

	var auditCount int64
	testDB.Model(&models.AuditLog{}).Where("action = ? AND target_id = ?", "STUDENT_SUBMIT_EXAM", attemptID).Count(&auditCount)
	if auditCount != 1 {
		t.Errorf("expected exactly 1 STUDENT_SUBMIT_EXAM audit log, got %d", auditCount)
	}
}

func TestConcurrency_RecordViolation_AtomicIncrementAndAutoSubmit(t *testing.T) {
	srv := setupConcurrentFileTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	examID, qIDs := createPublishedExamForConcurrency(t, srv, teacherToken, 30, 2)

	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))

	// Save 1 correct answer before violations trigger auto-submit.
	wSave := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attemptID), studentToken, gin.H{
		"question_id": qIDs[0], "chosen_option": "A",
	})
	if wSave.Code != http.StatusOK {
		t.Fatalf("save answer: want 200, got %d", wSave.Code)
	}

	const totalReqs = 8
	startCh := make(chan struct{})
	var (
		wg             sync.WaitGroup
		mu             sync.Mutex
		okCounts       = map[uint]int{}
		autoSubmitHits int
		conflictCount  int
		unexpected     []string
	)

	for i := 0; i < totalReqs; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-startCh
			w := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/violation", attemptID), studentToken, gin.H{"reason": "tab_switch"})
			mu.Lock()
			defer mu.Unlock()
			switch w.Code {
			case http.StatusOK:
				body := parseJSON(t, w)
				vc := getUint(body, "violation_count")
				okCounts[vc]++
				if auto, _ := body["auto_submitted"].(bool); auto {
					autoSubmitHits++
				}
			case http.StatusConflict:
				conflictCount++
			default:
				unexpected = append(unexpected, fmt.Sprintf("%d %s", w.Code, w.Body.String()))
			}
		}()
	}

	close(startCh)
	wg.Wait()

	if len(unexpected) > 0 {
		t.Fatalf("unexpected violation responses: %v", unexpected)
	}
	if okCounts[1] != 1 || okCounts[2] != 1 || okCounts[3] != 1 || len(okCounts) != 3 {
		t.Fatalf("expected unique violation counts {1:1, 2:1, 3:1}, got %+v", okCounts)
	}
	if autoSubmitHits != 1 {
		t.Fatalf("expected exactly 1 auto_submitted=true response, got %d", autoSubmitHits)
	}
	if conflictCount != totalReqs-3 {
		t.Fatalf("expected %d 409 conflicts after 3rd violation, got %d", totalReqs-3, conflictCount)
	}

	var attempt models.ExamAttempt
	if err := testDB.First(&attempt, attemptID).Error; err != nil {
		t.Fatalf("load attempt: %v", err)
	}
	if attempt.ViolationCount != 3 || attempt.Status != "completed" || attempt.Score != 2.0 {
		t.Fatalf("unexpected final attempt state: violations=%d status=%s score=%v",
			attempt.ViolationCount, attempt.Status, attempt.Score)
	}

	var auditCount int64
	testDB.Model(&models.AuditLog{}).Where("action = ? AND target_id = ?", "CHEATING_VIOLATION_AUTO_SUBMIT", attemptID).Count(&auditCount)
	if auditCount != 1 {
		t.Fatalf("expected exactly 1 CHEATING_VIOLATION_AUTO_SUBMIT audit log, got %d", auditCount)
	}
}

func TestConcurrency_SaveAnswers_Vs_RecordViolation_NoLostViolations(t *testing.T) {
	srv := setupConcurrentFileTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	examID, qIDs := createPublishedExamForConcurrency(t, srv, teacherToken, 30, 2)
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))

	startCh := make(chan struct{})
	var (
		wg   sync.WaitGroup
		mu   sync.Mutex
		errs []string
	)

	// 2 violations (below threshold 3) + 10 concurrent saves: SaveAnswers must never clobber violation_count.
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-startCh
			w := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/violation", attemptID), studentToken, gin.H{"reason": "blur"})
			if w.Code != http.StatusOK {
				mu.Lock()
				errs = append(errs, fmt.Sprintf("violation: %d %s", w.Code, w.Body.String()))
				mu.Unlock()
			}
		}()
	}
	for i := 0; i < 10; i++ {
		wg.Add(1)
		idx := i
		go func() {
			defer wg.Done()
			<-startCh
			w := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attemptID), studentToken, gin.H{
				"question_id": qIDs[idx%2], "chosen_option": "A",
			})
			if w.Code != http.StatusOK {
				mu.Lock()
				errs = append(errs, fmt.Sprintf("save: %d %s", w.Code, w.Body.String()))
				mu.Unlock()
			}
		}()
	}

	close(startCh)
	wg.Wait()

	if len(errs) > 0 {
		t.Fatalf("unexpected errors: %v", errs)
	}

	var attempt models.ExamAttempt
	if err := testDB.First(&attempt, attemptID).Error; err != nil {
		t.Fatalf("load attempt: %v", err)
	}
	if attempt.ViolationCount != 2 || attempt.Status != "in_progress" {
		t.Fatalf("SaveAnswers clobbered violation_count or status: violations=%d status=%s",
			attempt.ViolationCount, attempt.Status)
	}
}

func TestConcurrency_StartExam_DoubleClickIdempotent(t *testing.T) {
	srv := setupConcurrentFileTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	examID, _ := createPublishedExamForConcurrency(t, srv, teacherToken, 30, 2)

	const numClicks = 10
	startCh := make(chan struct{})
	var (
		wg         sync.WaitGroup
		mu         sync.Mutex
		attemptIDs = map[uint]int{}
		errs       []string
	)

	for i := 0; i < numClicks; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-startCh
			w := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
			mu.Lock()
			defer mu.Unlock()
			if w.Code != http.StatusOK {
				errs = append(errs, fmt.Sprintf("%d %s", w.Code, w.Body.String()))
				return
			}
			body := parseJSON(t, w)
			id := uint(body["attempt"].(map[string]interface{})["id"].(float64))
			attemptIDs[id]++
		}()
	}

	close(startCh)
	wg.Wait()

	if len(errs) > 0 {
		t.Fatalf("concurrent StartExam failed with errors: %v", errs)
	}
	if len(attemptIDs) != 1 {
		t.Fatalf("expected all %d StartExam calls to return the same attempt ID, got %+v", numClicks, attemptIDs)
	}

	var count int64
	testDB.Model(&models.ExamAttempt{}).Where("exam_id = ?", examID).Count(&count)
	if count != 1 {
		t.Fatalf("expected exactly 1 attempt row in DB, got %d", count)
	}
}

func TestConcurrency_PublishExam_Vs_DeleteLastQuestion(t *testing.T) {
	srv := setupConcurrentFileTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")

	for round := 0; round < 5; round++ {
		now := time.Now()
		wExam := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
			"title":      fmt.Sprintf("Race Exam #%d", round),
			"duration":   30,
			"start_time": now.Add(-time.Minute),
			"end_time":   now.Add(time.Hour),
		})
		examID := uint(parseJSON(t, wExam)["exam"].(map[string]interface{})["id"].(float64))

		wQ := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
			"questions": []gin.H{{
				"prompt": "Only Question", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 1,
			}},
		})
		qID := uint(parseJSON(t, wQ)["questions"].([]interface{})[0].(map[string]interface{})["id"].(float64))

		startCh := make(chan struct{})
		var wg sync.WaitGroup
		var pubCode, delCode int

		wg.Add(2)
		go func() {
			defer wg.Done()
			<-startCh
			w := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)
			pubCode = w.Code
		}()
		go func() {
			defer wg.Done()
			<-startCh
			w := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/questions/%d", qID), teacherToken, nil)
			delCode = w.Code
		}()

		close(startCh)
		wg.Wait()

		if pubCode >= 500 || delCode >= 500 {
			t.Fatalf("round %d: server error pub=%d del=%d", round, pubCode, delCode)
		}

		var exam models.Exam
		var qCount int64
		testDB.First(&exam, examID)
		testDB.Model(&models.Question{}).Where("exam_id = ?", examID).Count(&qCount)

		// Invariant: an exam MUST NEVER be published with 0 questions.
		if exam.Status == "published" && qCount == 0 {
			t.Fatalf("round %d: INVARIANT VIOLATED — exam published with 0 questions! (pub=%d del=%d)", round, pubCode, delCode)
		}
		if exam.Status == "published" && delCode != http.StatusConflict {
			t.Fatalf("round %d: published exam should have rejected question delete with 409, got %d", round, delCode)
		}
		if exam.Status == "draft" && qCount == 0 && pubCode != http.StatusUnprocessableEntity {
			t.Fatalf("round %d: draft exam with 0 questions should have rejected publish with 422, got %d", round, pubCode)
		}
	}
}

func TestGracePeriod_AutoSubmitDoesNotCutoffInFlightSaveOrSubmit(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	examID, qIDs := createPublishedExamForConcurrency(t, srv, teacherToken, 1, 2)

	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))

	// Put attempt 2 seconds past its 1-minute deadline (INSIDE the 5-second SaveGracePeriod).
	testDB.Model(&models.ExamAttempt{}).Where("id = ?", attemptID).
		Update("started_at", time.Now().Add(-62*time.Second))

	examRepo := repository.NewExamRepository(testDB)
	classRepo := repository.NewClassroomRepository(testDB)
	userRepo := repository.NewUserRepository(testDB)
	takingSvc := service.NewExamTakingService(examRepo, classRepo, userRepo, config.ExamConfig{
		SaveGracePeriod: 5 * time.Second,
		MaxViolations:   3,
		AppealWindow:    14 * 24 * time.Hour,
	})

	// Background worker must NOT prematurely auto-submit during the grace window.
	if err := takingSvc.AutoSubmitExpiredAttempts(context.Background()); err != nil {
		t.Fatalf("AutoSubmitExpiredAttempts: %v", err)
	}
	var attempt models.ExamAttempt
	testDB.First(&attempt, attemptID)
	if attempt.Status != "in_progress" {
		t.Fatalf("worker prematurely auto-submitted during grace period: status=%s", attempt.Status)
	}

	// Student's in-flight SaveAnswers & final SubmitExam within grace period succeed cleanly.
	wSave := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attemptID), studentToken, gin.H{
		"question_id": qIDs[0], "chosen_option": "A",
	})
	if wSave.Code != http.StatusOK {
		t.Fatalf("save within grace period: want 200, got %d (%s)", wSave.Code, wSave.Body.String())
	}

	wSubmit := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, gin.H{
		"answers": []gin.H{{"question_id": qIDs[1], "chosen_option": "A"}},
	})
	if wSubmit.Code != http.StatusOK {
		t.Fatalf("submit within grace period: want 200, got %d (%s)", wSubmit.Code, wSubmit.Body.String())
	}

	testDB.First(&attempt, attemptID)
	if attempt.Status != "completed" || attempt.Score != 4.0 {
		t.Fatalf("expected completed attempt with score 4.0 (both Q1 and Q2 graded), got status=%s score=%v", attempt.Status, attempt.Score)
	}

	// Now create a second exam & attempt that IS past deadline + SaveGracePeriod (10s past deadline).
	exam2ID, _ := createPublishedExamForConcurrency(t, srv, teacherToken, 1, 1)
	wStart2 := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", exam2ID), studentToken, gin.H{"confirmed": true})
	attempt2ID := uint(parseJSON(t, wStart2)["attempt"].(map[string]interface{})["id"].(float64))
	testDB.Model(&models.ExamAttempt{}).Where("id = ?", attempt2ID).
		Update("started_at", time.Now().Add(-70*time.Second))

	if err := takingSvc.AutoSubmitExpiredAttempts(context.Background()); err != nil {
		t.Fatalf("AutoSubmitExpiredAttempts after grace: %v", err)
	}
	var attempt2 models.ExamAttempt
	testDB.First(&attempt2, attempt2ID)
	if attempt2.Status != "completed" {
		t.Fatalf("expected worker to auto-submit after grace period, got status=%s", attempt2.Status)
	}
}

func TestConcurrency_AppealStatusTransitions_Atomic(t *testing.T) {
	srv := setupConcurrentFileTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	examID, _ := createPublishedExamForConcurrency(t, srv, teacherToken, 30, 1)
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	attID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attID), studentToken, gin.H{})
	testDB.Model(&models.Exam{}).Where("id = ?", examID).Update("end_time", time.Now().Add(-time.Minute))

	wAppeal := do(t, srv, "POST", "/api/student/appeals", studentToken, gin.H{
		"submission_id": attID, "title": "Concurrent Appeal", "content": "Testing concurrent appeal state transitions.",
	})
	appealID := uint(parseJSON(t, wAppeal)["appeal"].(map[string]interface{})["id"].(float64))

	startCh := make(chan struct{})
	var (
		wg           sync.WaitGroup
		mu           sync.Mutex
		terminalWins int
		serverErrors []string
	)
	actions := []struct {
		path     string
		body     gin.H
		terminal bool
	}{
		{fmt.Sprintf("/api/teacher/appeals/%d/resolve", appealID), gin.H{"response": "Resolved"}, true},
		{fmt.Sprintf("/api/teacher/appeals/%d/reject", appealID), gin.H{"response": "Rejected"}, true},
		{fmt.Sprintf("/api/teacher/appeals/%d/reply", appealID), gin.H{"response": "Reply 1"}, false},
		{fmt.Sprintf("/api/teacher/appeals/%d/reply", appealID), gin.H{"response": "Reply 2"}, false},
	}

	for _, act := range actions {
		wg.Add(1)
		a := act
		go func() {
			defer wg.Done()
			<-startCh
			w := do(t, srv, "PATCH", a.path, teacherToken, a.body)
			mu.Lock()
			defer mu.Unlock()
			if w.Code >= 500 {
				serverErrors = append(serverErrors, fmt.Sprintf("%s -> %d %s", a.path, w.Code, w.Body.String()))
			}
			if a.terminal && w.Code == http.StatusOK {
				terminalWins++
			}
		}()
	}

	close(startCh)
	wg.Wait()

	if len(serverErrors) > 0 {
		t.Fatalf("unexpected 5xx during concurrent appeal updates: %v", serverErrors)
	}
	if terminalWins != 1 {
		t.Fatalf("expected exactly 1 terminal appeal transition (resolve OR reject) to win, got %d", terminalWins)
	}
	var finalAppeal models.Appeal
	testDB.First(&finalAppeal, appealID)
	if finalAppeal.Status != models.AppealStatusResolved && finalAppeal.Status != models.AppealStatusRejected {
		t.Fatalf("P1-6 regression: closed appeal was overwritten back to status=%s", finalAppeal.Status)
	}
}

func TestConcurrency_ResetAttempt_And_UpdateScore_Atomic(t *testing.T) {
	srv := setupConcurrentFileTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	examID, _ := createPublishedExamForConcurrency(t, srv, teacherToken, 30, 1)
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	attID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attID), studentToken, gin.H{})

	// Concurrent UpdateAttemptScore writes atomic audit logs with 0 server errors.
	startScore := make(chan struct{})
	var wgScore sync.WaitGroup
	var mu sync.Mutex
	var scoreErrs []string
	for i := 1; i <= 4; i++ {
		wgScore.Add(1)
		sc := float64(i) * 0.5
		go func() {
			defer wgScore.Done()
			<-startScore
			w := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/attempts/%d/score", attID), teacherToken, gin.H{
				"score": sc, "teacher_note": fmt.Sprintf("Score %.0f", sc),
			})
			if w.Code != http.StatusOK {
				mu.Lock()
				scoreErrs = append(scoreErrs, fmt.Sprintf("%d %s", w.Code, w.Body.String()))
				mu.Unlock()
			}
		}()
	}
	close(startScore)
	wgScore.Wait()
	if len(scoreErrs) > 0 {
		t.Fatalf("concurrent UpdateAttemptScore errors: %v", scoreErrs)
	}
	var scoreAuditCount int64
	testDB.Model(&models.AuditLog{}).Where("action = ? AND target_id = ?", "UPDATE_SCORE", attID).Count(&scoreAuditCount)
	if scoreAuditCount != 4 {
		t.Fatalf("expected 4 UPDATE_SCORE audit logs, got %d", scoreAuditCount)
	}

	// Concurrent ResetAttempt: exactly 1 succeeds (200), others get 404, exactly 1 RESET_ATTEMPT audit log.
	const resetReqs = 5
	startReset := make(chan struct{})
	var wgReset sync.WaitGroup
	var okCount, notFoundCount int
	var resetErrs []string
	for i := 0; i < resetReqs; i++ {
		wgReset.Add(1)
		go func() {
			defer wgReset.Done()
			<-startReset
			w := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/attempts/%d", attID), teacherToken, nil)
			mu.Lock()
			defer mu.Unlock()
			switch w.Code {
			case http.StatusOK:
				okCount++
			case http.StatusNotFound:
				notFoundCount++
			default:
				resetErrs = append(resetErrs, fmt.Sprintf("%d %s", w.Code, w.Body.String()))
			}
		}()
	}
	close(startReset)
	wgReset.Wait()

	if len(resetErrs) > 0 {
		t.Fatalf("unexpected ResetAttempt errors: %v", resetErrs)
	}
	if okCount != 1 || notFoundCount != resetReqs-1 {
		t.Fatalf("P1-8 regression: expected 1x200 and %dx404 on concurrent ResetAttempt, got ok=%d notFound=%d", resetReqs-1, okCount, notFoundCount)
	}
	var resetAuditCount int64
	testDB.Model(&models.AuditLog{}).Where("action = ? AND target_id = ?", "RESET_ATTEMPT", attID).Count(&resetAuditCount)
	if resetAuditCount != 1 {
		t.Fatalf("expected exactly 1 RESET_ATTEMPT audit log, got %d", resetAuditCount)
	}
}

func TestConcurrency_PublishExam_Vs_DeleteClassroom_Rule6A(t *testing.T) {
	srv := setupConcurrentFileTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")

	for round := 0; round < 5; round++ {
		now := time.Now()
		wCls := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{"name": fmt.Sprintf("Race Class %d", round)})
		clsID := uint(parseJSON(t, wCls)["class"].(map[string]interface{})["id"].(float64))

		wExam := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
			"title": fmt.Sprintf("Class Race Exam %d", round), "duration": 30, "classroom_id": clsID,
			"start_time": now.Add(-time.Minute), "end_time": now.Add(time.Hour),
		})
		examID := uint(parseJSON(t, wExam)["exam"].(map[string]interface{})["id"].(float64))
		do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
			"questions": []gin.H{{"prompt": "Q?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 1}},
		})

		startCh := make(chan struct{})
		var wg sync.WaitGroup
		var pubCode, delCode int
		wg.Add(2)
		go func() {
			defer wg.Done()
			<-startCh
			pubCode = do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil).Code
		}()
		go func() {
			defer wg.Done()
			<-startCh
			delCode = do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/classes/%d", clsID), teacherToken, nil).Code
		}()
		close(startCh)
		wg.Wait()

		if pubCode >= 500 || delCode >= 500 {
			t.Fatalf("round %d: 5xx error pub=%d del=%d", round, pubCode, delCode)
		}

		var exam models.Exam
		testDB.First(&exam, examID)
		var clsCount int64
		testDB.Model(&models.Classroom{}).Where("id = ?", clsID).Count(&clsCount)

		// Invariant (Rule 6A / P1-7): a published exam must NEVER remain pointing to a deleted classroom.
		if exam.Status == "published" && exam.ClassroomID != nil && *exam.ClassroomID == clsID && clsCount == 0 {
			t.Fatalf("round %d: Rule 6A violated — published exam points to deleted classroom (pub=%d del=%d)", round, pubCode, delCode)
		}
	}
}

func TestAutoSubmitAndAvailableExams_SingleQueryAndUserScoped(t *testing.T) {
	srv := setupConcurrentFileTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentAToken := loginUser(t, srv, "student@test.com", "123456")

	// Register a second student (Student B)
	wReg := do(t, srv, "POST", "/api/auth/register", "", gin.H{
		"email":     "studentb_autosubmit@test.com",
		"password":  "123456",
		"full_name": "Student B",
	})
	if wReg.Code != http.StatusCreated {
		t.Fatalf("register student B: want 201, got %d (%s)", wReg.Code, wReg.Body.String())
	}
	studentBToken := loginUser(t, srv, "studentb_autosubmit@test.com", "123456")

	exam1ID, q1IDs := createPublishedExamForConcurrency(t, srv, teacherToken, 1, 1)
	exam2ID, _ := createPublishedExamForConcurrency(t, srv, teacherToken, 30, 1)

	// Student A starts exam 1 (will expire) and exam 2 (active, unexpired)
	wA1 := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", exam1ID), studentAToken, gin.H{"confirmed": true})
	attA1ID := uint(parseJSON(t, wA1)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attA1ID), studentAToken, gin.H{
		"question_id": q1IDs[0], "chosen_option": "A",
	})

	wA2 := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", exam2ID), studentAToken, gin.H{"confirmed": true})
	attA2ID := uint(parseJSON(t, wA2)["attempt"].(map[string]interface{})["id"].(float64))

	// Student B starts exam 1 (will also expire)
	wB1 := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", exam1ID), studentBToken, gin.H{"confirmed": true})
	attB1ID := uint(parseJSON(t, wB1)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attB1ID), studentBToken, gin.H{
		"question_id": q1IDs[0], "chosen_option": "A",
	})

	// Age both exam1 attempts well past 1-min duration + 5s grace period
	expiredStart := time.Now().Add(-90 * time.Second)
	testDB.Model(&models.ExamAttempt{}).Where("id IN ?", []uint{attA1ID, attB1ID}).Update("started_at", expiredStart)

	// Verify single-JOIN deadline query returns all 3 in-progress rows with valid timestamps
	examRepo := repository.NewExamRepository(testDB)
	rows, err := examRepo.FindInProgressAttemptDeadlines(context.Background())
	if err != nil {
		t.Fatalf("FindInProgressAttemptDeadlines: %v", err)
	}
	if len(rows) != 3 {
		t.Fatalf("expected 3 in-progress deadline rows, got %d", len(rows))
	}
	for _, r := range rows {
		if r.StartedAt.IsZero() || r.ExamEndTime.IsZero() || r.ExamDuration <= 0 {
			t.Fatalf("invalid scanned deadline row: %+v", r)
		}
	}

	// 1. Student A calls GET /api/student/exams/available:
	//    must auto-submit ONLY Student A's expired attempt (attA1), leaving attA2 AND Student B's attB1 untouched.
	wAvail := do(t, srv, "GET", "/api/student/exams/available", studentAToken, nil)
	if wAvail.Code != http.StatusOK {
		t.Fatalf("GET available exams: want 200, got %d (%s)", wAvail.Code, wAvail.Body.String())
	}

	var attA1, attA2, attB1 models.ExamAttempt
	testDB.First(&attA1, attA1ID)
	testDB.First(&attA2, attA2ID)
	testDB.First(&attB1, attB1ID)

	if attA1.Status != "completed" || attA1.Score != 2.0 {
		t.Fatalf("expected Student A expired attempt auto-graded (completed, score=2.0), got status=%s score=%v", attA1.Status, attA1.Score)
	}
	if attA2.Status != "in_progress" {
		t.Fatalf("expected Student A active attempt to stay in_progress, got %s", attA2.Status)
	}
	if attB1.Status != "in_progress" {
		t.Fatalf("GetAvailableExams for Student A must NOT touch Student B's attempt, got status=%s", attB1.Status)
	}

	// 2. Background worker AutoSubmitExpiredAttempts grades Student B's expired attempt via single JOIN query
	//    while leaving Student A's unexpired attempt in_progress.
	classRepo := repository.NewClassroomRepository(testDB)
	userRepo := repository.NewUserRepository(testDB)
	takingSvc := service.NewExamTakingService(examRepo, classRepo, userRepo, config.ExamConfig{
		SaveGracePeriod: 5 * time.Second,
		MaxViolations:   3,
		AppealWindow:    14 * 24 * time.Hour,
	})
	if err := takingSvc.AutoSubmitExpiredAttempts(context.Background()); err != nil {
		t.Fatalf("AutoSubmitExpiredAttempts: %v", err)
	}

	testDB.First(&attA2, attA2ID)
	testDB.First(&attB1, attB1ID)
	if attB1.Status != "completed" || attB1.Score != 2.0 {
		t.Fatalf("expected worker to auto-grade Student B attempt (completed, score=2.0), got status=%s score=%v", attB1.Status, attB1.Score)
	}
	if attA2.Status != "in_progress" {
		t.Fatalf("expected unexpired attempt attA2 to remain in_progress, got %s", attA2.Status)
	}
}
