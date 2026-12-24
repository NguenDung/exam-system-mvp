package main

import (
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"exam-system-mvp/config"
	"exam-system-mvp/logger"
	"exam-system-mvp/middleware"
	"exam-system-mvp/models"
	"exam-system-mvp/response"
	"exam-system-mvp/server"
	"exam-system-mvp/utils"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
)

var (
	uuidV7Pattern    = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`)
	classCodePattern = regexp.MustCompile(`^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$`)
)

func TestReviewFixes_SuccessResponseCodesAndHeaders(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")

	// 200 OK endpoint must expose canonical code + X-Response-Code + request_id + trace_id.
	wList := do(t, srv, "GET", "/api/teacher/exams?page=1&page_size=5", teacherToken, nil)
	if wList.Code != http.StatusOK {
		t.Fatalf("list exams: want 200, got %d (%s)", wList.Code, wList.Body.String())
	}
	if hdr := wList.Header().Get(response.ResponseCodeHeader); hdr != response.CodeOK {
		t.Fatalf("expected X-Response-Code=%q, got %q", response.CodeOK, hdr)
	}
	listBody := parseJSON(t, wList)
	if listBody["code"] != response.CodeOK {
		t.Fatalf("expected JSON code=%q, got %v", response.CodeOK, listBody["code"])
	}
	if listBody["request_id"] == "" || listBody["trace_id"] == "" {
		t.Fatalf("expected non-empty request_id and trace_id in 200 payload: %+v", listBody)
	}

	// 201 Created endpoint must expose SUCCESS_CREATED.
	wCreate := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{
		"name":        "Response Code Verification Class",
		"description": "Verifying 201 SUCCESS_CREATED",
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create class: want 201, got %d (%s)", wCreate.Code, wCreate.Body.String())
	}
	if hdr := wCreate.Header().Get(response.ResponseCodeHeader); hdr != response.CodeCreated {
		t.Fatalf("expected X-Response-Code=%q, got %q", response.CodeCreated, hdr)
	}
	createBody := parseJSON(t, wCreate)
	if createBody["code"] != response.CodeCreated {
		t.Fatalf("expected JSON code=%q, got %v", response.CodeCreated, createBody["code"])
	}
}

func TestReviewFixes_ClassroomUUIDJoinAndRotation(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	student1Token := loginUser(t, srv, "student@test.com", "123456")

	// Create a second student to test post-rotation UUID join.
	hash, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.MinCost)
	student2 := models.User{
		Email:        "uuid_join_student2@test.com",
		PasswordHash: string(hash),
		FullName:     "UUID Student 2",
		Role:         models.RoleStudent,
		TokenVersion: 1,
	}
	if err := testDB.Create(&student2).Error; err != nil {
		t.Fatalf("create student2: %v", err)
	}
	student2Token := loginUser(t, srv, "uuid_join_student2@test.com", "123456")

	// 1. Create class -> must receive valid RFC 9562 UUID v7 invite_token alongside 8-char Base32 code.
	wCreate := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{
		"name":        "Network Security UUID Class",
		"description": "Supports joining by 8-char Base32 code or RFC 9562 UUID v7",
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create class: want 201, got %d (%s)", wCreate.Code, wCreate.Body.String())
	}
	cls := parseJSON(t, wCreate)["class"].(map[string]interface{})
	classID := uint(cls["id"].(float64))
	oldCode, _ := cls["code"].(string)
	oldUUID, _ := cls["invite_token"].(string)
	if !classCodePattern.MatchString(oldCode) {
		t.Fatalf("expected valid 8-char Base32 class code, got %q", oldCode)
	}
	if !uuidV7Pattern.MatchString(oldUUID) {
		t.Fatalf("expected valid UUID v7 invite_token, got %q", oldUUID)
	}

	// 2. Student 1 joins using full 36-char UUID v7 invite_token.
	wJoinUUID := do(t, srv, "POST", "/api/student/classes/join", student1Token, gin.H{
		"code": oldUUID,
	})
	if wJoinUUID.Code != http.StatusOK {
		t.Fatalf("join via UUID: want 200, got %d (%s)", wJoinUUID.Code, wJoinUUID.Body.String())
	}

	// 3. Teacher rotates class code -> BOTH 8-char code AND UUID v7 invite_token must rotate monotonically.
	wRot := do(t, srv, "POST", fmt.Sprintf("/api/teacher/classes/%d/rotate-code", classID), teacherToken, nil)
	if wRot.Code != http.StatusOK {
		t.Fatalf("rotate code: want 200, got %d (%s)", wRot.Code, wRot.Body.String())
	}
	rotated := parseJSON(t, wRot)["class"].(map[string]interface{})
	newCode, _ := rotated["code"].(string)
	newUUID, _ := rotated["invite_token"].(string)
	if newCode == oldCode || !classCodePattern.MatchString(newCode) || newUUID == oldUUID || !uuidV7Pattern.MatchString(newUUID) {
		t.Fatalf("expected both 8-char code and UUID v7 to rotate cleanly: old=(%s,%s) new=(%s,%s)", oldCode, oldUUID, newCode, newUUID)
	}
	if newUUID <= oldUUID {
		t.Fatalf("expected monotonic UUID v7 on rotation: newUUID=%q should be > oldUUID=%q", newUUID, oldUUID)
	}

	// 4. Old UUID is immediately invalidated for Student 2, while new UUID works!
	wOldUUID := do(t, srv, "POST", "/api/student/classes/join", student2Token, gin.H{
		"code": oldUUID,
	})
	if wOldUUID.Code != http.StatusNotFound {
		t.Fatalf("expected 404 for rotated-out UUID, got %d (%s)", wOldUUID.Code, wOldUUID.Body.String())
	}

	wNewUUID := do(t, srv, "POST", "/api/student/classes/join", student2Token, gin.H{
		"code": newUUID,
	})
	if wNewUUID.Code != http.StatusOK {
		t.Fatalf("expected 200 for new rotated UUID, got %d (%s)", wNewUUID.Code, wNewUUID.Body.String())
	}
}

func TestReviewFixes_StrictQuestionEditDeleteSQLCompactionAndFKGuard(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	now := time.Now()
	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":      "Strict SQL Question Lifecycle Exam",
		"duration":   30,
		"start_time": now.Add(-5 * time.Minute),
		"end_time":   now.Add(2 * time.Hour),
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create exam: want 201, got %d (%s)", wCreate.Code, wCreate.Body.String())
	}
	examID := uint(parseJSON(t, wCreate)["exam"].(map[string]interface{})["id"].(float64))

	// Add 3 questions (sort_order 1, 2, 3)
	wAdd := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{
			{"prompt": "Q1", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 2},
			{"prompt": "Q2", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "B", "points": 2},
			{"prompt": "Q3", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "C", "points": 2},
		},
	})
	if wAdd.Code != http.StatusCreated {
		t.Fatalf("add questions: want 201, got %d (%s)", wAdd.Code, wAdd.Body.String())
	}
	qs := parseJSON(t, wAdd)["questions"].([]interface{})
	q1ID := uint(qs[0].(map[string]interface{})["id"].(float64))
	q2ID := uint(qs[1].(map[string]interface{})["id"].(float64))
	q3ID := uint(qs[2].(map[string]interface{})["id"].(float64))

	// 1. Update Q2 in draft -> succeeds and writes UPDATE_QUESTION audit log.
	wEdit := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/questions/%d", q2ID), teacherToken, gin.H{
		"prompt":         "Q2 Updated",
		"option_a":       "A2",
		"option_b":       "B2",
		"option_c":       "C2",
		"option_d":       "D2",
		"correct_option": "D",
		"points":         3,
	})
	if wEdit.Code != http.StatusOK {
		t.Fatalf("update draft question: want 200, got %d (%s)", wEdit.Code, wEdit.Body.String())
	}

	// 2. Delete Q1 in draft -> remaining Q2, Q3 must be compacted to sort_order 1, 2 (no gap!) and DELETE_QUESTION audit logged.
	wDel := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/questions/%d", q1ID), teacherToken, nil)
	if wDel.Code != http.StatusOK {
		t.Fatalf("delete draft question: want 200, got %d (%s)", wDel.Code, wDel.Body.String())
	}

	var remaining []models.Question
	if err := testDB.Raw(`SELECT id, sort_order, prompt FROM questions WHERE exam_id = ? ORDER BY sort_order ASC, id ASC`, examID).Scan(&remaining).Error; err != nil {
		t.Fatalf("query remaining questions: %v", err)
	}
	if len(remaining) != 2 || remaining[0].ID != q2ID || remaining[0].SortOrder != 1 || remaining[1].ID != q3ID || remaining[1].SortOrder != 2 {
		t.Fatalf("expected compacted sort_order [1,2] for [q2,q3], got %+v", remaining)
	}

	var auditCount int64
	testDB.Raw(`SELECT COUNT(*) FROM audit_logs WHERE action IN ('UPDATE_QUESTION', 'DELETE_QUESTION')`).Scan(&auditCount)
	if auditCount < 2 {
		t.Fatalf("expected UPDATE_QUESTION and DELETE_QUESTION audit logs, got %d", auditCount)
	}

	// 3. Publish exam -> student starts & saves answer -> editing/deleting question fails with 409.
	wPub := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)
	if wPub.Code != http.StatusOK {
		t.Fatalf("publish exam: want 200, got %d (%s)", wPub.Code, wPub.Body.String())
	}
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	if wStart.Code != http.StatusOK {
		t.Fatalf("start exam: want 200, got %d (%s)", wStart.Code, wStart.Body.String())
	}
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))
	wSave := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attemptID), studentToken, gin.H{
		"answers": []gin.H{{"question_id": q2ID, "chosen_option": "D"}},
	})
	if wSave.Code != http.StatusOK {
		t.Fatalf("save answer: want 200, got %d (%s)", wSave.Code, wSave.Body.String())
	}

	wDelPub := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/questions/%d", q2ID), teacherToken, nil)
	if wDelPub.Code != http.StatusConflict {
		t.Fatalf("expected 409 deleting question on published exam, got %d (%s)", wDelPub.Code, wDelPub.Body.String())
	}

	// 4. Defense-in-depth FK check: even if status were tampered back to 'draft' in DB while
	// exam_attempts/attempt_answers exist, raw SQL guard MUST still reject edit & delete with 409!
	if err := testDB.Exec(`UPDATE exams SET status = 'draft' WHERE id = ?`, examID).Error; err != nil {
		t.Fatalf("tamper exam status: %v", err)
	}
	wDelLocked := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/questions/%d", q2ID), teacherToken, nil)
	if wDelLocked.Code != http.StatusConflict {
		t.Fatalf("expected 409 EXAM_HAS_ATTEMPTS_LOCKED when attempts/answers exist, got %d (%s)", wDelLocked.Code, wDelLocked.Body.String())
	}
	wEditLocked := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/questions/%d", q2ID), teacherToken, gin.H{
		"prompt": "Tampered", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 1,
	})
	if wEditLocked.Code != http.StatusConflict {
		t.Fatalf("expected 409 EXAM_HAS_ATTEMPTS_LOCKED on edit when attempts/answers exist, got %d (%s)", wEditLocked.Code, wEditLocked.Body.String())
	}
}

func TestReviewFixes_UUIDv7MonotonicBurst(t *testing.T) {
	prev := ""
	for i := 0; i < 200; i++ {
		id := utils.GenerateUUIDv7()
		if !uuidV7Pattern.MatchString(id) {
			t.Fatalf("iteration %d: invalid RFC 9562 UUID v7 %q", i, id)
		}
		if prev != "" && id <= prev {
			t.Fatalf("iteration %d: UUID v7 not strictly monotonic: prev=%q cur=%q", i, prev, id)
		}
		prev = id
	}
}

func TestReviewFixes_NotificationsKeysetCursorPagination(t *testing.T) {
	srv := setupTestServer(t)

	hash, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.MinCost)
	student := models.User{
		Email:        "cursor_notif_student@test.com",
		PasswordHash: string(hash),
		FullName:     "Cursor Notif Student",
		Role:         models.RoleStudent,
		TokenVersion: 1,
	}
	if err := testDB.Create(&student).Error; err != nil {
		t.Fatalf("create student: %v", err)
	}
	studentToken := loginUser(t, srv, student.Email, "123456")

	// Seed 7 notifications including 3 sharing the exact same created_at timestamp (id tie-breaker stress test).
	base := time.Now().Add(-10 * time.Minute).Truncate(time.Millisecond)
	sameTS := base.Add(2 * time.Minute)
	timestamps := []time.Time{
		base,
		base.Add(1 * time.Minute),
		sameTS,
		sameTS,
		sameTS,
		base.Add(3 * time.Minute),
		base.Add(4 * time.Minute),
	}
	expectedIDs := make([]uint, 0, len(timestamps))
	for i, ts := range timestamps {
		n := models.Notification{
			UserID:    student.ID,
			Title:     fmt.Sprintf("Notif %d", i+1),
			Message:   fmt.Sprintf("Message %d", i+1),
			CreatedAt: ts,
		}
		if err := testDB.Create(&n).Error; err != nil {
			t.Fatalf("seed notif %d: %v", i, err)
		}
		expectedIDs = append(expectedIDs, n.ID)
	}
	// Expected order is (created_at DESC, id DESC), which is exact reverse of insertion order.
	for i, j := 0, len(expectedIDs)-1; i < j; i, j = i+1, j-1 {
		expectedIDs[i], expectedIDs[j] = expectedIDs[j], expectedIDs[i]
	}

	// Malformed cursor must fail with 400 INVALID_PARAM.
	wBad := do(t, srv, "GET", "/api/notifications?cursor=not-a-valid-cursor", studentToken, nil)
	if wBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for malformed cursor, got %d (%s)", wBad.Code, wBad.Body.String())
	}

	// Page 1 via standard offset mode -> must return next_cursor + has_more=true.
	w1 := do(t, srv, "GET", "/api/notifications?page=1&page_size=2", studentToken, nil)
	if w1.Code != http.StatusOK {
		t.Fatalf("page 1: want 200, got %d (%s)", w1.Code, w1.Body.String())
	}
	b1 := parseJSON(t, w1)
	p1 := b1["pagination"].(map[string]interface{})
	if hasMore, _ := p1["has_more"].(bool); !hasMore {
		t.Fatalf("expected has_more=true on page 1, got %+v", p1)
	}
	cursor, _ := p1["next_cursor"].(string)
	if cursor == "" {
		t.Fatalf("expected non-empty next_cursor on page 1, got %+v", p1)
	}

	seen := make([]uint, 0, len(expectedIDs))
	appendIDs := func(body map[string]interface{}) {
		items := body["notifications"].([]interface{})
		for _, raw := range items {
			seen = append(seen, uint(raw.(map[string]interface{})["id"].(float64)))
		}
	}
	appendIDs(b1)

	// Simulate 2 live SSE notifications inserted at the top mid-pagination!
	// Offset pagination would shift and duplicate items; keyset cursor MUST stay rock-solid.
	for i := 0; i < 2; i++ {
		live := models.Notification{
			UserID:    student.ID,
			Title:     fmt.Sprintf("Live SSE Notif %d", i+1),
			Message:   "Arrived while user was scrolling",
			CreatedAt: base.Add(time.Duration(5+i) * time.Minute),
		}
		if err := testDB.Create(&live).Error; err != nil {
			t.Fatalf("insert live notif: %v", err)
		}
	}

	// Walk remaining pages strictly via cursor.
	steps := 0
	for cursor != "" {
		steps++
		if steps > 10 {
			t.Fatalf("cursor loop did not terminate after %d steps", steps)
		}
		wNext := do(t, srv, "GET", "/api/notifications?page_size=2&cursor="+url.QueryEscape(cursor), studentToken, nil)
		if wNext.Code != http.StatusOK {
			t.Fatalf("cursor step %d: want 200, got %d (%s)", steps, wNext.Code, wNext.Body.String())
		}
		bNext := parseJSON(t, wNext)
		appendIDs(bNext)
		pNext := bNext["pagination"].(map[string]interface{})
		hasMore, _ := pNext["has_more"].(bool)
		nextCur, _ := pNext["next_cursor"].(string)
		if hasMore && nextCur == "" {
			t.Fatalf("step %d: has_more=true but next_cursor empty", steps)
		}
		if !hasMore && nextCur != "" {
			t.Fatalf("step %d: has_more=false but next_cursor=%q", steps, nextCur)
		}
		cursor = nextCur
	}

	if len(seen) != len(expectedIDs) {
		t.Fatalf("expected %d unique notifications without drift/duplication, got %d: seen=%v want=%v", len(expectedIDs), len(seen), seen, expectedIDs)
	}
	for i := range expectedIDs {
		if seen[i] != expectedIDs[i] {
			t.Fatalf("order mismatch at index %d: got %v, want %v", i, seen, expectedIDs)
		}
	}
}

func TestReviewFixes_AuditLogsKeysetCursorPagination(t *testing.T) {
	srv := setupTestServer(t)

	hash, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.MinCost)
	teacher := models.User{
		Email:        "cursor_audit_teacher@test.com",
		PasswordHash: string(hash),
		FullName:     "Cursor Audit Teacher",
		Role:         models.RoleTeacher,
		TokenVersion: 1,
	}
	if err := testDB.Create(&teacher).Error; err != nil {
		t.Fatalf("create teacher: %v", err)
	}
	teacherToken := loginUser(t, srv, teacher.Email, "123456")

	base := time.Now().Add(-15 * time.Minute).Truncate(time.Millisecond)
	sameTS := base.Add(3 * time.Minute)
	timestamps := []time.Time{
		base,
		base.Add(1 * time.Minute),
		sameTS,
		sameTS,
		base.Add(4 * time.Minute),
		base.Add(5 * time.Minute),
	}
	expectedIDs := make([]uint, 0, len(timestamps))
	for i, ts := range timestamps {
		l := models.AuditLog{
			ActorID:   teacher.ID,
			Action:    "UPDATE_QUESTION",
			TargetID:  uint(i + 1),
			Details:   fmt.Sprintf("Audit event %d", i+1),
			CreatedAt: ts,
		}
		if err := testDB.Create(&l).Error; err != nil {
			t.Fatalf("seed audit log %d: %v", i, err)
		}
		expectedIDs = append(expectedIDs, l.ID)
	}
	for i, j := 0, len(expectedIDs)-1; i < j; i, j = i+1, j-1 {
		expectedIDs[i], expectedIDs[j] = expectedIDs[j], expectedIDs[i]
	}

	// Malformed cursor -> 400.
	wBad := do(t, srv, "GET", "/api/teacher/audit-logs?cursor=!!!bad!!!", teacherToken, nil)
	if wBad.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for malformed audit cursor, got %d (%s)", wBad.Code, wBad.Body.String())
	}

	// Walk page 1 + cursor pages while inserting a new audit log mid-walk.
	w1 := do(t, srv, "GET", "/api/teacher/audit-logs?page=1&page_size=2", teacherToken, nil)
	if w1.Code != http.StatusOK {
		t.Fatalf("audit page 1: want 200, got %d (%s)", w1.Code, w1.Body.String())
	}
	b1 := parseJSON(t, w1)
	p1 := b1["pagination"].(map[string]interface{})
	cursor, _ := p1["next_cursor"].(string)
	if cursor == "" {
		t.Fatalf("expected non-empty next_cursor on audit page 1: %+v", p1)
	}

	seen := make([]uint, 0, len(expectedIDs))
	collect := func(body map[string]interface{}) {
		items := body["logs"].([]interface{})
		for _, raw := range items {
			row := raw.(map[string]interface{})
			seen = append(seen, uint(row["id"].(float64)))
			actor, _ := row["actor"].(map[string]interface{})
			if actor == nil || actor["email"] != teacher.Email {
				t.Fatalf("expected hydrated actor %q on audit row, got %+v", teacher.Email, row["actor"])
			}
		}
	}
	collect(b1)

	// Insert live audit log after page 1.
	if err := testDB.Create(&models.AuditLog{
		ActorID:   teacher.ID,
		Action:    "DELETE_QUESTION",
		TargetID:  999,
		Details:   "Live audit inserted mid-scroll",
		CreatedAt: base.Add(6 * time.Minute),
	}).Error; err != nil {
		t.Fatalf("insert live audit log: %v", err)
	}

	steps := 0
	for cursor != "" {
		steps++
		if steps > 10 {
			t.Fatalf("audit cursor loop did not terminate")
		}
		wNext := do(t, srv, "GET", "/api/teacher/audit-logs?page_size=2&cursor="+url.QueryEscape(cursor), teacherToken, nil)
		if wNext.Code != http.StatusOK {
			t.Fatalf("audit cursor step %d: want 200, got %d (%s)", steps, wNext.Code, wNext.Body.String())
		}
		bNext := parseJSON(t, wNext)
		collect(bNext)
		pNext := bNext["pagination"].(map[string]interface{})
		hasMore, _ := pNext["has_more"].(bool)
		nextCur, _ := pNext["next_cursor"].(string)
		if hasMore != (nextCur != "") {
			t.Fatalf("audit step %d: inconsistent has_more=%v next_cursor=%q", steps, hasMore, nextCur)
		}
		cursor = nextCur
	}

	if len(seen) != len(expectedIDs) {
		t.Fatalf("expected %d audit logs without drift, got %d: seen=%v want=%v", len(expectedIDs), len(seen), seen, expectedIDs)
	}
	for i := range expectedIDs {
		if seen[i] != expectedIDs[i] {
			t.Fatalf("audit order mismatch at %d: got %v, want %v", i, seen, expectedIDs)
		}
	}
}

func TestObservability_UserTraceEndToEndAndAdminSystemLogsAPI(t *testing.T) {
	logDir := t.TempDir()
	logFile := filepath.Join(logDir, "app.log")

	appLog, closeLog, err := logger.New(logger.Options{
		Level:         "info",
		Format:        "json",
		Service:       "exam-system-mvp",
		Env:           "test",
		FilePath:      logFile,
		DailySplit:    true,
		MaxSizeMB:     5,
		MaxBackups:    2,
		MaxAgeDays:    7,
		DisableStdout: true,
	})
	if err != nil {
		t.Fatalf("logger.New failed: %v", err)
	}
	defer func() { _ = closeLog() }()

	prevDefault := slog.Default()
	slog.SetDefault(appLog)
	defer slog.SetDefault(prevDefault)

	dsn := fmt.Sprintf("file:obs_%d?mode=memory&cache=shared", time.Now().UnixNano())
	db, err := gorm.Open(sqlite.Open(dsn), &gorm.Config{
		Logger: logger.NewGormLogger(appLog, 200*time.Millisecond, "info"),
	})
	if err != nil {
		t.Fatalf("open sqlite: %v", err)
	}
	if sqlDB, err := db.DB(); err == nil {
		sqlDB.SetMaxOpenConns(1)
		t.Cleanup(func() { _ = sqlDB.Close() })
	}
	t.Setenv("JWT_SECRET", testJWTSecret)
	t.Setenv("LOG_FILE_PATH", logFile)
	t.Setenv("LOG_DAILY_SPLIT", "true")
	cfg := config.LoadFromEnv()
	if err := models.Migrate(db); err != nil {
		t.Fatalf("migrate: %v", err)
	}
	models.SeedData(db)

	// Create a non-admin teacher to verify RequireAdmin rejects regular teachers as well as students.
	hash, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.MinCost)
	regularTeacher := models.User{
		Email:        "regular_teacher_obs@test.com",
		PasswordHash: string(hash),
		FullName:     "Regular Teacher",
		Role:         models.RoleTeacher,
		IsAdmin:      false,
		TokenVersion: 1,
	}
	if err := db.Create(&regularTeacher).Error; err != nil {
		t.Fatalf("create regular teacher: %v", err)
	}

	gin.SetMode(gin.TestMode)
	srv := server.NewWithLogger(cfg, db, appLog)
	engine := srv.Engine()

	adminToken := loginUser(t, engine, "teacher@test.com", "123456")
	regularTeacherToken := loginUser(t, engine, regularTeacher.Email, "123456")
	studentToken := loginUser(t, engine, "student@test.com", "123456")

	// 1. Authenticated student call with explicit trace_id must attach user_id, user_email, user_role & session_id.
	reqProfile := httptest.NewRequest(http.MethodGet, "/api/profile", nil)
	reqProfile.Header.Set("Authorization", "Bearer "+studentToken)
	reqProfile.Header.Set(middleware.TraceIDHeader, "trace-student-profile-88")
	wProfile := httptest.NewRecorder()
	engine.ServeHTTP(wProfile, reqProfile)
	if wProfile.Code != http.StatusOK {
		t.Fatalf("student profile: want 200, got %d (%s)", wProfile.Code, wProfile.Body.String())
	}

	// 2. Trigger a failed login so error.log captures WARN auth.login.failed + 401 HTTP log.
	wFail := do(t, engine, "POST", "/api/auth/login", "", gin.H{"email": "student@test.com", "password": "wrong-password"})
	if wFail.Code != http.StatusUnauthorized {
		t.Fatalf("failed login: want 401, got %d", wFail.Code)
	}

	// 3. Healthcheck 200 OK must NOT spam app.log at INFO level.
	wHealth := do(t, engine, "GET", "/health", "", nil)
	if wHealth.Code != http.StatusOK {
		t.Fatalf("health: want 200, got %d", wHealth.Code)
	}

	// 4. Non-admin student & regular teacher MUST be denied (403) on /api/admin/system-logs.
	if w := do(t, engine, "GET", "/api/admin/system-logs", studentToken, nil); w.Code != http.StatusForbidden {
		t.Fatalf("student accessing system-logs: want 403, got %d", w.Code)
	}
	if w := do(t, engine, "GET", "/api/admin/system-logs", regularTeacherToken, nil); w.Code != http.StatusForbidden {
		t.Fatalf("non-admin teacher accessing system-logs: want 403, got %d", w.Code)
	}

	// 5. Path traversal on ?date= must return 400.
	if w := do(t, engine, "GET", "/api/admin/system-logs?date=../../etc", adminToken, nil); w.Code != http.StatusBadRequest {
		t.Fatalf("traversal date: want 400, got %d (%s)", w.Code, w.Body.String())
	}

	// 6. Admin queries by trace_id -> finds student's profile log with full user identity & sid_ prefix!
	wTrace := do(t, engine, "GET", "/api/admin/system-logs?trace_id=trace-student-profile-88", adminToken, nil)
	if wTrace.Code != http.StatusOK {
		t.Fatalf("admin query by trace_id: want 200, got %d (%s)", wTrace.Code, wTrace.Body.String())
	}
	traceBody := parseJSON(t, wTrace)
	traceEntries := traceBody["entries"].([]interface{})
	if len(traceEntries) == 0 {
		t.Fatalf("expected trace entries for trace-student-profile-88, got %+v", traceBody)
	}
	first := traceEntries[0].(map[string]interface{})
	if first["user_email"] != "student@test.com" || first["user_role"] != "student" {
		t.Fatalf("expected user_email=student@test.com & user_role=student, got %+v", first)
	}
	sid, _ := first["session_id"].(string)
	if !strings.HasPrefix(sid, "sid_") {
		t.Fatalf("expected masked session_id prefix sid_*, got %q", sid)
	}

	// 7. Admin queries error.log stream -> contains WARN auth.login.failed and ZERO /health or 200 INFO entries!
	wErrStream := do(t, engine, "GET", "/api/admin/system-logs?stream=error&user_email=student@test.com", adminToken, nil)
	if wErrStream.Code != http.StatusOK {
		t.Fatalf("admin query error stream: want 200, got %d (%s)", wErrStream.Code, wErrStream.Body.String())
	}
	errEntries := parseJSON(t, wErrStream)["entries"].([]interface{})
	if len(errEntries) == 0 {
		t.Fatalf("expected WARN entries in error.log for student@test.com")
	}
	var sawLoginFailed bool
	for _, raw := range errEntries {
		row := raw.(map[string]interface{})
		if row["level"] == "INFO" {
			t.Fatalf("INFO entry must not appear in error.log stream: %+v", row)
		}
		if row["event"] == "auth.login.failed" {
			sawLoginFailed = true
		}
	}
	if !sawLoginFailed {
		t.Fatalf("expected auth.login.failed event in error.log stream, got %+v", errEntries)
	}

	// 8. Verify /health 200 OK did not pollute app.log.
	wHealthLogs := do(t, engine, "GET", "/api/admin/system-logs?q=/health", adminToken, nil)
	if wHealthLogs.Code != http.StatusOK {
		t.Fatalf("admin query /health: want 200, got %d", wHealthLogs.Code)
	}
	for _, raw := range parseJSON(t, wHealthLogs)["entries"].([]interface{}) {
		row := raw.(map[string]interface{})
		if row["path"] == "/health" {
			t.Fatalf("expected /health 200 OK to be suppressed at INFO level, found: %+v", row)
		}
	}
}
