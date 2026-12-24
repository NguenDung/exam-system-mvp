package main

import (
	"bytes"
	"context"
	"database/sql"
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"exam-system-mvp/config"
	applogger "exam-system-mvp/logger"
	"exam-system-mvp/middleware"
	"exam-system-mvp/models"
	"exam-system-mvp/server"
	"exam-system-mvp/utils"

	"github.com/gin-gonic/gin"
	"github.com/mattn/go-sqlite3"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

// SQLite returns expression results (such as COALESCE(e.published_at, ...))
// with an empty decltype, causing go-sqlite3 to yield raw strings instead of
// time.Time. This driver wrapper detects timestamp/datetime columns by name
// and parses them so that sql.Scan into *time.Time succeeds seamlessly in tests.

func init() {
	sql.Register("sqlite3_test", &testDriver{parent: &sqlite3.SQLiteDriver{}})
}

type testDriver struct {
	parent driver.Driver
}

func (d *testDriver) Open(name string) (driver.Conn, error) {
	conn, err := d.parent.Open(name)
	if err != nil {
		return nil, err
	}
	return &testConn{Conn: conn}, nil
}

type testConn struct {
	driver.Conn
}

func (c *testConn) PrepareContext(ctx context.Context, query string) (driver.Stmt, error) {
	if pc, ok := c.Conn.(driver.ConnPrepareContext); ok {
		stmt, err := pc.PrepareContext(ctx, query)
		if err != nil {
			return nil, err
		}
		return &testStmt{Stmt: stmt}, nil
	}
	stmt, err := c.Conn.Prepare(query)
	if err != nil {
		return nil, err
	}
	return &testStmt{Stmt: stmt}, nil
}

func (c *testConn) Prepare(query string) (driver.Stmt, error) {
	return c.PrepareContext(context.Background(), query)
}

func (c *testConn) Exec(query string, args []driver.Value) (driver.Result, error) {
	if e, ok := c.Conn.(driver.Execer); ok {
		return e.Exec(query, args)
	}
	return nil, driver.ErrSkip
}

func (c *testConn) ExecContext(ctx context.Context, query string, args []driver.NamedValue) (driver.Result, error) {
	if ec, ok := c.Conn.(driver.ExecerContext); ok {
		return ec.ExecContext(ctx, query, args)
	}
	dargs := make([]driver.Value, len(args))
	for i, a := range args {
		dargs[i] = a.Value
	}
	return c.Exec(query, dargs)
}

func (c *testConn) Query(query string, args []driver.Value) (driver.Rows, error) {
	if q, ok := c.Conn.(driver.Queryer); ok {
		rows, err := q.Query(query, args)
		if err != nil {
			return nil, err
		}
		return &testRows{Rows: rows, cols: rows.Columns()}, nil
	}
	return nil, driver.ErrSkip
}

func (c *testConn) QueryContext(ctx context.Context, query string, args []driver.NamedValue) (driver.Rows, error) {
	if qc, ok := c.Conn.(driver.QueryerContext); ok {
		rows, err := qc.QueryContext(ctx, query, args)
		if err != nil {
			return nil, err
		}
		return &testRows{Rows: rows, cols: rows.Columns()}, nil
	}
	dargs := make([]driver.Value, len(args))
	for i, a := range args {
		dargs[i] = a.Value
	}
	return c.Query(query, dargs)
}

func (c *testConn) BeginTx(ctx context.Context, opts driver.TxOptions) (driver.Tx, error) {
	if bt, ok := c.Conn.(driver.ConnBeginTx); ok {
		return bt.BeginTx(ctx, opts)
	}
	return c.Conn.Begin()
}

func (c *testConn) Ping(ctx context.Context) error {
	if p, ok := c.Conn.(driver.Pinger); ok {
		return p.Ping(ctx)
	}
	return nil
}

type testStmt struct {
	driver.Stmt
}

func (s *testStmt) ExecContext(ctx context.Context, args []driver.NamedValue) (driver.Result, error) {
	if ec, ok := s.Stmt.(driver.StmtExecContext); ok {
		return ec.ExecContext(ctx, args)
	}
	dargs := make([]driver.Value, len(args))
	for i, a := range args {
		dargs[i] = a.Value
	}
	return s.Stmt.Exec(dargs)
}

func (s *testStmt) QueryContext(ctx context.Context, args []driver.NamedValue) (driver.Rows, error) {
	if qc, ok := s.Stmt.(driver.StmtQueryContext); ok {
		rows, err := qc.QueryContext(ctx, args)
		if err != nil {
			return nil, err
		}
		return &testRows{Rows: rows, cols: rows.Columns()}, nil
	}
	dargs := make([]driver.Value, len(args))
	for i, a := range args {
		dargs[i] = a.Value
	}
	rows, err := s.Stmt.Query(dargs)
	if err != nil {
		return nil, err
	}
	return &testRows{Rows: rows, cols: rows.Columns()}, nil
}

type testRows struct {
	driver.Rows
	cols []string
}

func (r *testRows) Next(dest []driver.Value) error {
	err := r.Rows.Next(dest)
	if err != nil {
		return err
	}
	for i, col := range r.cols {
		if strings.HasSuffix(col, "_at") || strings.HasSuffix(col, "_time") {
			if s, ok := dest[i].(string); ok {
				for _, format := range []string{
					time.RFC3339Nano,
					time.RFC3339,
					"2006-01-02 15:04:05.999999999-07:00",
					"2006-01-02 15:04:05.999999999",
					"2006-01-02 15:04:05-07:00",
					"2006-01-02 15:04:05",
					"2006-01-02T15:04:05",
				} {
					if t, parseErr := time.Parse(format, s); parseErr == nil {
						dest[i] = t
						break
					}
				}
			}
		}
	}
	return nil
}

const testJWTSecret = "test_secret_key_2026"

// testDB holds the in-memory SQLite handle for the currently running test.
var testDB *gorm.DB

func setupTestServer(t *testing.T) *gin.Engine {
	t.Helper()

	slog.SetDefault(applogger.NewFromWriter("error", "json", io.Discard))

	// Use a unique SQLite file per test run (in-process, auto-cleaned)
	dbPath := fmt.Sprintf("file:test_%d?mode=memory&cache=shared&_foreign_keys=on&_busy_timeout=5000&_txlock=immediate", time.Now().UnixNano())
	db, err := gorm.Open(sqlite.Dialector{DriverName: "sqlite3_test", DSN: dbPath}, &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		t.Fatalf("failed to open test DB: %v", err)
	}

	testDB = db
	if sqlDB, sqlErr := db.DB(); sqlErr == nil {
		// In-memory SQLite with cache=shared returns SQLITE_LOCKED (ignoring busy_timeout)
		// across multiple connections; limit pool to 1 connection for shared-cache memory DBs.
		sqlDB.SetMaxOpenConns(1)
		t.Cleanup(func() { _ = sqlDB.Close() })
	}
	t.Setenv("JWT_SECRET", testJWTSecret)
	cfg := config.LoadFromEnv()
	config.EnableSQLitePragmas(db, cfg.Database.BusyTimeoutMs)

	// Migrate schema
	if err := db.AutoMigrate(
		&models.User{},
		&models.Classroom{},
		&models.ClassroomMember{},
		&models.ClassAnnouncement{},
		&models.Exam{},
		&models.Question{},
		&models.QuestionBankItem{},
		&models.ExamAttempt{},
		&models.AttemptAnswer{},
		&models.Appeal{},
		&models.AuditLog{},
		&models.Notification{},
		&models.UploadedFile{},
	); err != nil {
		t.Fatalf("AutoMigrate failed: %v", err)
	}

	// SQLite unique index for (exam_id, user_id), (attempt_id, question_id), (classroom_id, student_id), and (submission_id)
	db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_ea_exam_user ON exam_attempts(exam_id, user_id)`)
	db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_aa_attempt_question ON attempt_answers(attempt_id, question_id)`)
	db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_classroom_members_class_student ON classroom_members(classroom_id, student_id)`)
	db.Exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_appeals_submission_unique ON appeals(submission_id)`)
	db.Exec(`CREATE INDEX IF NOT EXISTS idx_exam_attempts_status_started_at ON exam_attempts(status, started_at)`)
	db.Exec(`CREATE INDEX IF NOT EXISTS idx_exam_attempts_user_status ON exam_attempts(user_id, status)`)
	db.Exec(`CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created ON notifications(user_id, is_read, created_at)`)
	db.Exec(`CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC, id DESC)`)
	db.Exec(`CREATE INDEX IF NOT EXISTS idx_exams_status_classroom_start ON exams(status, classroom_id, start_time)`)
	db.Exec(`CREATE INDEX IF NOT EXISTS idx_audit_logs_created_id ON audit_logs(created_at DESC, id DESC)`)
	db.Exec(`CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created_id ON audit_logs(actor_id, created_at DESC, id DESC)`)

	models.SeedData(db)

	gin.SetMode(gin.TestMode)
	srv := server.New(cfg, db)
	return srv.Engine()
}

// do sends an HTTP request to the test server and returns the response.
func do(t *testing.T, srv *gin.Engine, method, path, token string, body interface{}) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		if err := json.NewEncoder(&buf).Encode(body); err != nil {
			t.Fatalf("encode body: %v", err)
		}
	}
	req := httptest.NewRequest(method, path, &buf)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	srv.ServeHTTP(w, req)
	return w
}

// parseJSON parses the response body into a map.
func parseJSON(t *testing.T, w *httptest.ResponseRecorder) map[string]interface{} {
	t.Helper()
	var m map[string]interface{}
	if err := json.Unmarshal(w.Body.Bytes(), &m); err != nil {
		t.Fatalf("parseJSON failed (status=%d body=%s): %v", w.Code, w.Body.String(), err)
	}
	return m
}

// mustString extracts a nested string by dot-path from map.
func getString(m map[string]interface{}, keys ...string) string {
	var cur interface{} = m
	for _, k := range keys {
		sub, ok := cur.(map[string]interface{})
		if !ok {
			return ""
		}
		cur = sub[k]
	}
	s, _ := cur.(string)
	return s
}

func getFloat(m map[string]interface{}, keys ...string) float64 {
	var cur interface{} = m
	for _, k := range keys {
		sub, ok := cur.(map[string]interface{})
		if !ok {
			return 0
		}
		cur = sub[k]
	}
	f, _ := cur.(float64)
	return f
}

func getUint(m map[string]interface{}, keys ...string) uint {
	return uint(getFloat(m, keys...))
}

// TestMVP_FullFlow runs all 6 use-cases sequentially in a single test to share
// state (tokens, IDs) across the flow.
func TestMVP_FullFlow(t *testing.T) {
	srv := setupTestServer(t)

	var teacherToken, studentToken, examCode string
	var examID, q1ID, q2ID, attemptID float64

	// UC01: Register & Login

	t.Run("UC01_Register_Student", func(t *testing.T) {
		w := do(t, srv, "POST", "/api/auth/register", "", map[string]interface{}{
			"full_name": "Học Sinh Test",
			"email":     "student_test@exam.local",
			"password":  "123456",
		})
		if w.Code != http.StatusCreated {
			t.Fatalf("register student: want 201, got %d — %s", w.Code, w.Body)
		}
		body := parseJSON(t, w)
		if getString(body, "user", "role") != "student" {
			t.Errorf("expected role=student, got %q", getString(body, "user", "role"))
		}
	})

	t.Run("UC01_Register_Duplicate_Email_Should_Fail", func(t *testing.T) {
		w := do(t, srv, "POST", "/api/auth/register", "", map[string]interface{}{
			"full_name": "Học Sinh Test",
			"email":     "student_test@exam.local",
			"password":  "123456",
		})
		if w.Code != http.StatusConflict {
			t.Fatalf("want 409 conflict, got %d", w.Code)
		}
	})

	t.Run("UC01_Verify_Seeded_Accounts", func(t *testing.T) {
		users := []struct {
			email string
			role  string
		}{
			{email: "teacher@test.com", role: models.RoleTeacher},
			{email: "student@test.com", role: models.RoleStudent},
		}
		for _, expected := range users {
			var user models.User
			if err := testDB.Where("email = ?", expected.email).First(&user).Error; err != nil {
				t.Fatalf("seeded user %q not found: %v", expected.email, err)
			}
			if user.Role != expected.role {
				t.Errorf("user %q: expected role=%s, got %s", expected.email, expected.role, user.Role)
			}
		}
	})

	t.Run("UC01_Login_Teacher", func(t *testing.T) {
		w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
			"email":    "teacher@test.com",
			"password": "123456",
		})
		if w.Code != http.StatusOK {
			t.Fatalf("login teacher: want 200, got %d — %s", w.Code, w.Body)
		}
		body := parseJSON(t, w)
		teacherToken = getString(body, "token")
		if teacherToken == "" {
			t.Fatal("teacher token is empty")
		}
		if getString(body, "user", "role") != "teacher" {
			t.Errorf("expected role=teacher, got %s", getString(body, "user", "role"))
		}
	})

	t.Run("UC01_Login_Student", func(t *testing.T) {
		w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
			"email":    "student_test@exam.local",
			"password": "123456",
		})
		if w.Code != http.StatusOK {
			t.Fatalf("login student: want 200, got %d — %s", w.Code, w.Body)
		}
		body := parseJSON(t, w)
		studentToken = getString(body, "token")
		if studentToken == "" {
			t.Fatal("student token is empty")
		}
	})

	t.Run("UC01_Login_Wrong_Password_Should_Fail", func(t *testing.T) {
		w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
			"email":    "teacher@test.com",
			"password": "wrongpass",
		})
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("want 401, got %d", w.Code)
		}
	})

	// UC02: Teacher creates exam, adds questions, publishes

	t.Run("UC02_Create_Exam", func(t *testing.T) {
		now := time.Now()
		w := do(t, srv, "POST", "/api/teacher/exams", teacherToken, map[string]interface{}{
			"title":      "Kiểm tra Go Integration Test",
			"duration":   30,
			"start_time": now.Add(-1 * time.Hour).Format(time.RFC3339),
			"end_time":   now.Add(7 * 24 * time.Hour).Format(time.RFC3339),
		})
		if w.Code != http.StatusCreated {
			t.Fatalf("create exam: want 201, got %d — %s", w.Code, w.Body)
		}
		body := parseJSON(t, w)
		exam, _ := body["exam"].(map[string]interface{})
		examID = exam["id"].(float64)
		if examID == 0 {
			t.Fatal("exam ID is 0")
		}
		if exam["status"] != "draft" {
			t.Errorf("expected status=draft, got %v", exam["status"])
		}
		examCode, _ = exam["exam_code"].(string)
		if examCode == "" {
			t.Error("exam_code should not be empty")
		}
	})

	t.Run("UC02_Add_Questions", func(t *testing.T) {
		url := fmt.Sprintf("/api/teacher/exams/%.0f/questions", examID)
		w := do(t, srv, "POST", url, teacherToken, map[string]interface{}{
			"questions": []map[string]interface{}{
				{
					"prompt":         "HTTP là viết tắt của gì?",
					"option_a":       "HyperText Transfer Protocol",
					"option_b":       "High Transfer Text Protocol",
					"option_c":       "HyperText Transmission Protocol",
					"option_d":       "High Text Transfer Protocol",
					"correct_option": "A",
					"points":         1.0,
				},
				{
					"prompt":         "Ngôn ngữ lập trình nào được dùng viết backend này?",
					"option_a":       "Python",
					"option_b":       "JavaScript",
					"option_c":       "Go",
					"option_d":       "Java",
					"correct_option": "C",
					"points":         2.0,
				},
			},
		})
		if w.Code != http.StatusCreated {
			t.Fatalf("add questions: want 201, got %d — %s", w.Code, w.Body)
		}
		body := parseJSON(t, w)
		qs, _ := body["questions"].([]interface{})
		if len(qs) != 2 {
			t.Fatalf("expected 2 questions, got %d", len(qs))
		}
		q1, _ := qs[0].(map[string]interface{})
		q2, _ := qs[1].(map[string]interface{})
		q1ID = q1["id"].(float64)
		q2ID = q2["id"].(float64)
	})

	t.Run("UC02_Publish_Exam", func(t *testing.T) {
		url := fmt.Sprintf("/api/teacher/exams/%.0f/publish", examID)
		w := do(t, srv, "PATCH", url, teacherToken, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("publish: want 200, got %d — %s", w.Code, w.Body)
		}
	})

	t.Run("UC02_Cannot_Add_Questions_After_Publish", func(t *testing.T) {
		url := fmt.Sprintf("/api/teacher/exams/%.0f/questions", examID)
		w := do(t, srv, "POST", url, teacherToken, map[string]interface{}{
			"questions": []map[string]interface{}{
				{
					"prompt":   "Extra question",
					"option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D",
					"correct_option": "A",
				},
			},
		})
		if w.Code != http.StatusConflict {
			t.Fatalf("should reject adding question to published exam: want 409, got %d — %s", w.Code, w.Body)
		}
	})

	t.Run("UC02_Student_Cannot_Access_Teacher_API", func(t *testing.T) {
		w := do(t, srv, "GET", "/api/teacher/exams", studentToken, nil)
		if w.Code != http.StatusForbidden {
			t.Fatalf("want 403 for student accessing teacher API, got %d", w.Code)
		}
	})

	t.Run("UC02_Teacher_Cannot_Access_Student_API", func(t *testing.T) {
		w := do(t, srv, "GET", "/api/student/attempts", teacherToken, nil)
		if w.Code != http.StatusForbidden {
			t.Fatalf("want 403 for teacher accessing student API, got %d", w.Code)
		}
	})

	t.Run("UC02_Unauthenticated_Cannot_Access", func(t *testing.T) {
		w := do(t, srv, "GET", "/api/teacher/exams", "", nil)
		if w.Code != http.StatusUnauthorized {
			t.Fatalf("want 401 for unauthenticated, got %d", w.Code)
		}
	})

	// UC03: Student looks up exam by code

	t.Run("UC03_Lookup_Exam_By_Code", func(t *testing.T) {
		// Student looks up created exam by code
		w2 := do(t, srv, "GET", "/api/student/exams/lookup?code="+examCode, studentToken, nil)
		if w2.Code != http.StatusOK {
			t.Fatalf("lookup: want 200, got %d — %s", w2.Code, w2.Body)
		}
		body2 := parseJSON(t, w2)
		if body2["exam_status"] != "open" {
			t.Errorf("expected exam_status=open, got %v", body2["exam_status"])
		}
		if body2["attempt_status"] != "not_attempted" {
			t.Errorf("expected attempt_status=not_attempted, got %v", body2["attempt_status"])
		}
	})

	t.Run("UC03_Lookup_Invalid_Code", func(t *testing.T) {
		w := do(t, srv, "GET", "/api/student/exams/lookup?code=INVALID99", studentToken, nil)
		if w.Code != http.StatusNotFound {
			t.Fatalf("want 404, got %d", w.Code)
		}
	})

	// UC04: Student starts exam, saves answer, resumes

	t.Run("UC04_Start_Exam", func(t *testing.T) {
		url := fmt.Sprintf("/api/student/exams/%.0f/start", examID)
		w := do(t, srv, "POST", url, studentToken, map[string]bool{"confirmed": true})
		if w.Code != http.StatusOK {
			t.Fatalf("start exam: want 200, got %d — %s", w.Code, w.Body)
		}
		body := parseJSON(t, w)

		// Store attempt ID
		attemptMap, _ := body["attempt"].(map[string]interface{})
		attemptID = attemptMap["id"].(float64)
		if attemptID == 0 {
			t.Fatal("attempt ID is 0")
		}

		// Verify remaining_seconds is reasonable
		remaining := body["remaining_seconds"].(float64)
		if remaining <= 0 || remaining > 1800 { // 30 min = 1800s
			t.Errorf("remaining_seconds out of range: %v", remaining)
		}

		// CRITICAL: questions must NOT contain correct_option
		questions, _ := body["questions"].([]interface{})
		if len(questions) != 2 {
			t.Fatalf("expected 2 questions, got %d", len(questions))
		}
		for i, qRaw := range questions {
			q, _ := qRaw.(map[string]interface{})
			if _, hasCorrect := q["correct_option"]; hasCorrect {
				t.Errorf("question[%d] LEAKS correct_option — security violation!", i)
			}
		}
	})

	t.Run("UC04_Save_Answer_Q1", func(t *testing.T) {
		url := fmt.Sprintf("/api/student/attempts/%.0f/save", attemptID)
		w := do(t, srv, "POST", url, studentToken, map[string]interface{}{
			"question_id":   int(q1ID),
			"chosen_option": "A", // correct for Q1
		})
		if w.Code != http.StatusOK {
			t.Fatalf("save answer: want 200, got %d — %s", w.Code, w.Body)
		}
	})

	t.Run("UC04_Resume_Exam_Restores_Answers", func(t *testing.T) {
		url := fmt.Sprintf("/api/student/exams/%.0f/start", examID)
		w := do(t, srv, "POST", url, studentToken, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("resume: want 200, got %d — %s", w.Code, w.Body)
		}
		body := parseJSON(t, w)

		// remaining_seconds should still be > 0
		remaining := body["remaining_seconds"].(float64)
		if remaining <= 0 {
			t.Error("remaining_seconds should be > 0 on resume")
		}

		// saved_answers should contain q1 answer
		savedAnswers, _ := body["saved_answers"].([]interface{})
		if len(savedAnswers) == 0 {
			t.Fatal("saved_answers should not be empty after saving Q1")
		}
		found := false
		for _, aRaw := range savedAnswers {
			a, _ := aRaw.(map[string]interface{})
			qid := a["question_id"].(float64)
			opt, _ := a["chosen_option"].(string)
			if qid == q1ID && opt == "A" {
				found = true
			}
		}
		if !found {
			t.Errorf("Q1 answer 'A' not found in saved_answers: %v", savedAnswers)
		}
	})

	// UC05: Submit and auto-grade

	t.Run("UC05_Submit_With_Answers", func(t *testing.T) {
		url := fmt.Sprintf("/api/student/attempts/%.0f/submit", attemptID)
		// Q1: A (correct, 1pt), Q2: A (wrong, correct=C, 0pt)
		w := do(t, srv, "POST", url, studentToken, map[string]interface{}{
			"answers": []map[string]interface{}{
				{"question_id": int(q1ID), "chosen_option": "A"},
				{"question_id": int(q2ID), "chosen_option": "A"}, // intentionally wrong
			},
		})
		if w.Code != http.StatusOK {
			t.Fatalf("submit: want 200, got %d — %s", w.Code, w.Body)
		}
		body := parseJSON(t, w)
		attempt, _ := body["attempt"].(map[string]interface{})

		if attempt["status"] != "completed" {
			t.Errorf("expected status=completed, got %v", attempt["status"])
		}
		score := attempt["score"].(float64)
		if score != 1.0 {
			t.Errorf("expected score=1.0 (only Q1 correct), got %.2f", score)
		}
		correctCount := attempt["correct_count"].(float64)
		if correctCount != 1 {
			t.Errorf("expected correct_count=1, got %.0f", correctCount)
		}
		wrongCount := attempt["wrong_count"].(float64)
		if wrongCount != 1 {
			t.Errorf("expected wrong_count=1, got %.0f", wrongCount)
		}
	})

	t.Run("UC05_Cannot_Submit_Twice", func(t *testing.T) {
		url := fmt.Sprintf("/api/student/attempts/%.0f/submit", attemptID)
		w := do(t, srv, "POST", url, studentToken, map[string]interface{}{})
		if w.Code != http.StatusConflict {
			t.Fatalf("double submit: want 409, got %d", w.Code)
		}
	})

	// UC06: View results (student & teacher)

	t.Run("UC06_Student_View_Result", func(t *testing.T) {
		url := fmt.Sprintf("/api/student/attempts/%.0f/result", attemptID)
		w := do(t, srv, "GET", url, studentToken, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("result: want 200, got %d — %s", w.Code, w.Body)
		}
		body := parseJSON(t, w)

		attempt, _ := body["attempt"].(map[string]interface{})
		if attempt["status"] != "completed" {
			t.Errorf("expected completed, got %v", attempt["status"])
		}

		answers, _ := body["answers"].([]interface{})
		if len(answers) != 2 {
			t.Fatalf("expected 2 answers, got %d", len(answers))
		}

		// Exam is still open (end_time = 7 days from now); correct_option must stay hidden.
		showCorrect, _ := body["show_correct_answers"].(bool)
		if showCorrect {
			t.Error("should NOT show correct answers while exam is still open")
		}
		for _, aRaw := range answers {
			a, _ := aRaw.(map[string]interface{})
			if _, has := a["correct_option"]; has && a["correct_option"] != nil {
				t.Errorf("correct_option should be hidden while exam open, but got: %v", a["correct_option"])
			}
		}
	})

	t.Run("UC06_Teacher_View_Results_Statistics", func(t *testing.T) {
		url := fmt.Sprintf("/api/teacher/exams/%.0f/results", examID)
		w := do(t, srv, "GET", url, teacherToken, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("teacher results: want 200, got %d — %s", w.Code, w.Body)
		}
		body := parseJSON(t, w)

		stats, _ := body["statistics"].(map[string]interface{})
		totalStudents := stats["total_students"].(float64)
		if totalStudents != 1 {
			t.Errorf("expected total_students=1, got %.0f", totalStudents)
		}
		avgScore := stats["avg_score"].(float64)
		if avgScore != 1.0 {
			t.Errorf("expected avg_score=1.0, got %.2f", avgScore)
		}
		maxScore := stats["max_score"].(float64)
		if maxScore != 1.0 {
			t.Errorf("expected max_score=1.0, got %.2f", maxScore)
		}

		results, _ := body["results"].([]interface{})
		if len(results) != 1 {
			t.Fatalf("expected 1 result row, got %d", len(results))
		}
	})

	// Suppress unused variable warnings
	_ = q1ID
	_ = q2ID
	_ = getFloat
}

// Individual focused tests

func TestHealth(t *testing.T) {
	srv := setupTestServer(t)
	w := do(t, srv, "GET", "/health", "", nil)
	if w.Code != http.StatusOK {
		t.Fatalf("health check: want 200, got %d", w.Code)
	}
}

func TestAuth_BadInputs(t *testing.T) {
	srv := setupTestServer(t)

	tests := []struct {
		name     string
		body     interface{}
		wantCode int
	}{
		{"missing email", map[string]interface{}{"password": "123456"}, http.StatusBadRequest},
		{"missing password", map[string]interface{}{"email": "x@y.com"}, http.StatusBadRequest},
		{"invalid email", map[string]interface{}{"email": "notanemail", "password": "123456"}, http.StatusBadRequest},
		{"short password", map[string]interface{}{"full_name": "X", "email": "x@y.com", "password": "123"}, http.StatusBadRequest},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			// Try both register and login endpoints
			w := do(t, srv, "POST", "/api/auth/register", "", tc.body)
			if w.Code != tc.wantCode {
				// login also validates
				w2 := do(t, srv, "POST", "/api/auth/login", "", tc.body)
				if w2.Code != tc.wantCode && w.Code != tc.wantCode {
					t.Errorf("[%s] want %d, register got %d / login got %d", tc.name, tc.wantCode, w.Code, w2.Code)
				}
			}
		})
	}
}

func TestTeacher_ExamLifecycle(t *testing.T) {
	srv := setupTestServer(t)
	models.SeedData(testDB)

	// Login teacher
	w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "teacher@test.com", "password": "123456",
	})
	body := parseJSON(t, w)
	token := getString(body, "token")

	now := time.Now()

	// Create exam
	w = do(t, srv, "POST", "/api/teacher/exams", token, map[string]interface{}{
		"title": "Test Exam", "duration": 10,
		"start_time": now.Add(-time.Hour).Format(time.RFC3339),
		"end_time":   now.Add(time.Hour).Format(time.RFC3339),
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("create exam: %d %s", w.Code, w.Body)
	}
	examBody := parseJSON(t, w)
	exam := examBody["exam"].(map[string]interface{})
	id := exam["id"].(float64)

	// Cannot publish with no questions
	w = do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%.0f/publish", id), token, nil)
	if w.Code != http.StatusUnprocessableEntity {
		t.Errorf("publish with 0 questions: want 422, got %d", w.Code)
	}

	// Add 1 question
	w = do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%.0f/questions", id), token, map[string]interface{}{
		"questions": []map[string]interface{}{{
			"prompt": "Test?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D",
			"correct_option": "A",
		}},
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("add question: %d %s", w.Code, w.Body)
	}
	qBody := parseJSON(t, w)
	qs := qBody["questions"].([]interface{})
	qID := qs[0].(map[string]interface{})["id"].(float64)

	// Delete question
	w = do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/questions/%.0f", qID), token, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("delete question: %d %s", w.Code, w.Body)
	}

	// Re-add and publish
	w = do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%.0f/questions", id), token, map[string]interface{}{
		"questions": []map[string]interface{}{{
			"prompt": "Final Q?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D",
			"correct_option": "B",
		}},
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("re-add question: %d %s", w.Code, w.Body)
	}

	w = do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%.0f/publish", id), token, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("publish: %d %s", w.Code, w.Body)
	}

	// Verify exam detail shows questions
	w = do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%.0f", id), token, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("get exam: %d %s", w.Code, w.Body)
	}
}

func TestStudent_GradingAccuracy(t *testing.T) {
	srv := setupTestServer(t)
	models.SeedData(testDB)

	now := time.Now()

	// Get teacher token
	w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "teacher@test.com", "password": "123456",
	})
	teacherToken := getString(parseJSON(t, w), "token")

	// Create & publish exam with 4 questions (1pt each)
	w = do(t, srv, "POST", "/api/teacher/exams", teacherToken, map[string]interface{}{
		"title": "Grading Test", "duration": 60,
		"start_time": now.Add(-time.Hour).Format(time.RFC3339),
		"end_time":   now.Add(time.Hour).Format(time.RFC3339),
	})
	examID := parseJSON(t, w)["exam"].(map[string]interface{})["id"].(float64)

	questions := []map[string]interface{}{
		{"prompt": "Q1?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 1.0},
		{"prompt": "Q2?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "B", "points": 1.0},
		{"prompt": "Q3?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "C", "points": 1.0},
		{"prompt": "Q4?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "D", "points": 1.0},
	}
	w = do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%.0f/questions", examID), teacherToken, map[string]interface{}{"questions": questions})
	qs := parseJSON(t, w)["questions"].([]interface{})

	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%.0f/publish", examID), teacherToken, nil)

	// Register & login student
	do(t, srv, "POST", "/api/auth/register", "", map[string]interface{}{
		"full_name": "Grade Student", "email": "grade@exam.local", "password": "password123",
	})
	w = do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "grade@exam.local", "password": "password123",
	})
	studentToken := getString(parseJSON(t, w), "token")

	// Start exam
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%.0f/start", examID), studentToken, map[string]bool{"confirmed": true})
	startBody := parseJSON(t, w)
	attemptID := startBody["attempt"].(map[string]interface{})["id"].(float64)

	// Extract question IDs
	getQID := func(i int) float64 {
		return qs[i].(map[string]interface{})["id"].(float64)
	}

	// Answer: Q1=A (correct), Q2=A (wrong), Q3=C (correct), Q4=skip -> score=2, correct=2, wrong=2.
	// Blank answers count as wrong so correct + wrong equals total questions.
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%.0f/submit", attemptID), studentToken, map[string]interface{}{
		"answers": []map[string]interface{}{
			{"question_id": int(getQID(0)), "chosen_option": "A"},
			{"question_id": int(getQID(1)), "chosen_option": "A"},
			{"question_id": int(getQID(2)), "chosen_option": "C"},
			// Q4 omitted to verify skipped answers count as wrong.
		},
	})
	if w.Code != http.StatusOK {
		t.Fatalf("submit: %d %s", w.Code, w.Body)
	}
	result := parseJSON(t, w)["attempt"].(map[string]interface{})

	if score := result["score"].(float64); score != 2.0 {
		t.Errorf("score: want 2.0, got %.2f", score)
	}
	if cc := result["correct_count"].(float64); cc != 2 {
		t.Errorf("correct_count: want 2, got %.0f", cc)
	}
	if wc := result["wrong_count"].(float64); wc != 2 {
		t.Errorf("wrong_count: want 2 (1 wrong + 1 blank), got %.0f", wc)
	}
	totalCounted := result["correct_count"].(float64) + result["wrong_count"].(float64)
	if totalCounted != 4 {
		t.Errorf("correct+wrong should equal total questions (4), got %.0f", totalCounted)
	}
}

func TestSecurity_SQLi_DeleteQuestion_InvalidID(t *testing.T) {
	srv := setupTestServer(t)
	models.SeedData(testDB)

	w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "teacher@test.com", "password": "123456",
	})
	token := getString(parseJSON(t, w), "token")

	// SQLi-like path param must be rejected by parseUintParam (400), not executed
	w = do(t, srv, "DELETE", "/api/teacher/questions/1%20OR%201=1", token, nil)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("SQLi question_id: want 400, got %d — %s", w.Code, w.Body)
	}

	w = do(t, srv, "DELETE", "/api/teacher/questions/abc", token, nil)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("non-numeric question_id: want 400, got %d — %s", w.Code, w.Body)
	}
}

func TestSecurity_IDOR_SaveForeignQuestion(t *testing.T) {
	srv := setupTestServer(t)
	models.SeedData(testDB)
	now := time.Now()

	w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "teacher@test.com", "password": "123456",
	})
	teacherToken := getString(parseJSON(t, w), "token")

	// Exam A
	w = do(t, srv, "POST", "/api/teacher/exams", teacherToken, map[string]interface{}{
		"title": "Exam A", "duration": 30,
		"start_time": now.Add(-time.Hour).Format(time.RFC3339),
		"end_time":   now.Add(time.Hour).Format(time.RFC3339),
	})
	examAID := parseJSON(t, w)["exam"].(map[string]interface{})["id"].(float64)
	w = do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%.0f/questions", examAID), teacherToken, map[string]interface{}{
		"questions": []map[string]interface{}{{
			"prompt": "QA?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D",
			"correct_option": "A",
		}},
	})
	qAID := parseJSON(t, w)["questions"].([]interface{})[0].(map[string]interface{})["id"].(float64)
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%.0f/publish", examAID), teacherToken, nil)

	// Exam B (foreign questions)
	w = do(t, srv, "POST", "/api/teacher/exams", teacherToken, map[string]interface{}{
		"title": "Exam B", "duration": 30,
		"start_time": now.Add(-time.Hour).Format(time.RFC3339),
		"end_time":   now.Add(time.Hour).Format(time.RFC3339),
	})
	examBID := parseJSON(t, w)["exam"].(map[string]interface{})["id"].(float64)
	w = do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%.0f/questions", examBID), teacherToken, map[string]interface{}{
		"questions": []map[string]interface{}{{
			"prompt": "QB?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D",
			"correct_option": "B",
		}},
	})
	qBID := parseJSON(t, w)["questions"].([]interface{})[0].(map[string]interface{})["id"].(float64)
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%.0f/publish", examBID), teacherToken, nil)

	do(t, srv, "POST", "/api/auth/register", "", map[string]interface{}{
		"full_name": "IDOR Student", "email": "idor@exam.local", "password": "password123",
	})
	w = do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "idor@exam.local", "password": "password123",
	})
	studentToken := getString(parseJSON(t, w), "token")

	// Start Exam A
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%.0f/start", examAID), studentToken, map[string]bool{"confirmed": true})
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%.0f/start", examAID), studentToken, nil)
	attemptID := parseJSON(t, w)["attempt"].(map[string]interface{})["id"].(float64)

	// Saving a question belonging to Exam B must return 400.
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%.0f/save", attemptID), studentToken, map[string]interface{}{
		"answers": []map[string]interface{}{
			{"question_id": int(qBID), "chosen_option": "A"},
		},
	})
	if w.Code != http.StatusBadRequest {
		t.Fatalf("IDOR foreign question_id: want 400, got %d — %s", w.Code, w.Body)
	}

	// Valid question from Exam A still works
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%.0f/save", attemptID), studentToken, map[string]interface{}{
		"question_id": int(qAID), "chosen_option": "A",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("valid save: want 200, got %d — %s", w.Code, w.Body)
	}
}

func TestSecurity_InvalidChosenOption(t *testing.T) {
	srv := setupTestServer(t)
	models.SeedData(testDB)
	now := time.Now()

	w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "teacher@test.com", "password": "123456",
	})
	teacherToken := getString(parseJSON(t, w), "token")

	w = do(t, srv, "POST", "/api/teacher/exams", teacherToken, map[string]interface{}{
		"title": "Opt Test", "duration": 30,
		"start_time": now.Add(-time.Hour).Format(time.RFC3339),
		"end_time":   now.Add(time.Hour).Format(time.RFC3339),
	})
	examID := parseJSON(t, w)["exam"].(map[string]interface{})["id"].(float64)
	w = do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%.0f/questions", examID), teacherToken, map[string]interface{}{
		"questions": []map[string]interface{}{{
			"prompt": "Q?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D",
			"correct_option": "A",
		}},
	})
	qID := parseJSON(t, w)["questions"].([]interface{})[0].(map[string]interface{})["id"].(float64)
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%.0f/publish", examID), teacherToken, nil)

	do(t, srv, "POST", "/api/auth/register", "", map[string]interface{}{
		"full_name": "Opt Student", "email": "opt@exam.local", "password": "password123",
	})
	w = do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "opt@exam.local", "password": "password123",
	})
	studentToken := getString(parseJSON(t, w), "token")

	w = do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%.0f/start", examID), studentToken, map[string]bool{"confirmed": true})
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%.0f/start", examID), studentToken, nil)
	attemptID := parseJSON(t, w)["attempt"].(map[string]interface{})["id"].(float64)

	w = do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%.0f/save", attemptID), studentToken, map[string]interface{}{
		"answers": []map[string]interface{}{
			{"question_id": int(qID), "chosen_option": "Z"},
		},
	})
	if w.Code != http.StatusBadRequest {
		t.Fatalf("chosen_option=Z: want 400, got %d — %s", w.Code, w.Body)
	}
}

func TestTeacher_Stats_OnlyCompleted(t *testing.T) {
	srv := setupTestServer(t)
	models.SeedData(testDB)
	now := time.Now()

	w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "teacher@test.com", "password": "123456",
	})
	teacherToken := getString(parseJSON(t, w), "token")

	w = do(t, srv, "POST", "/api/teacher/exams", teacherToken, map[string]interface{}{
		"title": "Stats Exam", "duration": 60,
		"start_time": now.Add(-time.Hour).Format(time.RFC3339),
		"end_time":   now.Add(2 * time.Hour).Format(time.RFC3339),
	})
	examID := parseJSON(t, w)["exam"].(map[string]interface{})["id"].(float64)
	w = do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%.0f/questions", examID), teacherToken, map[string]interface{}{
		"questions": []map[string]interface{}{{
			"prompt": "Q?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D",
			"correct_option": "A", "points": 5.0,
		}},
	})
	qID := parseJSON(t, w)["questions"].([]interface{})[0].(map[string]interface{})["id"].(float64)
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%.0f/publish", examID), teacherToken, nil)

	// Student 1: complete with score 5
	do(t, srv, "POST", "/api/auth/register", "", map[string]interface{}{
		"full_name": "S1", "email": "s1stats@exam.local", "password": "password123",
	})
	w = do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "s1stats@exam.local", "password": "password123",
	})
	s1Token := getString(parseJSON(t, w), "token")
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%.0f/start", examID), s1Token, map[string]bool{"confirmed": true})
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%.0f/start", examID), s1Token, nil)
	a1 := parseJSON(t, w)["attempt"].(map[string]interface{})["id"].(float64)
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%.0f/submit", a1), s1Token, map[string]interface{}{
		"answers": []map[string]interface{}{{"question_id": int(qID), "chosen_option": "A"}},
	})

	// Student 2 starts an attempt without submitting (score=0) and must not skew avg/min/max.
	do(t, srv, "POST", "/api/auth/register", "", map[string]interface{}{
		"full_name": "S2", "email": "s2stats@exam.local", "password": "password123",
	})
	w = do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "s2stats@exam.local", "password": "password123",
	})
	s2Token := getString(parseJSON(t, w), "token")
	do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%.0f/start", examID), s2Token, map[string]bool{"confirmed": true})
	do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%.0f/start", examID), s2Token, nil)

	w = do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%.0f/results", examID), teacherToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("results: want 200, got %d — %s", w.Code, w.Body)
	}
	body := parseJSON(t, w)
	stats := body["statistics"].(map[string]interface{})
	if stats["total_students"].(float64) != 2 {
		t.Errorf("total_students: want 2, got %v", stats["total_students"])
	}
	if stats["avg_score"].(float64) != 5.0 {
		t.Errorf("avg_score should ignore in_progress: want 5.0, got %v", stats["avg_score"])
	}
	if stats["max_score"].(float64) != 5.0 {
		t.Errorf("max_score: want 5.0, got %v", stats["max_score"])
	}
	if stats["min_score"].(float64) != 5.0 {
		t.Errorf("min_score should ignore in_progress zero: want 5.0, got %v", stats["min_score"])
	}
}

func TestAuth_EmailNormalization(t *testing.T) {
	srv := setupTestServer(t)

	w := do(t, srv, "POST", "/api/auth/register", "", map[string]interface{}{
		"full_name": "Norm User", "email": "  Norm.User@Exam.LOCAL ", "password": "password123",
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("register: want 201, got %d — %s", w.Code, w.Body)
	}
	email := getString(parseJSON(t, w), "user", "email")
	if email != "norm.user@exam.local" {
		t.Errorf("email not normalized: got %q", email)
	}

	w = do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "NORM.USER@EXAM.LOCAL", "password": "password123",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("login with different case: want 200, got %d — %s", w.Code, w.Body)
	}
}

func TestStudent_ConsentAndDeadlineAutograding(t *testing.T) {
	srv := setupTestServer(t)

	w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "student@test.com", "password": "123456",
	})
	studentToken := getString(parseJSON(t, w), "token")

	var exam models.Exam
	if err := testDB.Where("exam_code = ?", "IT2026").First(&exam).Error; err != nil {
		t.Fatalf("seeded exam not found: %v", err)
	}
	startURL := fmt.Sprintf("/api/student/exams/%d/start", exam.ID)

	w = do(t, srv, "POST", startURL, studentToken, nil)
	if w.Code != http.StatusPreconditionRequired {
		t.Fatalf("start without consent: want 428, got %d — %s", w.Code, w.Body)
	}
	var attemptCount int64
	testDB.Model(&models.ExamAttempt{}).Count(&attemptCount)
	if attemptCount != 0 {
		t.Fatalf("start without consent created %d attempts", attemptCount)
	}

	w = do(t, srv, "POST", startURL, studentToken, map[string]bool{"confirmed": true})
	if w.Code != http.StatusOK {
		t.Fatalf("confirmed start: want 200, got %d — %s", w.Code, w.Body)
	}
	body := parseJSON(t, w)
	attemptData := body["attempt"].(map[string]interface{})
	attemptID := uint(attemptData["id"].(float64))

	var question models.Question
	if err := testDB.Where("exam_id = ?", exam.ID).Order("sort_order ASC").First(&question).Error; err != nil {
		t.Fatalf("seeded question not found: %v", err)
	}
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attemptID), studentToken, map[string]interface{}{
		"question_id": question.ID, "chosen_option": "A",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("save answer: want 200, got %d — %s", w.Code, w.Body)
	}

	pastDeadline := time.Now().Add(-time.Duration(exam.Duration+1) * time.Minute)
	if err := testDB.Model(&models.ExamAttempt{}).Where("id = ?", attemptID).
		Update("started_at", pastDeadline).Error; err != nil {
		t.Fatalf("expire attempt: %v", err)
	}
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attemptID), studentToken, map[string]interface{}{
		"question_id": question.ID, "chosen_option": question.CorrectOption,
	})
	if w.Code != http.StatusConflict {
		t.Fatalf("save after deadline: want 409 auto-submit, got %d — %s", w.Code, w.Body)
	}
	if !parseJSON(t, w)["auto_submitted"].(bool) {
		t.Fatal("expired save response should report automatic submission")
	}

	w = do(t, srv, "POST", startURL, studentToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("resume expired exam: want 200, got %d — %s", w.Code, w.Body)
	}
	if !parseJSON(t, w)["auto_submitted"].(bool) {
		t.Fatal("expired resume response should report automatic submission")
	}

	var attempt models.ExamAttempt
	if err := testDB.First(&attempt, attemptID).Error; err != nil {
		t.Fatalf("load auto-submitted attempt: %v", err)
	}
	if attempt.Status != "completed" {
		t.Fatalf("expired attempt status: want completed, got %s", attempt.Status)
	}
	if attempt.Score != 0 {
		t.Fatalf("auto-submit should grade saved wrong answer only; want 0, got %v", attempt.Score)
	}

	w = do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attemptID), studentToken, map[string]interface{}{
		"question_id": question.ID, "chosen_option": question.CorrectOption,
	})
	if w.Code != http.StatusConflict {
		t.Fatalf("save after auto-submit: want 409, got %d — %s", w.Code, w.Body)
	}

	w = do(t, srv, "GET", fmt.Sprintf("/api/student/attempts/%d/result", attemptID), studentToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("view auto-submitted result: want 200, got %d — %s", w.Code, w.Body)
	}
	if score := getFloat(parseJSON(t, w), "attempt", "score"); score != 0 {
		t.Fatalf("auto-submitted result score: want 0, got %v", score)
	}
}

func TestStudentHistoryAndAppealsOwnershipAndWorkflow(t *testing.T) {
	srv := setupTestServer(t)

	login := func(email string) string {
		t.Helper()
		w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
			"email": email, "password": "123456",
		})
		if w.Code != http.StatusOK {
			t.Fatalf("login %s: want 200, got %d — %s", email, w.Code, w.Body)
		}
		return getString(parseJSON(t, w), "token")
	}
	studentToken := login("student@test.com")
	teacherToken := login("teacher@test.com")

	var exam models.Exam
	if err := testDB.Where("exam_code = ?", "IT2026").First(&exam).Error; err != nil {
		t.Fatalf("seeded exam not found: %v", err)
	}
	w := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", exam.ID), studentToken, map[string]bool{"confirmed": true})
	if w.Code != http.StatusOK {
		t.Fatalf("start exam: want 200, got %d — %s", w.Code, w.Body)
	}
	startBody := parseJSON(t, w)
	attemptID := uint(startBody["attempt"].(map[string]interface{})["id"].(float64))
	questions := startBody["questions"].([]interface{})
	firstQuestion := questions[0].(map[string]interface{})
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, map[string]interface{}{
		"answers": []map[string]interface{}{{
			"question_id": firstQuestion["id"], "chosen_option": "A",
		}},
	})
	if w.Code != http.StatusOK {
		t.Fatalf("submit exam: want 200, got %d — %s", w.Code, w.Body)
	}

	w = do(t, srv, "GET", "/api/student/history?page=1&page_size=5", studentToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("history: want 200, got %d — %s", w.Code, w.Body)
	}
	history := parseJSON(t, w)
	items := history["items"].([]interface{})
	if len(items) != 1 || history["pagination"].(map[string]interface{})["total"].(float64) != 1 {
		t.Fatalf("expected one owned history entry, got %s", w.Body)
	}
	historyItem := items[0].(map[string]interface{})
	if historyItem["max_score"].(float64) != 5 {
		t.Errorf("history max_score: want 5, got %v", historyItem["max_score"])
	}

	w = do(t, srv, "GET", fmt.Sprintf("/api/student/history/%d", attemptID), studentToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("history detail: want 200, got %d — %s", w.Code, w.Body)
	}
	detailBeforeClose := parseJSON(t, w)
	detailAnswers := detailBeforeClose["answers"].([]interface{})
	if len(detailAnswers) != 5 {
		t.Fatalf("history detail should include all exam questions, got %d", len(detailAnswers))
	}
	if detailBeforeClose["show_correct_answers"] != false {
		t.Fatalf("expected show_correct_answers=false before end_time, got %v", detailBeforeClose["show_correct_answers"])
	}
	if detailAnswers[0].(map[string]interface{})["correct_option"] != nil {
		t.Fatal("student history detail must hide correct_option before exam end_time")
	}

	origEndTime := exam.EndTime
	testDB.Model(&exam).Update("end_time", time.Now().Add(-time.Minute))
	wAfter := do(t, srv, "GET", fmt.Sprintf("/api/student/history/%d", attemptID), studentToken, nil)
	if wAfter.Code != http.StatusOK {
		t.Fatalf("history detail after close: want 200, got %d — %s", wAfter.Code, wAfter.Body)
	}
	detailAfterClose := parseJSON(t, wAfter)
	if detailAfterClose["show_correct_answers"] != true {
		t.Fatalf("expected show_correct_answers=true after end_time, got %v", detailAfterClose["show_correct_answers"])
	}
	if detailAfterClose["answers"].([]interface{})[0].(map[string]interface{})["correct_option"] == nil {
		t.Fatal("student history detail should show correct_option after exam end_time")
	}
	testDB.Model(&exam).Update("end_time", origEndTime)

	otherStudent := models.User{
		Email: "other-history-student@test.com", PasswordHash: "unused",
		FullName: "Other Student", Role: models.RoleStudent,
		ActiveSessionID: "other-student-sid-1", TokenVersion: 1,
	}
	if err := testDB.Create(&otherStudent).Error; err != nil {
		t.Fatalf("create other student: %v", err)
	}
	otherToken, err := utils.GenerateJWTWithSession(otherStudent.ID, otherStudent.Email, otherStudent.Role, otherStudent.ActiveSessionID, otherStudent.TokenVersion, testJWTSecret, 24*time.Hour)
	if err != nil {
		t.Fatalf("generate other student token: %v", err)
	}
	w = do(t, srv, "GET", fmt.Sprintf("/api/student/history/%d", attemptID), otherToken, nil)
	if w.Code != http.StatusNotFound {
		t.Fatalf("other student history access: want 404, got %d", w.Code)
	}

	// Move exam end_time into the past so appeals are allowed under rule 5A.
	testDB.Model(&exam).Update("end_time", time.Now().Add(-time.Minute))

	createAppeal := func(content string) *httptest.ResponseRecorder {
		t.Helper()
		return do(t, srv, "POST", "/api/student/appeals", studentToken, map[string]interface{}{
			"submissionId": attemptID,
			"title":        "Phúc khảo câu 1",
			"content":      content,
		})
	}
	w = createAppeal("Quá ngắn")
	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("short appeal: want 422, got %d — %s", w.Code, w.Body)
	}
	w = createAppeal(strings.Repeat("x", 1001))
	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("long appeal: want 422, got %d — %s", w.Code, w.Body)
	}
	w = do(t, srv, "POST", "/api/student/appeals", otherToken, map[string]interface{}{
		"submissionId": attemptID, "content": "Tôi muốn khiếu nại điểm bài thi này.",
	})
	if w.Code != http.StatusNotFound {
		t.Fatalf("other student appeal: want 404, got %d — %s", w.Code, w.Body)
	}
	w = createAppeal("Em cho rằng đáp án của em đúng.")
	if w.Code != http.StatusCreated {
		t.Fatalf("create appeal: want 201, got %d — %s", w.Code, w.Body)
	}
	appeal := parseJSON(t, w)["appeal"].(map[string]interface{})
	appealID := uint(appeal["id"].(float64))
	if appeal["status"] != models.AppealStatusPending {
		t.Fatalf("new appeal status: want PENDING, got %v", appeal["status"])
	}

	w = do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%d/appeals?status=PENDING", exam.ID), teacherToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("teacher list appeals: want 200, got %d — %s", w.Code, w.Body)
	}
	appealItems := parseJSON(t, w)["items"].([]interface{})
	if len(appealItems) != 1 || appealItems[0].(map[string]interface{})["student_name"] != "Trần Thu Hà" {
		t.Fatalf("teacher appeal list should include student information, got %s", w.Body)
	}
	w = do(t, srv, "GET", fmt.Sprintf("/api/teacher/appeals/%d", appealID), teacherToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("teacher appeal detail: want 200, got %d — %s", w.Code, w.Body)
	}
	detail := parseJSON(t, w)
	if detail["submission"].(map[string]interface{})["max_score"].(float64) != 5 {
		t.Errorf("teacher appeal detail should include maximum score: %s", w.Body)
	}

	otherTeacher := models.User{
		Email: "other-appeal-teacher@test.com", PasswordHash: "unused",
		FullName: "Other Teacher", Role: models.RoleTeacher,
		ActiveSessionID: "other-teacher-sid-1", TokenVersion: 1,
	}
	if err := testDB.Create(&otherTeacher).Error; err != nil {
		t.Fatalf("create other teacher: %v", err)
	}
	otherTeacherToken, err := utils.GenerateJWTWithSession(otherTeacher.ID, otherTeacher.Email, otherTeacher.Role, otherTeacher.ActiveSessionID, otherTeacher.TokenVersion, testJWTSecret, 24*time.Hour)
	if err != nil {
		t.Fatalf("generate other teacher token: %v", err)
	}
	w = do(t, srv, "GET", fmt.Sprintf("/api/teacher/appeals/%d", appealID), otherTeacherToken, nil)
	if w.Code != http.StatusNotFound {
		t.Fatalf("other teacher appeal access: want 404, got %d", w.Code)
	}
	w = do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%d/appeals", exam.ID), otherTeacherToken, nil)
	if w.Code != http.StatusNotFound {
		t.Fatalf("other teacher exam appeals access: want 404, got %d", w.Code)
	}
	w = do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/appeals/%d/reply", appealID), otherTeacherToken, map[string]string{
		"response": "Đã kiểm tra lại nội dung câu hỏi.",
	})
	if w.Code != http.StatusNotFound {
		t.Fatalf("other teacher appeal reply: want 404, got %d", w.Code)
	}

	w = do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/appeals/%d/reply", appealID), teacherToken, map[string]string{
		"response": "Đã kiểm tra lại nội dung câu hỏi.",
	})
	if w.Code != http.StatusOK || parseJSON(t, w)["appeal"].(map[string]interface{})["status"] != models.AppealStatusReplied {
		t.Fatalf("teacher reply failed: status=%d body=%s", w.Code, w.Body)
	}
	w = do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/appeals/%d/resolve", appealID), teacherToken, nil)
	if w.Code != http.StatusOK || parseJSON(t, w)["appeal"].(map[string]interface{})["status"] != models.AppealStatusResolved {
		t.Fatalf("teacher resolve failed: status=%d body=%s", w.Code, w.Body)
	}
	w = do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/appeals/%d/reject", appealID), teacherToken, nil)
	if w.Code != http.StatusConflict {
		t.Fatalf("closed appeal update: want 409, got %d — %s", w.Code, w.Body)
	}

	w = do(t, srv, "GET", fmt.Sprintf("/api/student/history/%d", attemptID), studentToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("reload history detail: want 200, got %d — %s", w.Code, w.Body)
	}
	storedAppeals := parseJSON(t, w)["appeals"].([]interface{})
	storedAppeal := storedAppeals[0].(map[string]interface{})
	if storedAppeal["status"] != models.AppealStatusResolved || storedAppeal["teacher_response"] == nil {
		t.Fatalf("student history should preserve appeal response and final status: %s", w.Body)
	}

	// Rule 5A: max 1 appeal per submission (even after the first appeal is resolved).
	w = createAppeal("Em xin kiểm tra lại điểm tổng của bài thi.")
	if w.Code != http.StatusConflict || parseJSON(t, w)["code"] != "APPEAL_ALREADY_EXISTS" {
		t.Fatalf("create second appeal on same submission: want 409 APPEAL_ALREADY_EXISTS, got %d — %s", w.Code, w.Body)
	}
	w = do(t, srv, "GET", "/api/student/history?appeal_status=RESOLVED", studentToken, nil)
	if w.Code != http.StatusOK || parseJSON(t, w)["pagination"].(map[string]interface{})["total"].(float64) != 1 {
		t.Fatalf("student appeal status filter failed: status=%d body=%s", w.Code, w.Body)
	}
}

func TestSeedDataEnsuresDemoUsersOnExistingDatabase(t *testing.T) {
	dbPath := fmt.Sprintf("file:seed_existing_%d?mode=memory&cache=shared&_foreign_keys=on", time.Now().UnixNano())
	db, err := gorm.Open(sqlite.Open(dbPath), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		t.Fatalf("open test DB: %v", err)
	}
	sqlDB, err := db.DB()
	if err != nil {
		t.Fatalf("get test DB connection: %v", err)
	}
	defer sqlDB.Close()

	if err := db.AutoMigrate(&models.User{}, &models.Exam{}, &models.Question{}); err != nil {
		t.Fatalf("migrate test DB: %v", err)
	}
	if err := db.Create(&models.User{
		Email: "already-existing@test.com", PasswordHash: "existing", FullName: "Existing User", Role: models.RoleStudent,
	}).Error; err != nil {
		t.Fatalf("create existing user: %v", err)
	}

	models.SeedData(db)
	for _, email := range []string{"student@test.com", "student2@test.com", "student3@test.com"} {
		var user models.User
		if err := db.Where("email = ?", email).First(&user).Error; err != nil {
			t.Fatalf("seeded student %s missing from populated database: %v", email, err)
		}
		if user.Role != models.RoleStudent {
			t.Errorf("seeded account %s role: want student, got %s", email, user.Role)
		}
		if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte("123456")); err != nil {
			t.Errorf("seeded account %s should accept demo password: %v", email, err)
		}
	}

	models.SeedData(db)

	var userCount, examCount, questionCount int64
	if err := db.Model(&models.User{}).Count(&userCount).Error; err != nil {
		t.Fatalf("count users: %v", err)
	}
	if err := db.Model(&models.Exam{}).Count(&examCount).Error; err != nil {
		t.Fatalf("count exams: %v", err)
	}
	if err := db.Model(&models.Question{}).Count(&questionCount).Error; err != nil {
		t.Fatalf("count questions: %v", err)
	}
	if userCount != 5 || examCount != 1 || questionCount != 5 {
		t.Fatalf("repeated seed duplicated data: users=%d exams=%d questions=%d", userCount, examCount, questionCount)
	}
}

func TestTeacher_ExamCRUD_And_BulkQuestions(t *testing.T) {
	srv := setupTestServer(t)

	// Login teacher
	w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "teacher@test.com", "password": "123456",
	})
	teacherToken := getString(parseJSON(t, w), "token")
	now := time.Now()

	// 1. Create exam
	w = do(t, srv, "POST", "/api/teacher/exams", teacherToken, map[string]interface{}{
		"title": "CRUD Exam", "duration": 20,
		"start_time": now.Add(-time.Hour).Format(time.RFC3339),
		"end_time":   now.Add(2 * time.Hour).Format(time.RFC3339),
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("create exam: %d %s", w.Code, w.Body)
	}
	examID := uint(parseJSON(t, w)["exam"].(map[string]interface{})["id"].(float64))

	// 2. Update exam (PUT)
	newTitle := "Updated CRUD Exam"
	newDesc := "Description for updated exam"
	durMin := 35
	w = do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, map[string]interface{}{
		"title":            newTitle,
		"description":      newDesc,
		"duration_minutes": durMin,
	})
	if w.Code != http.StatusOK {
		t.Fatalf("update exam: %d %s", w.Code, w.Body)
	}
	upExam := parseJSON(t, w)["exam"].(map[string]interface{})
	if upExam["title"].(string) != newTitle || upExam["description"].(string) != newDesc || int(upExam["duration"].(float64)) != 35 {
		t.Fatalf("updated exam fields mismatch: %v", upExam)
	}

	// 3. Bulk import questions (POST /api/teacher/exams/:id/questions/bulk)
	bulkQs := []map[string]interface{}{
		{
			"prompt": "Bulk Q1", "option_a": "A1", "option_b": "B1", "option_c": "C1", "option_d": "D1",
			"correct_option": "A", "points": 2.0,
		},
		{
			"prompt": "Bulk Q2", "option_a": "A2", "option_b": "B2", "option_c": "C2", "option_d": "D2",
			"correct_option": "B", "points": 3.0,
		},
	}
	w = do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions/bulk", examID), teacherToken, map[string]interface{}{
		"questions": bulkQs,
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("bulk add questions: %d %s", w.Code, w.Body)
	}
	createdQs := parseJSON(t, w)["questions"].([]interface{})
	if len(createdQs) != 2 {
		t.Fatalf("bulk add should create 2 questions, got %d", len(createdQs))
	}
	q1ID := uint(createdQs[0].(map[string]interface{})["id"].(float64))

	// 4. Update single question (PUT /api/teacher/questions/:id)
	w = do(t, srv, "PUT", fmt.Sprintf("/api/teacher/questions/%d", q1ID), teacherToken, map[string]interface{}{
		"prompt": "Updated Bulk Q1 Prompt", "option_a": "New A", "option_b": "New B",
		"option_c": "New C", "option_d": "New D", "correct_option": "C", "points": 2.5,
	})
	if w.Code != http.StatusOK {
		t.Fatalf("update question: %d %s", w.Code, w.Body)
	}
	upQ := parseJSON(t, w)["question"].(map[string]interface{})
	if upQ["prompt"].(string) != "Updated Bulk Q1 Prompt" || upQ["correct_option"].(string) != "C" || upQ["points"].(float64) != 2.5 {
		t.Fatalf("updated question mismatch: %v", upQ)
	}

	// 5. Delete exam (DELETE /api/teacher/exams/:id)
	w = do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("delete exam: %d %s", w.Code, w.Body)
	}
	w = do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, nil)
	if w.Code != http.StatusNotFound {
		t.Fatalf("deleted exam should return 404, got %d", w.Code)
	}
}

func TestTeacher_ScoreUpdate_And_ResetAttempt(t *testing.T) {
	srv := setupTestServer(t)

	w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "teacher@test.com", "password": "123456",
	})
	teacherToken := getString(parseJSON(t, w), "token")

	w = do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "student@test.com", "password": "123456",
	})
	studentToken := getString(parseJSON(t, w), "token")

	var exam models.Exam
	testDB.Where("exam_code = ?", "IT2026").First(&exam)

	// Student starts and submits exam
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", exam.ID), studentToken, map[string]bool{"confirmed": true})
	attemptID := uint(parseJSON(t, w)["attempt"].(map[string]interface{})["id"].(float64))

	w = do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, map[string]interface{}{})
	if w.Code != http.StatusOK {
		t.Fatalf("submit: %d %s", w.Code, w.Body)
	}

	// Teacher updates score manually with note (PATCH /api/teacher/attempts/:id/score)
	w = do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/attempts/%d/score", attemptID), teacherToken, map[string]interface{}{
		"score": 4.5,
		"note":  "Cộng điểm thưởng câu khó",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("teacher update score: %d %s", w.Code, w.Body)
	}
	updatedAttempt := parseJSON(t, w)["attempt"].(map[string]interface{})
	if updatedAttempt["score"].(float64) != 4.5 || updatedAttempt["teacher_note"].(string) != "Cộng điểm thưởng câu khó" {
		t.Fatalf("score update mismatch: %v", updatedAttempt)
	}

	// Teacher resets attempt (DELETE /api/teacher/attempts/:id)
	w = do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/attempts/%d", attemptID), teacherToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("reset attempt: %d %s", w.Code, w.Body)
	}

	// Student can now take exam again from scratch
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", exam.ID), studentToken, map[string]bool{"confirmed": true})
	if w.Code != http.StatusOK {
		t.Fatalf("retake exam after reset: want 200, got %d — %s", w.Code, w.Body)
	}
	newAttemptID := uint(parseJSON(t, w)["attempt"].(map[string]interface{})["id"].(float64))
	if newAttemptID == 0 || newAttemptID == attemptID {
		t.Fatalf("new attempt expected, got %d", newAttemptID)
	}
}

func TestTeacher_StudentManagementCRUD(t *testing.T) {
	srv := setupTestServer(t)

	w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "teacher@test.com", "password": "123456",
	})
	teacherToken := getString(parseJSON(t, w), "token")

	// 1. List students (GET /api/teacher/students)
	w = do(t, srv, "GET", "/api/teacher/students", teacherToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("list students: %d %s", w.Code, w.Body)
	}
	students := parseJSON(t, w)["students"].([]interface{})
	if len(students) < 3 {
		t.Fatalf("expected at least 3 seeded students, got %d", len(students))
	}

	// 2. Create student (POST /api/teacher/students)
	newEmail := "newstudent@univ.edu.vn"
	w = do(t, srv, "POST", "/api/teacher/students", teacherToken, map[string]interface{}{
		"full_name": "Sinh Viên Mới",
		"email":     newEmail,
		"password":  "studentpass123",
	})
	if w.Code != http.StatusCreated {
		t.Fatalf("create student: %d %s", w.Code, w.Body)
	}
	studentID := uint(parseJSON(t, w)["student"].(map[string]interface{})["id"].(float64))

	// Verify new student can login
	w = do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": newEmail, "password": "studentpass123",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("login new student: %d %s", w.Code, w.Body)
	}

	// 3. Search students with ?q=
	w = do(t, srv, "GET", "/api/teacher/students?q=newstudent", teacherToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("search students: %d %s", w.Code, w.Body)
	}
	searchRes := parseJSON(t, w)["students"].([]interface{})
	if len(searchRes) != 1 {
		t.Fatalf("search should find 1 student, got %d", len(searchRes))
	}

	// 4. Update student (PUT /api/teacher/students/:id)
	w = do(t, srv, "PUT", fmt.Sprintf("/api/teacher/students/%d", studentID), teacherToken, map[string]interface{}{
		"full_name": "Sinh Viên Đã Sửa",
		"password":  "newpass456789",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("update student: %d %s", w.Code, w.Body)
	}

	// Verify login with updated password
	w = do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": newEmail, "password": "newpass456789",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("login with updated password: %d %s", w.Code, w.Body)
	}

	// 5. Delete student (DELETE /api/teacher/students/:id)
	w = do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/students/%d", studentID), teacherToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("delete student: %d %s", w.Code, w.Body)
	}

	// Verify student cannot login anymore
	w = do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": newEmail, "password": "newpass456789",
	})
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("deleted student login should fail 401, got %d", w.Code)
	}
}

func TestStudent_AvailableExams(t *testing.T) {
	srv := setupTestServer(t)

	w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "student@test.com", "password": "123456",
	})
	studentToken := getString(parseJSON(t, w), "token")

	// Get available exams (GET /api/student/exams/available)
	w = do(t, srv, "GET", "/api/student/exams/available", studentToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("available exams: %d %s", w.Code, w.Body)
	}
	exams := parseJSON(t, w)["exams"].([]interface{})
	if len(exams) == 0 {
		t.Fatal("expected at least 1 published exam in available list")
	}
	first := exams[0].(map[string]interface{})
	if first["exam_code"].(string) != "IT2026" {
		t.Errorf("expected IT2026, got %v", first["exam_code"])
	}
	if first["attempt_status"].(string) != "not_attempted" {
		t.Errorf("expected not_attempted, got %v", first["attempt_status"])
	}
}

func TestAntiCheat_QuestionShufflingAndViolationLimit(t *testing.T) {
	srv := setupTestServer(t)

	w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "student@test.com", "password": "123456",
	})
	studentToken := getString(parseJSON(t, w), "token")

	// 1. Start Exam 1 (IT2026)
	w = do(t, srv, "POST", "/api/student/exams/1/start", studentToken, map[string]interface{}{
		"confirmed": true,
	})
	if w.Code != http.StatusOK {
		t.Fatalf("start exam: %d %s", w.Code, w.Body)
	}
	res1 := parseJSON(t, w)
	attemptID := getUint(res1["attempt"].(map[string]interface{}), "id")
	questions1 := res1["questions"].([]interface{})

	// 2. Resume Exam (call /start again) -> questions order must be strictly deterministic (identical)
	w = do(t, srv, "POST", "/api/student/exams/1/start", studentToken, map[string]interface{}{})
	if w.Code != http.StatusOK {
		t.Fatalf("resume exam: %d %s", w.Code, w.Body)
	}
	res2 := parseJSON(t, w)
	questions2 := res2["questions"].([]interface{})
	if len(questions1) != len(questions2) {
		t.Fatalf("question length mismatch: %d vs %d", len(questions1), len(questions2))
	}
	for i := range questions1 {
		q1ID := getUint(questions1[i].(map[string]interface{}), "id")
		q2ID := getUint(questions2[i].(map[string]interface{}), "id")
		if q1ID != q2ID {
			t.Fatalf("deterministic shuffle mismatch at index %d: %d vs %d", i, q1ID, q2ID)
		}
	}

	// 3. Tab-switch violations:
	// Violation 1
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/violation", attemptID), studentToken, map[string]interface{}{
		"reason": "tab_switch",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("violation 1 failed: %d %s", w.Code, w.Body)
	}
	vRes1 := parseJSON(t, w)
	if getUint(vRes1, "violation_count") != 1 {
		t.Errorf("expected violation_count 1, got %v", vRes1["violation_count"])
	}
	if vRes1["auto_submitted"].(bool) != false {
		t.Errorf("violation 1 should not auto_submit")
	}

	// Violation 2
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/violation", attemptID), studentToken, map[string]interface{}{
		"reason": "window_blur",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("violation 2 failed: %d %s", w.Code, w.Body)
	}
	vRes2 := parseJSON(t, w)
	if getUint(vRes2, "violation_count") != 2 {
		t.Errorf("expected violation_count 2, got %v", vRes2["violation_count"])
	}
	if vRes2["auto_submitted"].(bool) != false {
		t.Errorf("violation 2 should not auto_submit")
	}

	// Violation 3 -> must auto_submit and set status to completed!
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/violation", attemptID), studentToken, map[string]interface{}{
		"reason": "tab_switch",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("violation 3 failed: %d %s", w.Code, w.Body)
	}
	vRes3 := parseJSON(t, w)
	if getUint(vRes3, "violation_count") != 3 {
		t.Errorf("expected violation_count 3, got %v", vRes3["violation_count"])
	}
	if vRes3["auto_submitted"].(bool) != true {
		t.Errorf("violation 3 should trigger auto_submitted = true")
	}
	attObj := vRes3["attempt"].(map[string]interface{})
	if attObj["status"].(string) != "completed" {
		t.Errorf("expected status completed, got %v", attObj["status"])
	}

	// Violation 4 on completed attempt -> should fail 409
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/violation", attemptID), studentToken, map[string]interface{}{})
	if w.Code != http.StatusConflict {
		t.Errorf("violation on completed attempt should return 409, got %d", w.Code)
	}
}

func TestTeacher_AuditLogsAndCSVExport(t *testing.T) {
	srv := setupTestServer(t)

	w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "teacher@test.com", "password": "123456",
	})
	teacherToken := getString(parseJSON(t, w), "token")

	w = do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": "student@test.com", "password": "123456",
	})
	studentToken := getString(parseJSON(t, w), "token")

	// Student starts and submits
	w = do(t, srv, "POST", "/api/student/exams/1/start", studentToken, map[string]interface{}{"confirmed": true})
	attID := getUint(parseJSON(t, w)["attempt"].(map[string]interface{}), "id")
	w = do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attID), studentToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("submit: %d %s", w.Code, w.Body)
	}

	// Teacher modifies score -> generates AuditLog
	w = do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/attempts/%d/score", attID), teacherToken, map[string]interface{}{
		"score": 4.5,
		"note":  "Audit log test score change",
	})
	if w.Code != http.StatusOK {
		t.Fatalf("update score: %d %s", w.Code, w.Body)
	}

	// Teacher checks Audit Logs (GET /api/teacher/audit-logs)
	w = do(t, srv, "GET", "/api/teacher/audit-logs", teacherToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("get audit logs: %d %s", w.Code, w.Body)
	}
	logs := parseJSON(t, w)["data"].([]interface{})
	if len(logs) == 0 {
		t.Fatal("expected at least 1 audit log record")
	}
	firstLog := logs[0].(map[string]interface{})
	if firstLog["action"].(string) != "UPDATE_SCORE" {
		t.Errorf("expected action UPDATE_SCORE, got %v", firstLog["action"])
	}

	// Teacher exports CSV (GET /api/teacher/exams/1/results/export)
	w = do(t, srv, "GET", "/api/teacher/exams/1/results/export", teacherToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("export results csv: %d %s", w.Code, w.Body)
	}
	contentType := w.Header().Get("Content-Type")
	if !strings.Contains(contentType, "text/csv") {
		t.Errorf("expected text/csv content type, got %s", contentType)
	}
	contentDisp := w.Header().Get("Content-Disposition")
	if !strings.Contains(contentDisp, "attachment") || !strings.Contains(contentDisp, ".csv") {
		t.Errorf("expected attachment .csv header, got %s", contentDisp)
	}

	bodyBytes := w.Body.Bytes()
	// Check UTF-8 BOM bytes (0xEF, 0xBB, 0xBF)
	if len(bodyBytes) < 3 || bodyBytes[0] != 0xEF || bodyBytes[1] != 0xBB || bodyBytes[2] != 0xBF {
		t.Errorf("expected UTF-8 BOM at beginning of CSV body")
	}

	bodyStr := string(bodyBytes)
	if !strings.Contains(bodyStr, "Họ tên") || !strings.Contains(bodyStr, "Email") || !strings.Contains(bodyStr, "Số lần vi phạm") {
		t.Errorf("expected CSV header columns in body, got:\n%s", bodyStr)
	}
	if !strings.Contains(bodyStr, "student@test.com") {
		t.Errorf("expected student record in CSV body, got:\n%s", bodyStr)
	}
}

func TestRateLimiter_Enforcement(t *testing.T) {
	// Custom router with rate limiter active (not bypassed)
	r := gin.New()
	// Limit 2 requests per minute
	r.GET("/limited", middleware.IPRateLimit(2, time.Minute, false), func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"ok": true})
	})

	// Set release mode to test actual enforcement
	gin.SetMode(gin.ReleaseMode)
	defer gin.SetMode(gin.TestMode)

	// Req 1 -> 200
	req1, _ := http.NewRequest("GET", "/limited", nil)
	req1.RemoteAddr = "192.0.2.10:12345"
	w1 := httptest.NewRecorder()
	r.ServeHTTP(w1, req1)
	if w1.Code != http.StatusOK {
		t.Errorf("req 1 expected 200, got %d", w1.Code)
	}

	// Req 2 -> 200
	req2, _ := http.NewRequest("GET", "/limited", nil)
	req2.RemoteAddr = "192.0.2.10:12345"
	w2 := httptest.NewRecorder()
	r.ServeHTTP(w2, req2)
	if w2.Code != http.StatusOK {
		t.Errorf("req 2 expected 200, got %d", w2.Code)
	}

	// Req 3 -> 429 Too Many Requests
	req3, _ := http.NewRequest("GET", "/limited", nil)
	req3.RemoteAddr = "192.0.2.10:12345"
	w3 := httptest.NewRecorder()
	r.ServeHTTP(w3, req3)
	if w3.Code != http.StatusTooManyRequests {
		t.Errorf("req 3 expected 429 Too Many Requests, got %d", w3.Code)
	}

	// Another IP should still be allowed -> 200
	reqOther, _ := http.NewRequest("GET", "/limited", nil)
	reqOther.RemoteAddr = "192.0.2.20:12345"
	wOther := httptest.NewRecorder()
	r.ServeHTTP(wOther, reqOther)
	if wOther.Code != http.StatusOK {
		t.Errorf("other IP expected 200, got %d", wOther.Code)
	}
}

func loginUser(t *testing.T, srv *gin.Engine, email, password string) string {
	t.Helper()
	w := do(t, srv, "POST", "/api/auth/login", "", map[string]interface{}{
		"email": email, "password": password,
	})
	if w.Code != http.StatusOK {
		t.Fatalf("login failed for %s: %d %s", email, w.Code, w.Body.String())
	}
	return getString(parseJSON(t, w), "token")
}

func TestNotifications_FullWorkflow(t *testing.T) {
	srv := setupTestServer(t)

	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	// 1. Initial notifications should be empty
	w := do(t, srv, "GET", "/api/notifications", studentToken, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("get notifications failed: %d", w.Code)
	}
	var res struct {
		Notifications []models.Notification `json:"notifications"`
		UnreadCount   int64                 `json:"unread_count"`
	}
	json.Unmarshal(w.Body.Bytes(), &res)
	if res.UnreadCount != 0 {
		t.Errorf("expected 0 unread notifications, got %d", res.UnreadCount)
	}

	// 2. Student takes exam and submits
	do(t, srv, "POST", "/api/student/exams/1/start", studentToken, gin.H{"confirmed": true})
	do(t, srv, "POST", "/api/student/attempts/1/submit", studentToken, gin.H{})

	// 3. Student files an appeal (after exam end_time per rule 5A) -> Teacher should receive a notification
	testDB.Model(&models.Exam{}).Where("id = ?", 1).Update("end_time", time.Now().Add(-time.Minute))
	wAppeal := do(t, srv, "POST", "/api/student/appeals", studentToken, gin.H{
		"submissionId": 1,
		"title":        "Cần kiểm tra lại câu 1",
		"content":      "Em chọn đúng theo tài liệu",
	})
	if wAppeal.Code != http.StatusCreated {
		t.Fatalf("create appeal failed: %d %s", wAppeal.Code, wAppeal.Body.String())
	}

	// Verify teacher received notification
	wTeacherNotif := do(t, srv, "GET", "/api/notifications", teacherToken, nil)
	var teacherRes struct {
		Notifications []models.Notification `json:"notifications"`
		UnreadCount   int64                 `json:"unread_count"`
	}
	json.Unmarshal(wTeacherNotif.Body.Bytes(), &teacherRes)
	if teacherRes.UnreadCount != 1 || len(teacherRes.Notifications) != 1 {
		t.Fatalf("expected 1 unread notification for teacher, got %d (len=%d)", teacherRes.UnreadCount, len(teacherRes.Notifications))
	}
	if !strings.Contains(teacherRes.Notifications[0].Title, "Khiếu nại") {
		t.Errorf("expected notification title about appeal, got: %s", teacherRes.Notifications[0].Title)
	}

	// 4. Teacher replies to appeal -> Student should receive notification
	do(t, srv, "PATCH", "/api/teacher/appeals/1/reply", teacherToken, gin.H{
		"response": "Thầy đã xem lại bài làm của em.",
	})

	// 5. Teacher updates student score -> Student should receive another notification
	do(t, srv, "PATCH", "/api/teacher/attempts/1/score", teacherToken, gin.H{
		"score": 4.5,
		"note":  "Cộng thêm điểm phúc khảo",
	})

	// Verify student received 2 notifications
	wStudentNotif := do(t, srv, "GET", "/api/notifications", studentToken, nil)
	var studentRes struct {
		Notifications []models.Notification `json:"notifications"`
		UnreadCount   int64                 `json:"unread_count"`
	}
	json.Unmarshal(wStudentNotif.Body.Bytes(), &studentRes)
	if studentRes.UnreadCount != 2 || len(studentRes.Notifications) != 2 {
		t.Fatalf("expected 2 unread notifications for student, got %d (len=%d)", studentRes.UnreadCount, len(studentRes.Notifications))
	}

	// 6. Student marks 1 notification as read
	firstNotifID := studentRes.Notifications[0].ID
	wRead := do(t, srv, "PATCH", fmt.Sprintf("/api/notifications/%d/read", firstNotifID), studentToken, nil)
	if wRead.Code != http.StatusOK {
		t.Fatalf("mark read failed: %d", wRead.Code)
	}

	// Verify unread count is now 1
	wCheck := do(t, srv, "GET", "/api/notifications", studentToken, nil)
	json.Unmarshal(wCheck.Body.Bytes(), &studentRes)
	if studentRes.UnreadCount != 1 {
		t.Errorf("expected 1 unread notification after marking one, got %d", studentRes.UnreadCount)
	}

	// 7. Student marks all as read
	wReadAll := do(t, srv, "PATCH", "/api/notifications/read-all", studentToken, nil)
	if wReadAll.Code != http.StatusOK {
		t.Fatalf("mark read-all failed: %d", wReadAll.Code)
	}

	// Verify unread count is now 0
	wCheckAll := do(t, srv, "GET", "/api/notifications", studentToken, nil)
	json.Unmarshal(wCheckAll.Body.Bytes(), &studentRes)
	if studentRes.UnreadCount != 0 {
		t.Errorf("expected 0 unread notifications after read-all, got %d", studentRes.UnreadCount)
	}
}

func TestSecurityMiddleware_HeadersAndBodyLimit(t *testing.T) {
	srv := setupTestServer(t)

	// Check Security Headers
	w := do(t, srv, "GET", "/health", "", nil)
	if w.Code != http.StatusOK {
		t.Fatalf("health check failed: %d", w.Code)
	}

	if w.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Errorf("expected X-Content-Type-Options: nosniff, got %s", w.Header().Get("X-Content-Type-Options"))
	}
	if w.Header().Get("X-Frame-Options") != "DENY" {
		t.Errorf("expected X-Frame-Options: DENY, got %s", w.Header().Get("X-Frame-Options"))
	}
	if w.Header().Get("Referrer-Policy") != "strict-origin-when-cross-origin" {
		t.Errorf("expected Referrer-Policy: strict-origin-when-cross-origin, got %s", w.Header().Get("Referrer-Policy"))
	}

	// Test 2MB body size limit rejection
	// Generate payload > 2MB
	largePayload := make([]byte, 2*1024*1024+1024)
	req := httptest.NewRequest("POST", "/api/auth/login", bytes.NewReader(largePayload))
	req.Header.Set("Content-Type", "application/json")
	wLarge := httptest.NewRecorder()
	srv.ServeHTTP(wLarge, req)
	if wLarge.Code != http.StatusBadRequest && wLarge.Code != http.StatusRequestEntityTooLarge {
		t.Errorf("expected request exceeding 2MB to be rejected with 400 or 413, got %d", wLarge.Code)
	}
}

func TestUserProfileAndDirectory(t *testing.T) {
	srv := setupTestServer(t)
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	// 1. Get initial profile
	wGet := do(t, srv, "GET", "/api/profile", studentToken, nil)
	if wGet.Code != http.StatusOK {
		t.Fatalf("get profile failed: %d %s", wGet.Code, wGet.Body.String())
	}

	// 2. Update profile
	avatar := "https://example.com/avatar.png"
	bio := "Sinh viên Khoa CNTT"
	dept := "Khoa Công nghệ Thông tin"
	code := "SV202601"
	wPut := do(t, srv, "PUT", "/api/profile", studentToken, gin.H{
		"avatar_url":   avatar,
		"bio":          bio,
		"department":   dept,
		"student_code": code,
	})
	if wPut.Code != http.StatusOK {
		t.Fatalf("update profile failed: %d %s", wPut.Code, wPut.Body.String())
	}

	// 3. Verify updated profile
	wCheck := do(t, srv, "GET", "/api/profile", studentToken, nil)
	var checkRes struct {
		User struct {
			AvatarURL   string `json:"avatar_url"`
			Bio         string `json:"bio"`
			Department  string `json:"department"`
			StudentCode string `json:"student_code"`
		} `json:"user"`
	}
	json.Unmarshal(wCheck.Body.Bytes(), &checkRes)
	if checkRes.User.Bio != bio || checkRes.User.StudentCode != code {
		t.Errorf("profile fields not updated properly: %+v", checkRes.User)
	}

	// 4. Directory search
	wDir := do(t, srv, "GET", "/api/users/directory?q=SV202601", studentToken, nil)
	if wDir.Code != http.StatusOK {
		t.Fatalf("directory search failed: %d %s", wDir.Code, wDir.Body.String())
	}
	var dirRes struct {
		Users []struct {
			ID          uint   `json:"id"`
			FullName    string `json:"full_name"`
			StudentCode string `json:"student_code"`
		} `json:"users"`
	}
	json.Unmarshal(wDir.Body.Bytes(), &dirRes)
	if len(dirRes.Users) == 0 || dirRes.Users[0].StudentCode != code {
		t.Errorf("directory search did not find user by student_code: %+v", dirRes.Users)
	}
}

func TestTeacher_UserRoleManagement(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	// Student ID 2 (student@test.com) promoted to teacher -> revokes old student session immediately
	wPromote := do(t, srv, "PATCH", "/api/teacher/users/2/role", teacherToken, gin.H{
		"role": "teacher",
	})
	if wPromote.Code != http.StatusOK {
		t.Fatalf("promote user failed: %d %s", wPromote.Code, wPromote.Body.String())
	}

	// Old JWT issued before role change must be revoked (401 AUTH_SESSION_REVOKED)
	wOldAfterPromote := do(t, srv, "GET", "/api/profile", studentToken, nil)
	if wOldAfterPromote.Code != http.StatusUnauthorized || parseJSON(t, wOldAfterPromote)["code"] != "AUTH_SESSION_REVOKED" {
		t.Fatalf("expected old token to be revoked (401 AUTH_SESSION_REVOKED) after promotion, got %d %s", wOldAfterPromote.Code, wOldAfterPromote.Body.String())
	}
	wOldTeacherRoute := do(t, srv, "GET", "/api/teacher/exams", studentToken, nil)
	if wOldTeacherRoute.Code != http.StatusUnauthorized || parseJSON(t, wOldTeacherRoute)["code"] != "AUTH_SESSION_REVOKED" {
		t.Fatalf("expected old token on teacher route to be revoked (401 AUTH_SESSION_REVOKED), got %d %s", wOldTeacherRoute.Code, wOldTeacherRoute.Body.String())
	}

	// Re-login returns fresh teacher role & grants teacher access
	promotedToken := loginUser(t, srv, "student@test.com", "123456")
	wPromotedAccess := do(t, srv, "GET", "/api/teacher/exams", promotedToken, nil)
	if wPromotedAccess.Code != http.StatusOK {
		t.Fatalf("expected re-logged promoted teacher JWT to access teacher route (200), got %d %s", wPromotedAccess.Code, wPromotedAccess.Body.String())
	}

	// Promoted teacher cannot demote the primary teacher (ID 1)
	wDemotePrimary := do(t, srv, "PATCH", "/api/teacher/users/1/role", promotedToken, gin.H{
		"role": "student",
	})
	if wDemotePrimary.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when demoting primary teacher, got %d %s", wDemotePrimary.Code, wDemotePrimary.Body.String())
	}

	// Revert ID 2 back to student -> revokes teacher session immediately
	wDemote := do(t, srv, "PATCH", "/api/teacher/users/2/role", teacherToken, gin.H{
		"role": "student",
	})
	if wDemote.Code != http.StatusOK {
		t.Fatalf("demote user failed: %d %s", wDemote.Code, wDemote.Body.String())
	}

	// Old teacher JWT must be revoked (401 AUTH_SESSION_REVOKED)
	wDemotedOld := do(t, srv, "GET", "/api/profile", promotedToken, nil)
	if wDemotedOld.Code != http.StatusUnauthorized || parseJSON(t, wDemotedOld)["code"] != "AUTH_SESSION_REVOKED" {
		t.Fatalf("expected demoted user's old JWT to be revoked (401 AUTH_SESSION_REVOKED), got %d %s", wDemotedOld.Code, wDemotedOld.Body.String())
	}

	// Re-login after demotion restores student session and rejects teacher routes with 403
	demotedToken := loginUser(t, srv, "student@test.com", "123456")
	wDemotedTeacherRoute := do(t, srv, "GET", "/api/teacher/exams", demotedToken, nil)
	if wDemotedTeacherRoute.Code != http.StatusForbidden {
		t.Fatalf("expected demoted user's new student JWT to be rejected on teacher route (403), got %d %s", wDemotedTeacherRoute.Code, wDemotedTeacherRoute.Body.String())
	}
	wDemotedStudentRoute := do(t, srv, "GET", "/api/student/exams/available", demotedToken, nil)
	if wDemotedStudentRoute.Code != http.StatusOK {
		t.Fatalf("expected demoted user's new student JWT to access student route (200), got %d %s", wDemotedStudentRoute.Code, wDemotedStudentRoute.Body.String())
	}

	// Cannot change own role
	wSelf := do(t, srv, "PATCH", "/api/teacher/users/1/role", teacherToken, gin.H{
		"role": "student",
	})
	if wSelf.Code != http.StatusForbidden {
		t.Errorf("expected 403 when changing own role, got %d", wSelf.Code)
	}
}

func TestClassroom_FullWorkflow(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	// 1. Teacher creates a classroom
	wCreate := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{
		"name":        "Lớp Lập trình Web Nâng cao",
		"description": "Lớp học thực hành phát triển ứng dụng Go + React",
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create class failed: %d %s", wCreate.Code, wCreate.Body.String())
	}

	var createRes struct {
		Class struct {
			ID   uint   `json:"id"`
			Code string `json:"code"`
			Name string `json:"name"`
		} `json:"class"`
	}
	json.Unmarshal(wCreate.Body.Bytes(), &createRes)
	classID := createRes.Class.ID
	classCode := createRes.Class.Code
	if classID == 0 || classCode == "" {
		t.Fatalf("invalid class created: %+v", createRes.Class)
	}

	// 2. Teacher updates classroom
	wUpdate := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/classes/%d", classID), teacherToken, gin.H{
		"description": "Mô tả đã cập nhật",
	})
	if wUpdate.Code != http.StatusOK {
		t.Fatalf("update class failed: %d", wUpdate.Code)
	}

	// 3. Student joins classroom using class code
	wJoin := do(t, srv, "POST", "/api/student/classes/join", studentToken, gin.H{
		"code": classCode,
	})
	if wJoin.Code != http.StatusOK {
		t.Fatalf("student join class failed: %d %s", wJoin.Code, wJoin.Body.String())
	}

	// 4. Joining again should return 409
	wJoinAgain := do(t, srv, "POST", "/api/student/classes/join", studentToken, gin.H{
		"code": classCode,
	})
	if wJoinAgain.Code != http.StatusConflict {
		t.Errorf("expected 409 on joining again, got %d", wJoinAgain.Code)
	}

	// 5. List classes for teacher and student
	wTeacherList := do(t, srv, "GET", "/api/classes", teacherToken, nil)
	if wTeacherList.Code != http.StatusOK {
		t.Fatalf("teacher list classes failed: %d", wTeacherList.Code)
	}

	wStudentList := do(t, srv, "GET", "/api/classes", studentToken, nil)
	if wStudentList.Code != http.StatusOK {
		t.Fatalf("student list classes failed: %d", wStudentList.Code)
	}

	// 6. Get class detail
	wDetail := do(t, srv, "GET", fmt.Sprintf("/api/classes/%d", classID), studentToken, nil)
	if wDetail.Code != http.StatusOK {
		t.Fatalf("get class detail failed: %d %s", wDetail.Code, wDetail.Body.String())
	}

	// 7. Teacher removes member
	wRemove := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/classes/%d/members/2", classID), teacherToken, nil)
	if wRemove.Code != http.StatusOK {
		t.Fatalf("remove member failed: %d", wRemove.Code)
	}

	// 8. Teacher re-adds member by email
	studentEmail := "student@test.com"
	wAdd := do(t, srv, "POST", fmt.Sprintf("/api/teacher/classes/%d/members", classID), teacherToken, gin.H{
		"email": studentEmail,
	})
	if wAdd.Code != http.StatusCreated {
		t.Fatalf("add member by email failed: %d %s", wAdd.Code, wAdd.Body.String())
	}

	// 9. Teacher deletes class
	wDelete := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/classes/%d", classID), teacherToken, nil)
	if wDelete.Code != http.StatusOK {
		t.Fatalf("delete class failed: %d", wDelete.Code)
	}
}

func TestTeacher_ClassGradebook(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	// 1. Teacher creates classroom
	wCreate := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{
		"name":        "Lớp Khảo thí An toàn thông tin",
		"description": "Lớp thực hành bảo mật hệ thống",
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create class failed: %d %s", wCreate.Code, wCreate.Body.String())
	}
	var createRes struct {
		Class struct {
			ID   uint   `json:"id"`
			Code string `json:"code"`
		} `json:"class"`
	}
	json.Unmarshal(wCreate.Body.Bytes(), &createRes)
	classID := createRes.Class.ID

	// 2. Student joins classroom
	wJoin := do(t, srv, "POST", "/api/student/classes/join", studentToken, gin.H{
		"code": createRes.Class.Code,
	})
	if wJoin.Code != http.StatusOK {
		t.Fatalf("student join class failed: %d", wJoin.Code)
	}

	// 3. Link seeded exam to this classroom
	var exam models.Exam
	testDB.Where("exam_code = ?", "IT2026").First(&exam)
	testDB.Model(&exam).Update("classroom_id", classID)

	// 4. Student takes and completes exam
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", exam.ID), studentToken, map[string]bool{"confirmed": true})
	if wStart.Code == http.StatusOK {
		attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))
		do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, map[string]interface{}{})
	}

	// 5. Teacher fetches Gradebook
	wGradebook := do(t, srv, "GET", fmt.Sprintf("/api/teacher/classes/%d/gradebook", classID), teacherToken, nil)
	if wGradebook.Code != http.StatusOK {
		t.Fatalf("get gradebook failed: %d %s", wGradebook.Code, wGradebook.Body.String())
	}

	var gradebookRes struct {
		ClassID   uint   `json:"class_id"`
		ClassName string `json:"class_name"`
		ClassCode string `json:"class_code"`
		Exams     []struct {
			ID       uint   `json:"id"`
			ExamCode string `json:"exam_code"`
			Title    string `json:"title"`
		} `json:"exams"`
		Students []struct {
			StudentID    uint    `json:"student_id"`
			FullName     string  `json:"full_name"`
			Email        string  `json:"email"`
			AverageScore float64 `json:"average_score"`
			AcademicRank string  `json:"academic_rank"`
		} `json:"students"`
		Summary struct {
			TotalStudents int     `json:"total_students"`
			TotalExams    int     `json:"total_exams"`
			ClassAverage  float64 `json:"class_average"`
		} `json:"summary"`
	}
	json.Unmarshal(wGradebook.Body.Bytes(), &gradebookRes)

	if gradebookRes.ClassID != classID {
		t.Errorf("expected class_id %d, got %d", classID, gradebookRes.ClassID)
	}
	if len(gradebookRes.Students) == 0 {
		t.Errorf("expected at least 1 student in gradebook, got 0")
	}
	if len(gradebookRes.Exams) == 0 {
		t.Errorf("expected at least 1 exam linked to class, got 0")
	}

	// 6. Security & Authorization check:
	// - Student cannot access teacher gradebook (403 Forbidden)
	wStudentAccess := do(t, srv, "GET", fmt.Sprintf("/api/teacher/classes/%d/gradebook", classID), studentToken, nil)
	if wStudentAccess.Code != http.StatusForbidden {
		t.Errorf("expected 403 when student accesses teacher gradebook, got %d", wStudentAccess.Code)
	}

	// - Another teacher cannot access gradebook of a classroom they do not own (404/403)
	otherHash, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.DefaultCost)
	otherTeacherUser := models.User{
		Email:        "other_teacher@test.com",
		PasswordHash: string(otherHash),
		FullName:     "Giảng viên Khác",
		Role:         "teacher",
	}
	testDB.Where("email = ?", otherTeacherUser.Email).FirstOrCreate(&otherTeacherUser)
	otherTeacherToken := loginUser(t, srv, "other_teacher@test.com", "123456")

	wOtherTeacher := do(t, srv, "GET", fmt.Sprintf("/api/teacher/classes/%d/gradebook", classID), otherTeacherToken, nil)
	if wOtherTeacher.Code != http.StatusNotFound {
		t.Errorf("expected 404/403 when non-owner teacher accesses gradebook, got %d", wOtherTeacher.Code)
	}

	// Clean up
	testDB.Model(&exam).Update("classroom_id", nil)
	testDB.Delete(&models.Classroom{}, classID)
}

func TestSwagger_UIAndDocJSON(t *testing.T) {
	srv := setupTestServer(t)

	wUI := do(t, srv, "GET", "/swagger/index.html", "", nil)
	if wUI.Code != http.StatusOK {
		t.Fatalf("GET /swagger/index.html: want 200, got %d", wUI.Code)
	}

	wDoc := do(t, srv, "GET", "/swagger/doc.json", "", nil)
	if wDoc.Code != http.StatusOK {
		t.Fatalf("GET /swagger/doc.json: want 200, got %d", wDoc.Code)
	}
	doc := parseJSON(t, wDoc)
	paths, ok := doc["paths"].(map[string]interface{})
	if !ok || len(paths) < 40 {
		t.Fatalf("expected generated swagger paths >= 40, got %d", len(paths))
	}
}

func TestRegression_UpdateScoreZeroAndValidation(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	var exam models.Exam
	testDB.Where("exam_code = ?", "IT2026").First(&exam)

	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", exam.ID), studentToken, map[string]bool{"confirmed": true})
	if wStart.Code != http.StatusOK {
		t.Fatalf("start exam: want 200, got %d — %s", wStart.Code, wStart.Body)
	}
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))

	// Updating score while still in_progress must fail with 409
	wInProgress := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/attempts/%d/score", attemptID), teacherToken, gin.H{
		"score": 4.0,
		"note":  "Chưa nộp bài",
	})
	if wInProgress.Code != http.StatusConflict {
		t.Fatalf("update score in_progress: want 409, got %d — %s", wInProgress.Code, wInProgress.Body)
	}

	wSub := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, gin.H{})
	if wSub.Code != http.StatusOK {
		t.Fatalf("submit exam: want 200, got %d — %s", wSub.Code, wSub.Body)
	}

	// Negative score must fail with 400
	wNeg := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/attempts/%d/score", attemptID), teacherToken, gin.H{
		"score": -1,
	})
	if wNeg.Code != http.StatusBadRequest {
		t.Fatalf("negative score: want 400, got %d — %s", wNeg.Code, wNeg.Body)
	}

	// Score of 0 must succeed
	wZero := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/attempts/%d/score", attemptID), teacherToken, gin.H{
		"score": 0,
		"note":  "Điểm 0 sau rà soát",
	})
	if wZero.Code != http.StatusOK {
		t.Fatalf("update score to 0: want 200, got %d — %s", wZero.Code, wZero.Body)
	}
	attemptRes := parseJSON(t, wZero)["attempt"].(map[string]interface{})
	if attemptRes["score"].(float64) != 0 {
		t.Fatalf("expected score 0, got %v", attemptRes["score"])
	}
	if attemptRes["teacher_note"] != "Điểm 0 sau rà soát" {
		t.Fatalf("expected teacher_note propagated from note, got %v", attemptRes["teacher_note"])
	}
}

func TestRegression_ExamValidationUnlinkAndQuestionOrdering(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")

	// Create other teacher and classroom to verify classroom ownership validation
	otherHash, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.DefaultCost)
	otherTeacher := models.User{Email: "other-owner@test.com", PasswordHash: string(otherHash), FullName: "Other Owner", Role: models.RoleTeacher}
	testDB.Create(&otherTeacher)
	otherClass := models.Classroom{Name: "Other Class", Code: "OTH001", TeacherID: otherTeacher.ID}
	testDB.Create(&otherClass)

	now := time.Now()
	// Zero duration -> 400
	wBadDur := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title": "Bad Duration Exam", "duration": 0,
		"start_time": now.Add(time.Minute), "end_time": now.Add(time.Hour),
	})
	if wBadDur.Code != http.StatusBadRequest {
		t.Fatalf("zero duration: want 400, got %d", wBadDur.Code)
	}

	// Foreign classroom -> 400
	wForeignClass := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title": "Foreign Class Exam", "duration": 30,
		"start_time": now.Add(time.Minute), "end_time": now.Add(time.Hour),
		"classroom_id": otherClass.ID,
	})
	if wForeignClass.Code != http.StatusBadRequest {
		t.Fatalf("foreign classroom: want 400, got %d", wForeignClass.Code)
	}

	// Own classroom
	wCls := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{"name": "Own Class"})
	if wCls.Code != http.StatusCreated {
		t.Fatalf("create own class: want 201, got %d", wCls.Code)
	}
	ownClassID := uint(parseJSON(t, wCls)["class"].(map[string]interface{})["id"].(float64))

	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title": "Valid Exam", "duration": 30,
		"start_time": now.Add(-time.Minute), "end_time": now.Add(time.Hour),
		"classroom_id": ownClassID,
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create valid exam: want 201, got %d — %s", wCreate.Code, wCreate.Body)
	}
	examID := uint(parseJSON(t, wCreate)["exam"].(map[string]interface{})["id"].(float64))

	// Publishing empty exam via PUT status must fail with 422
	wEmptyPub := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, gin.H{"status": "published"})
	if wEmptyPub.Code != http.StatusUnprocessableEntity {
		t.Fatalf("publish empty exam via PUT: want 422, got %d — %s", wEmptyPub.Code, wEmptyPub.Body)
	}

	// Invalid end_time via PUT must fail with 400
	wBadTime := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, gin.H{
		"end_time": now.Add(-10 * time.Minute),
	})
	if wBadTime.Code != http.StatusBadRequest {
		t.Fatalf("invalid end_time via PUT: want 400, got %d — %s", wBadTime.Code, wBadTime.Body)
	}

	// Unlink classroom via classroom_id: 0
	wUnlink := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, gin.H{"classroom_id": 0})
	if wUnlink.Code != http.StatusOK {
		t.Fatalf("unlink classroom: want 200, got %d — %s", wUnlink.Code, wUnlink.Body)
	}
	if parseJSON(t, wUnlink)["exam"].(map[string]interface{})["classroom_id"] != nil {
		t.Fatalf("expected classroom_id to be nil after unlinking, got %v", wUnlink.Body)
	}

	// Invalid correct_option -> 400
	wBadOpt := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{{
			"prompt": "Q1", "option_a": "1", "option_b": "2", "option_c": "3", "option_d": "4", "correct_option": "Z",
		}},
	})
	if wBadOpt.Code != http.StatusBadRequest {
		t.Fatalf("invalid correct_option: want 400, got %d", wBadOpt.Code)
	}

	// Two separate batches -> monotonic sort_order 1, 2
	do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{{
			"prompt": "Q1", "option_a": "1", "option_b": "2", "option_c": "3", "option_d": "4", "correct_option": "A",
		}},
	})
	wQ2 := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{{
			"prompt": "Q2", "option_a": "1", "option_b": "2", "option_c": "3", "option_d": "4", "correct_option": "B",
		}},
	})
	if wQ2.Code != http.StatusCreated {
		t.Fatalf("add Q2: want 201, got %d", wQ2.Code)
	}
	q2 := parseJSON(t, wQ2)["questions"].([]interface{})[0].(map[string]interface{})
	if int(q2["sort_order"].(float64)) != 2 {
		t.Fatalf("expected monotonic sort_order=2 for second batch, got %v", q2["sort_order"])
	}
}

func TestRegression_LookupExamClassroomRestrictionAndAutoSubmit(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	otherHash, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.DefaultCost)
	outsider := models.User{Email: "outsider-lookup@test.com", PasswordHash: string(otherHash), FullName: "Outsider", Role: models.RoleStudent}
	testDB.Create(&outsider)
	outsiderToken := loginUser(t, srv, "outsider-lookup@test.com", "123456")

	wCls := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{"name": "Private Exam Class"})
	clsBody := parseJSON(t, wCls)["class"].(map[string]interface{})
	classID := uint(clsBody["id"].(float64))
	classCode := clsBody["code"].(string)

	// Enroll only student@test.com
	wJoin := do(t, srv, "POST", "/api/student/classes/join", studentToken, gin.H{"code": classCode})
	if wJoin.Code != http.StatusOK {
		t.Fatalf("join class: want 200, got %d", wJoin.Code)
	}

	now := time.Now()
	wExam := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title": "Private Quiz", "duration": 10,
		"start_time": now.Add(-5 * time.Minute), "end_time": now.Add(time.Hour),
		"classroom_id": classID,
	})
	examObj := parseJSON(t, wExam)["exam"].(map[string]interface{})
	examID := uint(examObj["id"].(float64))
	examCode := examObj["exam_code"].(string)

	do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{{
			"prompt": "Private Q1", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A",
		}},
	})
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)

	// Unenrolled student cannot lookup classroom exam (403)
	wOut := do(t, srv, "GET", "/api/student/exams/lookup?code="+examCode, outsiderToken, nil)
	if wOut.Code != http.StatusForbidden {
		t.Fatalf("outsider lookup private exam: want 403, got %d — %s", wOut.Code, wOut.Body)
	}

	// Enrolled student starts exam, then time expires in DB
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	if wStart.Code != http.StatusOK {
		t.Fatalf("start private exam: want 200, got %d", wStart.Code)
	}
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))
	testDB.Model(&models.ExamAttempt{}).Where("id = ?", attemptID).Update("started_at", now.Add(-20*time.Minute))

	// Lookup auto-submits expired in_progress attempt so attempt_status="submitted" and result returns 200
	wLookup := do(t, srv, "GET", "/api/student/exams/lookup?code="+examCode, studentToken, nil)
	if wLookup.Code != http.StatusOK {
		t.Fatalf("enrolled lookup: want 200, got %d — %s", wLookup.Code, wLookup.Body)
	}
	lookupData := parseJSON(t, wLookup)
	if lookupData["attempt_status"] != "submitted" {
		t.Fatalf("expected auto-submitted attempt_status='submitted', got %v", lookupData["attempt_status"])
	}
	wRes := do(t, srv, "GET", fmt.Sprintf("/api/student/attempts/%d/result", attemptID), studentToken, nil)
	if wRes.Code != http.StatusOK {
		t.Fatalf("result after lookup auto-submit: want 200, got %d — %s", wRes.Code, wRes.Body)
	}
}

func TestRegression_GradebookScaling(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	wCreate := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{"name": "Scale Test Class"})
	clsObj := parseJSON(t, wCreate)["class"].(map[string]interface{})
	classID := uint(clsObj["id"].(float64))
	do(t, srv, "POST", "/api/student/classes/join", studentToken, gin.H{"code": clsObj["code"].(string)})

	// Seeded IT2026 has 5 questions * 1.0 = 5.0 total points
	var exam models.Exam
	testDB.Where("exam_code = ?", "IT2026").First(&exam)
	testDB.Model(&exam).Update("classroom_id", classID)
	defer testDB.Model(&exam).Update("classroom_id", nil)

	var questions []models.Question
	testDB.Where("exam_id = ?", exam.ID).Find(&questions)

	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", exam.ID), studentToken, gin.H{"confirmed": true})
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))

	ansPayload := make([]gin.H, 0, len(questions))
	for _, q := range questions {
		ansPayload = append(ansPayload, gin.H{"question_id": q.ID, "chosen_option": q.CorrectOption})
	}
	wSub := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, gin.H{"answers": ansPayload})
	if wSub.Code != http.StatusOK {
		t.Fatalf("submit perfect exam: want 200, got %d", wSub.Code)
	}

	wGB := do(t, srv, "GET", fmt.Sprintf("/api/teacher/classes/%d/gradebook", classID), teacherToken, nil)
	if wGB.Code != http.StatusOK {
		t.Fatalf("get gradebook: want 200, got %d — %s", wGB.Code, wGB.Body)
	}
	gb := parseJSON(t, wGB)
	exams := gb["exams"].([]interface{})
	if exams[0].(map[string]interface{})["max_points"].(float64) != 5 {
		t.Fatalf("expected exam max_points=5, got %v", exams[0])
	}
	stRow := gb["students"].([]interface{})[0].(map[string]interface{})
	if stRow["average_score"].(float64) != 10 {
		t.Fatalf("expected scaled average_score=10 for 5/5 score, got %v", stRow["average_score"])
	}
	if stRow["academic_rank"] != "Xuất sắc" {
		t.Fatalf("expected academic_rank='Xuất sắc', got %v", stRow["academic_rank"])
	}
}

func TestPagination_ListEndpoints(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	// Create 3 classrooms to test multi-page pagination on GET /api/classes
	for i := 1; i <= 3; i++ {
		w := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{
			"name": fmt.Sprintf("Paginated Class %d", i),
		})
		if w.Code != http.StatusCreated {
			t.Fatalf("create class %d failed: %d %s", i, w.Code, w.Body.String())
		}
	}

	// Page 1, size 2 -> 2 items, total >= 3, total_pages >= 2
	wPage1 := do(t, srv, "GET", "/api/classes?page=1&page_size=2", teacherToken, nil)
	if wPage1.Code != http.StatusOK {
		t.Fatalf("classes page 1: want 200, got %d (%s)", wPage1.Code, wPage1.Body.String())
	}
	res1 := parseJSON(t, wPage1)
	classes1 := res1["classes"].([]interface{})
	pag1 := res1["pagination"].(map[string]interface{})
	if len(classes1) != 2 {
		t.Fatalf("classes page 1 len = %d, want 2", len(classes1))
	}
	totalClasses := int(pag1["total"].(float64))
	if totalClasses < 3 || int(pag1["page"].(float64)) != 1 || int(pag1["page_size"].(float64)) != 2 || int(pag1["total_pages"].(float64)) < 2 {
		t.Fatalf("unexpected classes page 1 pagination: %+v", pag1)
	}

	// Page 2, size 2 -> remaining items
	wPage2 := do(t, srv, "GET", "/api/classes?page=2&page_size=2", teacherToken, nil)
	if wPage2.Code != http.StatusOK {
		t.Fatalf("classes page 2: want 200, got %d", wPage2.Code)
	}
	res2 := parseJSON(t, wPage2)
	classes2 := res2["classes"].([]interface{})
	if len(classes2) != totalClasses-2 {
		t.Fatalf("classes page 2 len = %d, want %d", len(classes2), totalClasses-2)
	}

	// Invalid pagination query -> 400
	wBadPage := do(t, srv, "GET", "/api/classes?page=0", teacherToken, nil)
	if wBadPage.Code != http.StatusBadRequest {
		t.Fatalf("page=0: want 400, got %d", wBadPage.Code)
	}
	wBadSize := do(t, srv, "GET", "/api/classes?page_size=101", teacherToken, nil)
	if wBadSize.Code != http.StatusBadRequest {
		t.Fatalf("page_size=101: want 400, got %d", wBadSize.Code)
	}

	// Directory pagination
	wDir := do(t, srv, "GET", "/api/users/directory?page=1&page_size=1", studentToken, nil)
	if wDir.Code != http.StatusOK {
		t.Fatalf("directory page 1: want 200, got %d", wDir.Code)
	}
	dirRes := parseJSON(t, wDir)
	if len(dirRes["users"].([]interface{})) != 1 {
		t.Fatalf("directory page_size=1 expected 1 user, got %d", len(dirRes["users"].([]interface{})))
	}
	dirPag := dirRes["pagination"].(map[string]interface{})
	if int(dirPag["total"].(float64)) < 2 || int(dirPag["total_pages"].(float64)) < 2 {
		t.Fatalf("unexpected directory pagination: %+v", dirPag)
	}

	// Teacher exams, teacher students, notifications, available exams all return pagination metadata
	for _, tc := range []struct {
		url   string
		token string
	}{
		{"/api/teacher/exams?page=1&page_size=5", teacherToken},
		{"/api/teacher/students?page=1&page_size=5", teacherToken},
		{"/api/teacher/audit-logs?page=1&page_size=5", teacherToken},
		{"/api/notifications?page=1&page_size=5", studentToken},
		{"/api/student/exams/available?page=1&page_size=5", studentToken},
		{"/api/student/attempts?page=1&page_size=5", studentToken},
	} {
		w := do(t, srv, "GET", tc.url, tc.token, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s: want 200, got %d (%s)", tc.url, w.Code, w.Body.String())
		}
		body := parseJSON(t, w)
		pag, ok := body["pagination"].(map[string]interface{})
		if !ok || int(pag["page"].(float64)) != 1 || int(pag["page_size"].(float64)) != 5 {
			t.Fatalf("GET %s missing/invalid pagination: %+v", tc.url, body["pagination"])
		}
	}
}

func TestErrorCatalog_HTTPStatusCodes_And_I18n(t *testing.T) {
	srv := setupTestServer(t)

	doLang := func(method, path, token, acceptLang string, body interface{}) *httptest.ResponseRecorder {
		var reader *bytes.Reader
		if body != nil {
			b, _ := json.Marshal(body)
			reader = bytes.NewReader(b)
		} else {
			reader = bytes.NewReader(nil)
		}
		req := httptest.NewRequest(method, path, reader)
		if body != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		if acceptLang != "" {
			req.Header.Set("Accept-Language", acceptLang)
		}
		w := httptest.NewRecorder()
		srv.ServeHTTP(w, req)
		return w
	}

	// 1. Accept-Language default (vi) vs explicit vi vs explicit en on 401 & 404 & 201
	wDefault := doLang("POST", "/api/auth/login", "", "", gin.H{"email": "teacher@test.com", "password": "wrongpassword"})
	if wDefault.Code != http.StatusUnauthorized {
		t.Fatalf("login wrong pass default: want 401, got %d", wDefault.Code)
	}
	if wDefault.Header().Get("Content-Language") != "vi" {
		t.Errorf("default Content-Language = %q, want vi", wDefault.Header().Get("Content-Language"))
	}
	resDefault := parseJSON(t, wDefault)
	if resDefault["code"] != "AUTH_INVALID_CREDENTIALS" || resDefault["error"] != "Email hoặc mật khẩu không chính xác" {
		t.Errorf("unexpected default VI 401 payload: %+v", resDefault)
	}
	if resDefault["request_id"] == "" || resDefault["trace_id"] == "" {
		t.Errorf("expected request_id and trace_id on 401 payload: %+v", resDefault)
	}

	wEN := doLang("POST", "/api/auth/login", "", "en-US,en;q=0.9", gin.H{"email": "teacher@test.com", "password": "wrongpassword"})
	if wEN.Code != http.StatusUnauthorized || wEN.Header().Get("Content-Language") != "en" {
		t.Fatalf("login wrong pass EN: status=%d lang=%q", wEN.Code, wEN.Header().Get("Content-Language"))
	}
	resEN := parseJSON(t, wEN)
	if resEN["error"] != "Invalid email or password" {
		t.Errorf("unexpected EN 401 error = %q", resEN["error"])
	}

	// Register localized success message (VI vs EN)
	wRegVI := doLang("POST", "/api/auth/register", "", "vi", gin.H{
		"full_name": "Sinh Viên VI", "email": "i18n-vi@test.com", "password": "password123",
	})
	if wRegVI.Code != http.StatusCreated || parseJSON(t, wRegVI)["message"] != "Đăng ký tài khoản thành công" {
		t.Fatalf("register VI failed: %d %s", wRegVI.Code, wRegVI.Body.String())
	}
	wRegEN := doLang("POST", "/api/auth/register", "", "en", gin.H{
		"full_name": "Student EN", "email": "i18n-en@test.com", "password": "password123",
	})
	if wRegEN.Code != http.StatusCreated || parseJSON(t, wRegEN)["message"] != "Registration successful" {
		t.Fatalf("register EN failed: %d %s", wRegEN.Code, wRegEN.Body.String())
	}

	// 2. CORS Allow-Headers includes Accept-Language
	reqPreflight := httptest.NewRequest(http.MethodOptions, "/api/auth/login", nil)
	reqPreflight.Header.Set("Origin", "http://localhost:5173")
	reqPreflight.Header.Set("Access-Control-Request-Method", "POST")
	reqPreflight.Header.Set("Access-Control-Request-Headers", "Accept-Language, Content-Type")
	wPreflight := httptest.NewRecorder()
	srv.ServeHTTP(wPreflight, reqPreflight)
	if !strings.Contains(strings.ToLower(wPreflight.Header().Get("Access-Control-Allow-Headers")), "accept-language") {
		t.Errorf("CORS Access-Control-Allow-Headers missing Accept-Language: %q", wPreflight.Header().Get("Access-Control-Allow-Headers"))
	}

	// 3. Body > 2MB returns 413 Payload Too Large with code + request_id + trace_id
	oversizedJSON := []byte(`{"email":"teacher@test.com","password":"` + strings.Repeat("a", 2*1024*1024+128) + `"}`)
	reqBig := httptest.NewRequest(http.MethodPost, "/api/auth/login", bytes.NewReader(oversizedJSON))
	reqBig.Header.Set("Content-Type", "application/json")
	reqBig.Header.Set("Accept-Language", "en")
	wBig := httptest.NewRecorder()
	srv.ServeHTTP(wBig, reqBig)
	if wBig.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized JSON body: want 413, got %d (%s)", wBig.Code, wBig.Body.String())
	}
	resBig := parseJSON(t, wBig)
	if resBig["code"] != "PAYLOAD_TOO_LARGE" || resBig["request_id"] == "" || resBig["trace_id"] == "" {
		t.Errorf("unexpected 413 response: %+v", resBig)
	}

	// 4. ErrPermissionDenied returns 403 Forbidden (not 404) when Teacher B tries to edit/delete Teacher A's question or attempt
	teacherAToken := loginUser(t, srv, "teacher@test.com", "123456")
	otherHash, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.DefaultCost)
	teacherB := models.User{Email: "teacher-b-403@test.com", PasswordHash: string(otherHash), FullName: "Teacher B", Role: models.RoleTeacher}
	testDB.Create(&teacherB)
	teacherBToken := loginUser(t, srv, "teacher-b-403@test.com", "123456")

	now := time.Now()
	wExam := do(t, srv, "POST", "/api/teacher/exams", teacherAToken, gin.H{
		"title": "Exam Owned By A", "duration": 30,
		"start_time": now.Add(-time.Minute), "end_time": now.Add(time.Hour),
	})
	examID := uint(parseJSON(t, wExam)["exam"].(map[string]interface{})["id"].(float64))
	wQ := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherAToken, gin.H{
		"questions": []gin.H{{
			"prompt": "Q1?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 1,
		}},
	})
	qID := uint(parseJSON(t, wQ)["questions"].([]interface{})[0].(map[string]interface{})["id"].(float64))

	// Teacher B tries to update/delete Teacher A's question -> 403 PERMISSION_DENIED
	wEditQ := doLang("PUT", fmt.Sprintf("/api/teacher/questions/%d", qID), teacherBToken, "en", gin.H{
		"prompt": "Hijack?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 1,
	})
	if wEditQ.Code != http.StatusForbidden || parseJSON(t, wEditQ)["code"] != "PERMISSION_DENIED" {
		t.Fatalf("foreign update question: want 403 PERMISSION_DENIED, got %d (%s)", wEditQ.Code, wEditQ.Body.String())
	}
	wDelQ := doLang("DELETE", fmt.Sprintf("/api/teacher/questions/%d", qID), teacherBToken, "vi", nil)
	if wDelQ.Code != http.StatusForbidden || parseJSON(t, wDelQ)["code"] != "PERMISSION_DENIED" {
		t.Fatalf("foreign delete question: want 403 PERMISSION_DENIED, got %d (%s)", wDelQ.Code, wDelQ.Body.String())
	}

	// Publish & let student start, then Teacher B tries to update score / reset -> 403 PERMISSION_DENIED
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherAToken, nil)
	studentToken := loginUser(t, srv, "student@test.com", "123456")
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))

	wScore := doLang("PATCH", fmt.Sprintf("/api/teacher/attempts/%d/score", attemptID), teacherBToken, "en", gin.H{"score": 5})
	if wScore.Code != http.StatusForbidden || parseJSON(t, wScore)["code"] != "PERMISSION_DENIED" {
		t.Fatalf("foreign update score: want 403 PERMISSION_DENIED, got %d (%s)", wScore.Code, wScore.Body.String())
	}
	wReset := doLang("DELETE", fmt.Sprintf("/api/teacher/attempts/%d", attemptID), teacherBToken, "en", nil)
	if wReset.Code != http.StatusForbidden || parseJSON(t, wReset)["code"] != "PERMISSION_DENIED" {
		t.Fatalf("foreign reset attempt: want 403 PERMISSION_DENIED, got %d (%s)", wReset.Code, wReset.Body.String())
	}

	// 5. AutoSubmittedErrorResponse (409) includes request_id, trace_id, code, auto_submitted and localized error
	testDB.Model(&models.ExamAttempt{}).Where("id = ?", attemptID).
		Update("started_at", time.Now().Add(-2*time.Hour))
	wLateSave := doLang("POST", fmt.Sprintf("/api/student/attempts/%d/save", attemptID), studentToken, "en", gin.H{
		"question_id": qID, "chosen_option": "A",
	})
	if wLateSave.Code != http.StatusConflict {
		t.Fatalf("late save: want 409, got %d (%s)", wLateSave.Code, wLateSave.Body.String())
	}
	resLate := parseJSON(t, wLateSave)
	if resLate["auto_submitted"] != true || resLate["code"] != "EXAM_SUBMISSION_WINDOW_CLOSED" ||
		resLate["request_id"] == "" || resLate["trace_id"] == "" ||
		resLate["error"] != "Time is up. Your exam has been automatically submitted." {
		t.Errorf("unexpected 409 AutoSubmittedErrorResponse: %+v", resLate)
	}
}

func TestTraceID_PropagatesToGormAndLogs(t *testing.T) {
	var logBuf bytes.Buffer
	appLog := applogger.NewFromWriter("debug", "json", &logBuf)

	dbPath := fmt.Sprintf("file:trace_%d?mode=memory&cache=shared&_foreign_keys=on", time.Now().UnixNano())
	db, err := gorm.Open(sqlite.Dialector{DriverName: "sqlite3_test", DSN: dbPath}, &gorm.Config{
		Logger: applogger.NewGormLogger(appLog, 200*time.Millisecond, "debug"),
	})
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	t.Setenv("JWT_SECRET", testJWTSecret)
	cfg := config.LoadFromEnv()
	config.EnableSQLitePragmas(db, cfg.Database.BusyTimeoutMs)
	if err := models.Migrate(db); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	models.SeedData(db)

	// Clear startup logs so we only inspect logs generated by the HTTP request below.
	logBuf.Reset()

	gin.SetMode(gin.TestMode)
	srv := server.NewWithLogger(cfg, db, appLog)

	body := bytes.NewBufferString(`{"email":"student@test.com","password":"123456"}`)
	req := httptest.NewRequest(http.MethodPost, "/api/auth/login", body)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set(middleware.TraceIDHeader, "trace-e2e-999")
	w := httptest.NewRecorder()
	srv.Engine().ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("login failed: status=%d body=%s", w.Code, w.Body.String())
	}
	if w.Header().Get(middleware.TraceIDHeader) != "trace-e2e-999" || w.Header().Get(middleware.RequestIDHeader) != "trace-e2e-999" {
		t.Fatalf("expected trace headers trace-e2e-999, got trace=%q req=%q", w.Header().Get(middleware.TraceIDHeader), w.Header().Get(middleware.RequestIDHeader))
	}

	var sawGormTrace, sawHTTPTrace bool
	for _, line := range strings.Split(strings.TrimSpace(logBuf.String()), "\n") {
		if strings.TrimSpace(line) == "" {
			continue
		}
		var rec map[string]interface{}
		if err := json.Unmarshal([]byte(line), &rec); err != nil {
			t.Fatalf("invalid json log line %q: %v", line, err)
		}
		if rec["trace_id"] == "trace-e2e-999" {
			if rec["component"] == "gorm" {
				sawGormTrace = true
			}
			if rec["msg"] == "HTTP 2xx success" && rec["response_class"] == "2xx" && rec["response_code"] == "SUCCESS_OK" {
				sawHTTPTrace = true
			}
		}
	}
	if !sawGormTrace {
		t.Errorf("expected GORM SQL log with trace_id=trace-e2e-999, logs:\n%s", logBuf.String())
	}
	if !sawHTTPTrace {
		t.Errorf("expected HTTP request log with trace_id=trace-e2e-999, logs:\n%s", logBuf.String())
	}
}
