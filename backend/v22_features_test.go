package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/xuri/excelize/v2"
)

func TestV22_QuestionBank_BulkUpdate_BulkDelete_And_Export(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")

	// Create 3 bank items owned by teacher@test.com
	var createdIDs []uint
	for i := 1; i <= 3; i++ {
		w := do(t, srv, "POST", "/api/teacher/question-bank", teacherToken, gin.H{
			"category":       "TempTopic",
			"difficulty":     "easy",
			"question_type":  "single",
			"prompt":         fmt.Sprintf("V2.2 Bank Bulk Test Question %d", i),
			"option_a":       "A1",
			"option_b":       "B1",
			"option_c":       "C1",
			"option_d":       "D1",
			"correct_option": "A",
			"points":         1.0,
		})
		if w.Code != http.StatusCreated {
			t.Fatalf("create bank item %d: want 201, got %d (%s)", i, w.Code, w.Body.String())
		}
		item := parseJSON(t, w)["item"].(map[string]interface{})
		createdIDs = append(createdIDs, uint(item["id"].(float64)))
	}

	// Bulk update first 2 items to category="Networking", difficulty="hard", is_shared=true
	wBulkUpd := do(t, srv, "POST", "/api/teacher/question-bank/bulk-update", teacherToken, gin.H{
		"ids":        createdIDs[:2],
		"category":   "Networking",
		"difficulty": "hard",
		"is_shared":  true,
	})
	if wBulkUpd.Code != http.StatusOK {
		t.Fatalf("bulk-update: want 200, got %d (%s)", wBulkUpd.Code, wBulkUpd.Body.String())
	}
	updBody := parseJSON(t, wBulkUpd)
	if int(updBody["updated_count"].(float64)) != 2 {
		t.Fatalf("expected updated_count=2, got %v", updBody)
	}

	// Export as JSON filtered by category=Networking
	wExportJSON := do(t, srv, "GET", "/api/teacher/question-bank/export?format=json&category=Networking", teacherToken, nil)
	if wExportJSON.Code != http.StatusOK {
		t.Fatalf("export json: want 200, got %d (%s)", wExportJSON.Code, wExportJSON.Body.String())
	}
	var exported struct {
		Count int `json:"count"`
	}
	if err := json.Unmarshal(wExportJSON.Body.Bytes(), &exported); err != nil {
		t.Fatalf("decode exported json: %v", err)
	}
	if exported.Count < 2 {
		t.Fatalf("expected >=2 exported json items in Networking, got %d", exported.Count)
	}

	// Export as XLSX and verify valid workbook with header row
	wExportXLSX := do(t, srv, "GET", "/api/teacher/question-bank/export?format=xlsx&category=Networking", teacherToken, nil)
	if wExportXLSX.Code != http.StatusOK {
		t.Fatalf("export xlsx: want 200, got %d", wExportXLSX.Code)
	}
	xl, err := excelize.OpenReader(bytes.NewReader(wExportXLSX.Body.Bytes()))
	if err != nil {
		t.Fatalf("open exported xlsx: %v", err)
	}
	defer func() { _ = xl.Close() }()
	rows, err := xl.GetRows("QuestionBank")
	if err != nil || len(rows) < 3 {
		t.Fatalf("expected header + >=2 data rows in exported xlsx, got len=%d err=%v", len(rows), err)
	}

	// Bulk delete all 3 items
	wBulkDel := do(t, srv, "POST", "/api/teacher/question-bank/bulk-delete", teacherToken, gin.H{
		"ids": createdIDs,
	})
	if wBulkDel.Code != http.StatusOK {
		t.Fatalf("bulk-delete: want 200, got %d (%s)", wBulkDel.Code, wBulkDel.Body.String())
	}
	if int(parseJSON(t, wBulkDel)["deleted_count"].(float64)) != 3 {
		t.Fatalf("expected deleted_count=3, got %s", wBulkDel.Body.String())
	}
}

func TestV22_ShortAnswer_GroupedReview_BatchRegrade_And_StudentMistakes(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	now := time.Now()
	// 1. Practice exam (answers visible immediately after completion -> eligible for Mistake Notebook)
	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":      "V2.2 Short Answer Batch Grading",
		"duration":   30,
		"start_time": now.Add(-10 * time.Minute),
		"end_time":   now.Add(2 * time.Hour),
		"exam_mode":  "practice",
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create exam: want 201, got %d (%s)", wCreate.Code, wCreate.Body.String())
	}
	examID := uint(parseJSON(t, wCreate)["exam"].(map[string]interface{})["id"].(float64))

	wAdd := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{
			{
				"question_type":  "short_answer",
				"difficulty":     "easy",
				"prompt":         "What HTTP status code means Created?",
				"correct_option": "201",
				"explanation":    "HTTP 201 Created indicates resource creation.",
				"points":         5.0,
			},
			{
				"question_type":  "single",
				"difficulty":     "easy",
				"prompt":         "Which port does HTTPS use by default?",
				"option_a":       "80",
				"option_b":       "443",
				"option_c":       "22",
				"option_d":       "53",
				"correct_option": "B",
				"explanation":    "HTTPS runs over TLS on TCP port 443.",
				"points":         5.0,
			},
		},
	})
	if wAdd.Code != http.StatusCreated {
		t.Fatalf("add questions: want 201, got %d (%s)", wAdd.Code, wAdd.Body.String())
	}
	addedQs := parseJSON(t, wAdd)["questions"].([]interface{})
	shortQID := uint(addedQs[0].(map[string]interface{})["id"].(float64))
	singleQID := uint(addedQs[1].(map[string]interface{})["id"].(float64))

	wPub := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)
	if wPub.Code != http.StatusOK {
		t.Fatalf("publish: want 200, got %d", wPub.Code)
	}

	// Student answers "201 Created" (not yet in accepted list) + wrong single choice "A"
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	if wStart.Code != http.StatusOK {
		t.Fatalf("start: want 200, got %d (%s)", wStart.Code, wStart.Body.String())
	}
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))

	wSubmit := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, gin.H{
		"answers": []gin.H{
			{"question_id": shortQID, "chosen_option": "201 Created"},
			{"question_id": singleQID, "chosen_option": "A"},
		},
	})
	if wSubmit.Code != http.StatusOK {
		t.Fatalf("submit: want 200, got %d (%s)", wSubmit.Code, wSubmit.Body.String())
	}

	// Check Student Mistake Notebook: both questions should appear initially (score=0)
	wMistakes1 := do(t, srv, "GET", fmt.Sprintf("/api/student/mistakes?exam_id=%d", examID), studentToken, nil)
	if wMistakes1.Code != http.StatusOK {
		t.Fatalf("mistakes: want 200, got %d (%s)", wMistakes1.Code, wMistakes1.Body.String())
	}
	mistakes1 := parseJSON(t, wMistakes1)["mistakes"].([]interface{})
	if len(mistakes1) != 2 {
		t.Fatalf("expected 2 mistakes initially, got %d", len(mistakes1))
	}

	// Teacher inspects grouped short answers
	wGroups := do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%d/short-answers", examID), teacherToken, nil)
	if wGroups.Code != http.StatusOK {
		t.Fatalf("short-answers GET: want 200, got %d (%s)", wGroups.Code, wGroups.Body.String())
	}
	qsList := parseJSON(t, wGroups)["questions"].([]interface{})
	if len(qsList) != 1 {
		t.Fatalf("expected 1 short_answer question summary, got %d", len(qsList))
	}
	qSummary := qsList[0].(map[string]interface{})
	if int(qSummary["needs_review_count"].(float64)) != 1 {
		t.Fatalf("expected needs_review_count=1, got %v", qSummary["needs_review_count"])
	}

	// Teacher batch-accepts "201 Created" and appends to accepted_answers!
	wGrade := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/short-answers/grade", examID), teacherToken, gin.H{
		"question_id":       shortQID,
		"normalized_answer": "201 Created",
		"is_correct":        true,
		"add_to_accepted":   true,
	})
	if wGrade.Code != http.StatusOK {
		t.Fatalf("short-answers grade: want 200, got %d (%s)", wGrade.Code, wGrade.Body.String())
	}
	gradeBody := parseJSON(t, wGrade)
	if int(gradeBody["updated_attempts"].(float64)) != 1 {
		t.Fatalf("expected updated_attempts=1, got %v", gradeBody)
	}
	if gradeBody["question_correct_option"].(string) != "201 | 201 Created" {
		t.Fatalf("expected question_correct_option='201 | 201 Created', got %v", gradeBody["question_correct_option"])
	}

	// Verify attempt score updated from 0 -> 5.0 and Mistake Notebook now has only 1 mistake!
	wMistakes2 := do(t, srv, "GET", fmt.Sprintf("/api/student/mistakes?exam_id=%d", examID), studentToken, nil)
	if wMistakes2.Code != http.StatusOK {
		t.Fatalf("mistakes after regrade: want 200, got %d", wMistakes2.Code)
	}
	mistakes2 := parseJSON(t, wMistakes2)["mistakes"].([]interface{})
	if len(mistakes2) != 1 {
		t.Fatalf("expected 1 remaining mistake after batch regrade, got %d", len(mistakes2))
	}

	// 2. Security test: Official exam NOT YET ENDED must NOT leak into Student Mistake Notebook!
	wOff := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":      "V2.2 Ongoing Official Exam",
		"duration":   30,
		"start_time": now.Add(-5 * time.Minute),
		"end_time":   now.Add(2 * time.Hour),
		"exam_mode":  "official",
	})
	offExamID := uint(parseJSON(t, wOff)["exam"].(map[string]interface{})["id"].(float64))
	wOffAdd := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", offExamID), teacherToken, gin.H{
		"questions": []gin.H{{
			"question_type": "single", "difficulty": "easy",
			"prompt": "Secret ongoing official exam question", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D",
			"correct_option": "B", "points": 10.0,
		}},
	})
	offQID := uint(parseJSON(t, wOffAdd)["questions"].([]interface{})[0].(map[string]interface{})["id"].(float64))
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", offExamID), teacherToken, nil)
	wOffStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", offExamID), studentToken, gin.H{"confirmed": true})
	offAttID := uint(parseJSON(t, wOffStart)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", offAttID), studentToken, gin.H{
		"answers": []gin.H{{"question_id": offQID, "chosen_option": "A"}},
	})

	wLeakCheck := do(t, srv, "GET", fmt.Sprintf("/api/student/mistakes?exam_id=%d", offExamID), studentToken, nil)
	if wLeakCheck.Code != http.StatusOK {
		t.Fatalf("mistakes leak check: want 200, got %d", wLeakCheck.Code)
	}
	if len(parseJSON(t, wLeakCheck)["mistakes"].([]interface{})) != 0 {
		t.Fatalf("SECURITY VIOLATION: ongoing official exam leaked into student mistakes before EndTime!")
	}
}

func TestV22_Admin_AuditLogs_And_OverviewAnalytics(t *testing.T) {
	srv := setupTestServer(t)
	adminToken := loginUser(t, srv, "teacher@test.com", "123456") // teacher@test.com is seeded admin

	// Trigger a catalog action to produce an admin audit entry
	wDept := do(t, srv, "POST", "/api/admin/departments", adminToken, gin.H{
		"code":        "V22DEPT",
		"name":        "Khoa Kiểm thử v2.2",
		"description": "Test department for audit trail",
	})
	if wDept.Code != http.StatusCreated {
		t.Fatalf("create dept: want 201, got %d (%s)", wDept.Code, wDept.Body.String())
	}

	// Query /api/admin/audit-logs
	wAudit := do(t, srv, "GET", "/api/admin/audit-logs?action=ADMIN_CREATE_DEPARTMENT", adminToken, nil)
	if wAudit.Code != http.StatusOK {
		t.Fatalf("admin audit-logs: want 200, got %d (%s)", wAudit.Code, wAudit.Body.String())
	}
	auditBody := parseJSON(t, wAudit)
	logs := auditBody["logs"].([]interface{})
	if len(logs) != 1 {
		t.Fatalf("expected 1 ADMIN_CREATE_DEPARTMENT audit log, got %d (%s)", len(logs), wAudit.Body.String())
	}
	firstLog := logs[0].(map[string]interface{})
	if firstLog["actor_email"].(string) != "teacher@test.com" {
		t.Fatalf("expected actor_email=teacher@test.com, got %v", firstLog["actor_email"])
	}

	// Query /api/admin/overview and verify analytics payload
	wOverview := do(t, srv, "GET", "/api/admin/overview", adminToken, nil)
	if wOverview.Code != http.StatusOK {
		t.Fatalf("admin overview: want 200, got %d (%s)", wOverview.Code, wOverview.Body.String())
	}
	overview := parseJSON(t, wOverview)
	analytics, ok := overview["analytics"].(map[string]interface{})
	if !ok {
		t.Fatalf("expected analytics object in /api/admin/overview, got %v", overview)
	}
	daily := analytics["daily_attempts_7d"].([]interface{})
	if len(daily) != 7 {
		t.Fatalf("expected 7 daily points in daily_attempts_7d, got %d", len(daily))
	}
	depts := analytics["department_stats"].([]interface{})
	if len(depts) == 0 {
		t.Fatalf("expected non-empty department_stats in analytics")
	}
}

func TestV22_Upgraded_Excel_And_CSV_Exports(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	// Start & submit seeded exam 1 (IT2026) so export endpoints have real attempts
	wStart := do(t, srv, "POST", "/api/student/exams/1/start", studentToken, gin.H{"confirmed": true})
	if wStart.Code != http.StatusOK {
		t.Fatalf("start exam 1: want 200, got %d (%s)", wStart.Code, wStart.Body.String())
	}
	startBody := parseJSON(t, wStart)
	attID := uint(startBody["attempt"].(map[string]interface{})["id"].(float64))
	qs := startBody["questions"].([]interface{})
	firstQID := uint(qs[0].(map[string]interface{})["id"].(float64))
	wSub := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attID), studentToken, gin.H{
		"answers": []gin.H{{"question_id": firstQID, "chosen_option": "A"}},
	})
	if wSub.Code != http.StatusOK {
		t.Fatalf("submit: want 200, got %d (%s)", wSub.Code, wSub.Body.String())
	}

	// 1. Verify upgraded 15-column UTF-8 BOM CSV export
	wCSV := do(t, srv, "GET", "/api/teacher/exams/1/results/export", teacherToken, nil)
	if wCSV.Code != http.StatusOK {
		t.Fatalf("export csv: want 200, got %d", wCSV.Code)
	}
	csvStr := wCSV.Body.String()
	for _, col := range []string{"Họ tên", "Mã SV", "Quy đổi (Hệ 10)", "Xếp loại", "Gia hạn (+phút)", "Ghi chú"} {
		if !bytes.Contains(wCSV.Body.Bytes(), []byte(col)) {
			t.Fatalf("expected CSV header %q in %s", col, csvStr)
		}
	}

	// 2. Verify upgraded 2-sheet styled Exam Results XLSX export
	wXLSX := do(t, srv, "GET", "/api/teacher/exams/1/results/export-xlsx", teacherToken, nil)
	if wXLSX.Code != http.StatusOK {
		t.Fatalf("export exam xlsx: want 200, got %d", wXLSX.Code)
	}
	xl, err := excelize.OpenReader(bytes.NewReader(wXLSX.Body.Bytes()))
	if err != nil {
		t.Fatalf("open exam xlsx: %v", err)
	}
	defer func() { _ = xl.Close() }()

	rows1, err := xl.GetRows("Bang_Diem")
	if err != nil || len(rows1) < 6 {
		t.Fatalf("expected Bang_Diem >= 6 rows (banner + headers + student), got %d err=%v", len(rows1), err)
	}
	if len(rows1[4]) != 14 {
		t.Fatalf("expected 14 columns in Bang_Diem header row 5, got %d (%v)", len(rows1[4]), rows1[4])
	}
	rows2, err := xl.GetRows("Phan_Tich_Cau_Hoi")
	if err != nil || len(rows2) < 5 {
		t.Fatalf("expected Phan_Tich_Cau_Hoi >= 5 rows, got %d err=%v", len(rows2), err)
	}
	if len(rows2[3]) != 11 {
		t.Fatalf("expected 11 columns in Phan_Tich_Cau_Hoi header row 4, got %d (%v)", len(rows2[3]), rows2[3])
	}
}
