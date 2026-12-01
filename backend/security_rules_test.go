package main

import (
	"bytes"
	"encoding/csv"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"exam-system-mvp/config"
	"exam-system-mvp/models"
	"exam-system-mvp/server"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
)

func TestRule1A_ExamLockedWhenAttemptsExist_AndDeleteAuditLog(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	// 1. Exam with 0 attempts can be deleted and writes a DELETE_EXAM audit log.
	now := time.Now()
	wDeletable := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title": "Deletable Draft Exam", "duration": 20,
		"start_time": now.Add(-time.Minute), "end_time": now.Add(time.Hour),
	})
	deletableID := uint(parseJSON(t, wDeletable)["exam"].(map[string]interface{})["id"].(float64))

	wDelOK := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/exams/%d", deletableID), teacherToken, nil)
	if wDelOK.Code != http.StatusOK {
		t.Fatalf("delete exam without attempts: want 200, got %d (%s)", wDelOK.Code, wDelOK.Body.String())
	}
	var delLogCount int64
	testDB.Model(&models.AuditLog{}).Where("action = ? AND target_id = ?", "DELETE_EXAM", deletableID).Count(&delLogCount)
	if delLogCount != 1 {
		t.Fatalf("expected 1 DELETE_EXAM audit log, got %d", delLogCount)
	}

	// 2. Create classroom + published exam, let student start (in_progress).
	wCls := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{"name": "Lock Class"})
	classID := uint(parseJSON(t, wCls)["class"].(map[string]interface{})["id"].(float64))

	examID, _ := createPublishedExamForConcurrency(t, srv, teacherToken, 30, 1)
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	if wStart.Code != http.StatusOK {
		t.Fatalf("start exam: want 200, got %d", wStart.Code)
	}
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))

	// Locked updates while in_progress: duration, start_time, end_time, classroom_id, status.
	lockedPayloads := []struct {
		name string
		body gin.H
	}{
		{"duration", gin.H{"duration": 60}},
		{"start_time", gin.H{"start_time": now.Add(-10 * time.Minute)}},
		{"end_time", gin.H{"end_time": now.Add(4 * time.Hour)}},
		{"classroom_id", gin.H{"classroom_id": classID}},
		{"status_draft", gin.H{"status": "draft"}},
	}
	for _, tc := range lockedPayloads {
		w := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, tc.body)
		if w.Code != http.StatusConflict || parseJSON(t, w)["code"] != "EXAM_HAS_ATTEMPTS_LOCKED" {
			t.Errorf("update %s while in_progress: want 409 EXAM_HAS_ATTEMPTS_LOCKED, got %d (%s)", tc.name, w.Code, w.Body.String())
		}
	}

	// Deleting exam while in_progress is forbidden.
	wDelLocked := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, nil)
	if wDelLocked.Code != http.StatusConflict || parseJSON(t, wDelLocked)["code"] != "EXAM_HAS_ATTEMPTS_LOCKED" {
		t.Fatalf("delete exam while in_progress: want 409 EXAM_HAS_ATTEMPTS_LOCKED, got %d (%s)", wDelLocked.Code, wDelLocked.Body.String())
	}

	// Title and description edits remain allowed.
	wTitleOK := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, gin.H{
		"title":       "Updated Title Only",
		"description": "Updated Description Only",
	})
	if wTitleOK.Code != http.StatusOK {
		t.Fatalf("update title/description while in_progress: want 200, got %d (%s)", wTitleOK.Code, wTitleOK.Body.String())
	}

	// After student submits (completed), exam remains locked for delete & schedule changes.
	wSub := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, gin.H{})
	if wSub.Code != http.StatusOK {
		t.Fatalf("submit exam: want 200, got %d", wSub.Code)
	}
	wDelAfterSub := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, nil)
	if wDelAfterSub.Code != http.StatusConflict || parseJSON(t, wDelAfterSub)["code"] != "EXAM_HAS_ATTEMPTS_LOCKED" {
		t.Fatalf("delete exam after submit: want 409 EXAM_HAS_ATTEMPTS_LOCKED, got %d (%s)", wDelAfterSub.Code, wDelAfterSub.Body.String())
	}
}

func TestRule2A_SingleActiveSession_AndPasswordChangeRevocation(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")

	// Device A logs in.
	tokenA := loginUser(t, srv, "student@test.com", "123456")
	if w := do(t, srv, "GET", "/api/profile", tokenA, nil); w.Code != http.StatusOK {
		t.Fatalf("device A profile before second login: want 200, got %d", w.Code)
	}

	// Device B logs in -> kicks Device A immediately with 401 AUTH_SESSION_REVOKED.
	tokenB := loginUser(t, srv, "student@test.com", "123456")
	if w := do(t, srv, "GET", "/api/profile", tokenB, nil); w.Code != http.StatusOK {
		t.Fatalf("device B profile: want 200, got %d", w.Code)
	}
	wKicked := do(t, srv, "GET", "/api/profile", tokenA, nil)
	if wKicked.Code != http.StatusUnauthorized || parseJSON(t, wKicked)["code"] != "AUTH_SESSION_REVOKED" {
		t.Fatalf("device A after device B login: want 401 AUTH_SESSION_REVOKED, got %d (%s)", wKicked.Code, wKicked.Body.String())
	}

	// Student changes password via PUT /api/profile -> revokes tokenB via token_version++.
	wPwd := do(t, srv, "PUT", "/api/profile", tokenB, gin.H{"password": "newpassword123"})
	if wPwd.Code != http.StatusOK {
		t.Fatalf("update password: want 200, got %d (%s)", wPwd.Code, wPwd.Body.String())
	}
	wAfterPwd := do(t, srv, "GET", "/api/profile", tokenB, nil)
	if wAfterPwd.Code != http.StatusUnauthorized || parseJSON(t, wAfterPwd)["code"] != "AUTH_SESSION_REVOKED" {
		t.Fatalf("tokenB after password change: want 401 AUTH_SESSION_REVOKED, got %d (%s)", wAfterPwd.Code, wAfterPwd.Body.String())
	}

	// Student re-logins with new password -> works.
	tokenC := loginUser(t, srv, "student@test.com", "newpassword123")
	if w := do(t, srv, "GET", "/api/profile", tokenC, nil); w.Code != http.StatusOK {
		t.Fatalf("tokenC after re-login: want 200, got %d", w.Code)
	}

	// Teacher resets student's password -> revokes tokenC immediately.
	var student models.User
	testDB.Where("email = ?", "student@test.com").First(&student)
	wResetPwd := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/students/%d", student.ID), teacherToken, gin.H{
		"password": "teacherResetPass99",
	})
	if wResetPwd.Code != http.StatusOK {
		t.Fatalf("teacher reset password: want 200, got %d (%s)", wResetPwd.Code, wResetPwd.Body.String())
	}
	wRevokedByTeacher := do(t, srv, "GET", "/api/profile", tokenC, nil)
	if wRevokedByTeacher.Code != http.StatusUnauthorized || parseJSON(t, wRevokedByTeacher)["code"] != "AUTH_SESSION_REVOKED" {
		t.Fatalf("tokenC after teacher password reset: want 401 AUTH_SESSION_REVOKED, got %d (%s)", wRevokedByTeacher.Code, wRevokedByTeacher.Body.String())
	}
}

func TestRule3B_HideCorrectOptionIsCorrectAndPointsBeforeEndTime(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	examID, qIDs := createPublishedExamForConcurrency(t, srv, teacherToken, 30, 2)
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))

	wSub := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, gin.H{
		"answers": []gin.H{
			{"question_id": qIDs[0], "chosen_option": "A"},
			{"question_id": qIDs[1], "chosen_option": "B"},
		},
	})
	if wSub.Code != http.StatusOK {
		t.Fatalf("submit exam: want 200, got %d", wSub.Code)
	}

	// Before exam.end_time: BOTH GetResult and GetHistoryDetail MUST hide correct_option, is_correct, points_awarded.
	for _, endpoint := range []string{
		fmt.Sprintf("/api/student/attempts/%d/result", attemptID),
		fmt.Sprintf("/api/student/history/%d", attemptID),
	} {
		w := do(t, srv, "GET", endpoint, studentToken, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s before end_time: want 200, got %d (%s)", endpoint, w.Code, w.Body.String())
		}
		res := parseJSON(t, w)
		if res["show_correct_answers"] != false {
			t.Fatalf("%s before end_time: want show_correct_answers=false, got %v", endpoint, res["show_correct_answers"])
		}
		answers := res["answers"].([]interface{})
		for i, raw := range answers {
			item := raw.(map[string]interface{})
			for _, forbiddenKey := range []string{"correct_option", "is_correct", "points_awarded"} {
				if _, exists := item[forbiddenKey]; exists {
					t.Errorf("%s before end_time: answer[%d] LEAKS %q = %v", endpoint, i, forbiddenKey, item[forbiddenKey])
				}
			}
		}
	}

	// After exam.end_time: BOTH endpoints expose correct_option, is_correct, points_awarded.
	testDB.Model(&models.Exam{}).Where("id = ?", examID).Update("end_time", time.Now().Add(-time.Minute))
	for _, endpoint := range []string{
		fmt.Sprintf("/api/student/attempts/%d/result", attemptID),
		fmt.Sprintf("/api/student/history/%d", attemptID),
	} {
		w := do(t, srv, "GET", endpoint, studentToken, nil)
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s after end_time: want 200, got %d (%s)", endpoint, w.Code, w.Body.String())
		}
		res := parseJSON(t, w)
		if res["show_correct_answers"] != true {
			t.Fatalf("%s after end_time: want show_correct_answers=true, got %v", endpoint, res["show_correct_answers"])
		}
		answers := res["answers"].([]interface{})
		for i, raw := range answers {
			item := raw.(map[string]interface{})
			for _, requiredKey := range []string{"correct_option", "is_correct", "points_awarded"} {
				if _, exists := item[requiredKey]; !exists {
					t.Errorf("%s after end_time: answer[%d] missing %q", endpoint, i, requiredKey)
				}
			}
		}
	}
}

func TestRule4B_TeacherHorizontalIsolation_StudentsAndAuditLogs(t *testing.T) {
	srv := setupTestServer(t)
	teacherAToken := loginUser(t, srv, "teacher@test.com", "123456")

	// Create Teacher B directly and login.
	hashB, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.DefaultCost)
	teacherB := models.User{
		Email: "teacher-b-scope@test.com", PasswordHash: string(hashB),
		FullName: "Teacher B", Role: models.RoleTeacher, TokenVersion: 1,
	}
	testDB.Create(&teacherB)
	teacherBToken := loginUser(t, srv, "teacher-b-scope@test.com", "123456")

	// Teacher B creates their own student.
	wStuB := do(t, srv, "POST", "/api/teacher/students", teacherBToken, gin.H{
		"full_name": "Student Of B", "email": "student-of-b@test.com", "password": "password123",
	})
	if wStuB.Code != http.StatusCreated {
		t.Fatalf("teacher B create student: want 201, got %d (%s)", wStuB.Code, wStuB.Body.String())
	}
	stuBID := uint(parseJSON(t, wStuB)["student"].(map[string]interface{})["id"].(float64))

	// Seeded student belongs to Teacher A, NOT Teacher B.
	var stuA models.User
	testDB.Where("email = ?", "student@test.com").First(&stuA)

	// Teacher B's student list must ONLY include Student Of B (not Teacher A's seeded students).
	wListB := do(t, srv, "GET", "/api/teacher/students", teacherBToken, nil)
	listB := parseJSON(t, wListB)["students"].([]interface{})
	if len(listB) != 1 || uint(listB[0].(map[string]interface{})["id"].(float64)) != stuBID {
		t.Fatalf("teacher B should see only their own 1 student, got %+v", listB)
	}

	// Teacher A's student list must NOT contain Student Of B.
	wListA := do(t, srv, "GET", "/api/teacher/students?q=student-of-b", teacherAToken, nil)
	listA := parseJSON(t, wListA)["students"].([]interface{})
	if len(listA) != 0 {
		t.Fatalf("teacher A should NOT see Teacher B's student, got %+v", listA)
	}

	// Cross-teacher student update/delete -> 403 PERMISSION_DENIED.
	wEditForeign := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/students/%d", stuA.ID), teacherBToken, gin.H{
		"full_name": "Hijacked Name",
	})
	if wEditForeign.Code != http.StatusForbidden || parseJSON(t, wEditForeign)["code"] != "PERMISSION_DENIED" {
		t.Fatalf("teacher B editing teacher A's student: want 403 PERMISSION_DENIED, got %d (%s)", wEditForeign.Code, wEditForeign.Body.String())
	}
	wDelForeign := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/students/%d", stuA.ID), teacherBToken, nil)
	if wDelForeign.Code != http.StatusForbidden || parseJSON(t, wDelForeign)["code"] != "PERMISSION_DENIED" {
		t.Fatalf("teacher B deleting teacher A's student: want 403 PERMISSION_DENIED, got %d (%s)", wDelForeign.Code, wDelForeign.Body.String())
	}

	// Audit log scoping: Teacher A deletes an exam & student submits Exam A; Teacher B deletes an exam & Student B submits Exam B.
	examAID, _ := createPublishedExamForConcurrency(t, srv, teacherAToken, 30, 1)
	examBID, _ := createPublishedExamForConcurrency(t, srv, teacherBToken, 30, 1)

	stuAToken := loginUser(t, srv, "student@test.com", "123456")
	stuBToken := loginUser(t, srv, "student-of-b@test.com", "password123")

	wStartA := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examAID), stuAToken, gin.H{"confirmed": true})
	attAID := uint(parseJSON(t, wStartA)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attAID), stuAToken, gin.H{})
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/attempts/%d/score", attAID), teacherAToken, gin.H{"score": 5, "note": "Teacher A audit"})

	wStartB := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examBID), stuBToken, gin.H{"confirmed": true})
	attBID := uint(parseJSON(t, wStartB)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attBID), stuBToken, gin.H{})
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/attempts/%d/score", attBID), teacherBToken, gin.H{"score": 8, "note": "Teacher B audit"})

	wLogsB := do(t, srv, "GET", "/api/teacher/audit-logs?page=1&page_size=50", teacherBToken, nil)
	if wLogsB.Code != http.StatusOK {
		t.Fatalf("teacher B audit logs: want 200, got %d", wLogsB.Code)
	}
	logsB := parseJSON(t, wLogsB)["data"].([]interface{})
	if len(logsB) != 2 {
		t.Fatalf("teacher B should see exactly 2 scoped audit logs (submit B + update_score B), got %d: %+v", len(logsB), logsB)
	}
	for _, raw := range logsB {
		entry := raw.(map[string]interface{})
		targetID := uint(entry["target_id"].(float64))
		if targetID != attBID {
			t.Errorf("teacher B saw out-of-scope audit log: %+v", entry)
		}
	}

	wLogsA := do(t, srv, "GET", "/api/teacher/audit-logs?page=1&page_size=50", teacherAToken, nil)
	logsA := parseJSON(t, wLogsA)["data"].([]interface{})
	for _, raw := range logsA {
		entry := raw.(map[string]interface{})
		if strings.Contains(entry["details"].(string), "Teacher B audit") || uint(entry["target_id"].(float64)) == attBID {
			t.Errorf("teacher A saw Teacher B's audit log: %+v", entry)
		}
	}
}

func TestRule5A_AppealsOnlyAfterExamEndAndMaxOnePerSubmission(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	examID, _ := createPublishedExamForConcurrency(t, srv, teacherToken, 30, 1)
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, gin.H{})

	// 1. Before exam.end_time -> 409 APPEAL_BEFORE_EXAM_END.
	wBefore := do(t, srv, "POST", "/api/student/appeals", studentToken, gin.H{
		"submission_id": attemptID,
		"title":         "Early appeal",
		"content":       "Attempting to appeal before exam end_time.",
	})
	if wBefore.Code != http.StatusConflict || parseJSON(t, wBefore)["code"] != "APPEAL_BEFORE_EXAM_END" {
		t.Fatalf("appeal before end_time: want 409 APPEAL_BEFORE_EXAM_END, got %d (%s)", wBefore.Code, wBefore.Body.String())
	}

	// 2. After exam.end_time -> 1st appeal succeeds (201).
	testDB.Model(&models.Exam{}).Where("id = ?", examID).Update("end_time", time.Now().Add(-time.Minute))
	wFirst := do(t, srv, "POST", "/api/student/appeals", studentToken, gin.H{
		"submission_id": attemptID,
		"title":         "First appeal",
		"content":       "Please review my submission carefully.",
	})
	if wFirst.Code != http.StatusCreated {
		t.Fatalf("first appeal after end_time: want 201, got %d (%s)", wFirst.Code, wFirst.Body.String())
	}
	appealID := uint(parseJSON(t, wFirst)["appeal"].(map[string]interface{})["id"].(float64))

	// 3. Second appeal while pending -> 409 APPEAL_ALREADY_EXISTS.
	wDupPending := do(t, srv, "POST", "/api/student/appeals", studentToken, gin.H{
		"submission_id": attemptID,
		"title":         "Duplicate appeal",
		"content":       "Trying to submit another appeal on same submission.",
	})
	if wDupPending.Code != http.StatusConflict || parseJSON(t, wDupPending)["code"] != "APPEAL_ALREADY_EXISTS" {
		t.Fatalf("second appeal while pending: want 409 APPEAL_ALREADY_EXISTS, got %d (%s)", wDupPending.Code, wDupPending.Body.String())
	}

	// 4. Reject 1st appeal -> student STILL cannot submit a 2nd appeal for the same submission.
	wRej := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/appeals/%d/reject", appealID), teacherToken, gin.H{"response": "Confirmed grading"})
	if wRej.Code != http.StatusOK {
		t.Fatalf("reject appeal: want 200, got %d", wRej.Code)
	}
	wDupAfterReject := do(t, srv, "POST", "/api/student/appeals", studentToken, gin.H{
		"submission_id": attemptID,
		"title":         "Retry after reject",
		"content":       "Trying to submit again after rejection.",
	})
	if wDupAfterReject.Code != http.StatusConflict || parseJSON(t, wDupAfterReject)["code"] != "APPEAL_ALREADY_EXISTS" {
		t.Fatalf("second appeal after reject: want 409 APPEAL_ALREADY_EXISTS, got %d (%s)", wDupAfterReject.Code, wDupAfterReject.Body.String())
	}
}

func TestRule6A_ForbidDeletingClassroomWithPublishedExamsOrAttempts(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	now := time.Now()

	// 1. Classroom with ONLY a draft exam (0 attempts) -> CAN be deleted.
	wCls1 := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{"name": "Draft Only Class"})
	cls1ID := uint(parseJSON(t, wCls1)["class"].(map[string]interface{})["id"].(float64))
	wDraft := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title": "Draft Class Exam", "duration": 30, "classroom_id": cls1ID,
		"start_time": now.Add(-time.Minute), "end_time": now.Add(time.Hour),
	})
	draftExamID := uint(parseJSON(t, wDraft)["exam"].(map[string]interface{})["id"].(float64))

	wDel1 := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/classes/%d", cls1ID), teacherToken, nil)
	if wDel1.Code != http.StatusOK {
		t.Fatalf("delete class with draft-only exam: want 200, got %d (%s)", wDel1.Code, wDel1.Body.String())
	}
	var draftExam models.Exam
	testDB.First(&draftExam, draftExamID)
	if draftExam.Status != "draft" || draftExam.ClassroomID != nil {
		t.Fatalf("draft exam should remain draft with nil classroom_id, got status=%s cls=%v", draftExam.Status, draftExam.ClassroomID)
	}

	// 2. Classroom with a PUBLISHED exam -> MUST NOT be deleted (prevents turning private class exam into public exam).
	wCls2 := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{"name": "Published Exam Class"})
	cls2ID := uint(parseJSON(t, wCls2)["class"].(map[string]interface{})["id"].(float64))
	wPubExam := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title": "Private Class Exam", "duration": 30, "classroom_id": cls2ID,
		"start_time": now.Add(-time.Minute), "end_time": now.Add(time.Hour),
	})
	pubExamID := uint(parseJSON(t, wPubExam)["exam"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", pubExamID), teacherToken, gin.H{
		"questions": []gin.H{{"prompt": "Q?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 1}},
	})
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", pubExamID), teacherToken, nil)

	wDel2 := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/classes/%d", cls2ID), teacherToken, nil)
	if wDel2.Code != http.StatusConflict || parseJSON(t, wDel2)["code"] != "CLASSROOM_HAS_ACTIVE_EXAMS" {
		t.Fatalf("delete class with published exam: want 409 CLASSROOM_HAS_ACTIVE_EXAMS, got %d (%s)", wDel2.Code, wDel2.Body.String())
	}

	// Confirm the published exam still belongs to cls2ID and was NOT leaked as public (classroom_id IS NULL).
	var pubExam models.Exam
	testDB.First(&pubExam, pubExamID)
	if pubExam.ClassroomID == nil || *pubExam.ClassroomID != cls2ID {
		t.Fatalf("published exam classroom_id was modified: %v", pubExam.ClassroomID)
	}
}

func TestSecurity_CSVFormulaInjection_And_TrustedProxiesRateLimit(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	// 1. CSV Formula Injection neutralization
	testDB.Model(&models.User{}).Where("email = ?", "student@test.com").
		Update("full_name", `=CMD|' /C calc'!A0`)

	examID, _ := createPublishedExamForConcurrency(t, srv, teacherToken, 30, 1)
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	attID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attID), studentToken, gin.H{})

	wCSV := do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%d/results/export", examID), teacherToken, nil)
	if wCSV.Code != http.StatusOK {
		t.Fatalf("export csv: want 200, got %d", wCSV.Code)
	}
	raw := bytes.TrimPrefix(wCSV.Body.Bytes(), []byte{0xEF, 0xBB, 0xBF})
	records, err := csv.NewReader(bytes.NewReader(raw)).ReadAll()
	if err != nil || len(records) < 2 {
		t.Fatalf("parse exported CSV failed: err=%v rows=%d", err, len(records))
	}
	nameCell := records[1][0]
	if !strings.HasPrefix(nameCell, "'=CMD") {
		t.Fatalf("CSV formula injection NOT neutralized! got cell %q", nameCell)
	}

	// 2. TrustedProxies=nil prevents bypassing IPRateLimit via spoofed X-Forwarded-For headers.
	gin.SetMode(gin.ReleaseMode)
	defer gin.SetMode(gin.TestMode)

	cfg := config.LoadFromEnv()
	cfg.JWT.Secret = testJWTSecret
	cfg.Security.TrustedProxies = nil
	cfg.RateLimit.Disabled = false
	cfg.RateLimit.LoginMax = 2
	cfg.RateLimit.LoginWindow = time.Minute

	rlSrv := server.New(cfg, testDB)

	for i, spoofedIP := range []string{"1.1.1.1", "2.2.2.2", "3.3.3.3"} {
		body := bytes.NewBufferString(`{"email":"nope@test.com","password":"wrongpassword"}`)
		req := httptest.NewRequest(http.MethodPost, "/api/auth/login", body)
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-Forwarded-For", spoofedIP)
		req.RemoteAddr = "203.0.113.55:44444"
		w := httptest.NewRecorder()
		rlSrv.Engine().ServeHTTP(w, req)

		if i < 2 && w.Code == http.StatusTooManyRequests {
			t.Fatalf("request #%d unexpectedly rate-limited: %d", i+1, w.Code)
		}
		if i == 2 && w.Code != http.StatusTooManyRequests {
			t.Fatalf("request #3 with spoofed X-Forwarded-For=%s bypassed rate limit! want 429, got %d", spoofedIP, w.Code)
		}
	}
}
