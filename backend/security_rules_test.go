package main

import (
	"bytes"
	"context"
	"encoding/csv"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"exam-system-mvp/config"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"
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

	// Title and description edits are also forbidden once students have started taking the exam.
	wTitleLocked := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, gin.H{
		"title":       "Updated Title Only",
		"description": "Updated Description Only",
	})
	if wTitleLocked.Code != http.StatusConflict || parseJSON(t, wTitleLocked)["code"] != "EXAM_HAS_ATTEMPTS_LOCKED" {
		t.Fatalf("update title/description while in_progress: want 409 EXAM_HAS_ATTEMPTS_LOCKED, got %d (%s)", wTitleLocked.Code, wTitleLocked.Body.String())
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

	// Omitting current_password when changing password MUST be rejected (400).
	wPwdNoCur := do(t, srv, "PUT", "/api/profile", tokenB, gin.H{"password": "newpassword123"})
	if wPwdNoCur.Code != http.StatusBadRequest {
		t.Fatalf("update password without current_password: want 400, got %d (%s)", wPwdNoCur.Code, wPwdNoCur.Body.String())
	}

	// Student changes password via PUT /api/profile with valid current_password -> revokes tokenB via token_version++.
	wPwd := do(t, srv, "PUT", "/api/profile", tokenB, gin.H{"current_password": "123456", "password": "newpassword123"})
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
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/attempts/%d/score", attAID), teacherAToken, gin.H{"score": 1.5, "note": "Teacher A audit"})

	wStartB := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examBID), stuBToken, gin.H{"confirmed": true})
	attBID := uint(parseJSON(t, wStartB)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attBID), stuBToken, gin.H{})
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/attempts/%d/score", attBID), teacherBToken, gin.H{"score": 2.0, "note": "Teacher B audit"})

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

func TestFinalPatch_P0_AdminOnlyRoleChange_And_NoAddMemberHijack(t *testing.T) {
	srv := setupTestServer(t)

	// 1. Verify is_admin flag in Login, Profile, and Directory DTOs.
	wAdminLogin := do(t, srv, "POST", "/api/auth/login", "", gin.H{"email": "teacher@test.com", "password": "123456"})
	if wAdminLogin.Code != http.StatusOK {
		t.Fatalf("admin login: want 200, got %d", wAdminLogin.Code)
	}
	adminLoginJSON := parseJSON(t, wAdminLogin)
	adminToken := adminLoginJSON["token"].(string)
	if adminLoginJSON["user"].(map[string]interface{})["is_admin"] != true {
		t.Fatalf("expected seeded primary teacher is_admin=true in login response, got %+v", adminLoginJSON["user"])
	}
	wAdminProfile := do(t, srv, "GET", "/api/profile", adminToken, nil)
	if parseJSON(t, wAdminProfile)["user"].(map[string]interface{})["is_admin"] != true {
		t.Fatalf("expected is_admin=true in /api/profile")
	}

	// Create regular (non-admin) Teacher B and another Admin Teacher C (custom email, not teacher@test.com).
	hash, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.DefaultCost)
	teacherB := models.User{
		Email: "teacher-regular@test.com", PasswordHash: string(hash),
		FullName: "Regular Teacher B", Role: models.RoleTeacher, IsAdmin: false, TokenVersion: 1,
	}
	teacherC := models.User{
		Email: "admin-custom@university.edu", PasswordHash: string(hash),
		FullName: "Custom Admin C", Role: models.RoleTeacher, IsAdmin: true, TokenVersion: 1,
	}
	testDB.Create(&teacherB)
	testDB.Create(&teacherC)
	teacherBToken := loginUser(t, srv, "teacher-regular@test.com", "123456")

	wDir := do(t, srv, "GET", "/api/users/directory?q=teacher@test.com", teacherBToken, nil)
	dirUsers := parseJSON(t, wDir)["users"].([]interface{})
	if len(dirUsers) != 1 || dirUsers[0].(map[string]interface{})["is_admin"] != true {
		t.Fatalf("expected directory item to expose is_admin=true, got %+v", dirUsers)
	}

	// 2. P0-1: Teacher B enrolls Teacher A's student into Teacher B's own classroom -> MUST STILL be denied 403 on PUT/DELETE student.
	var stuA models.User
	testDB.Where("email = ?", "student@test.com").First(&stuA)

	wClsB := do(t, srv, "POST", "/api/teacher/classes", teacherBToken, gin.H{"name": "Trap Class B"})
	if wClsB.Code != http.StatusCreated {
		t.Fatalf("create class B: want 201, got %d", wClsB.Code)
	}
	clsBID := uint(parseJSON(t, wClsB)["class"].(map[string]interface{})["id"].(float64))

	wAddMem := do(t, srv, "POST", fmt.Sprintf("/api/teacher/classes/%d/members", clsBID), teacherBToken, gin.H{
		"student_id": stuA.ID,
	})
	if wAddMem.Code != http.StatusCreated {
		t.Fatalf("add student to class B: want 201, got %d (%s)", wAddMem.Code, wAddMem.Body.String())
	}

	wHijackEdit := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/students/%d", stuA.ID), teacherBToken, gin.H{
		"password": "hijackedPassword123",
	})
	if wHijackEdit.Code != http.StatusForbidden || parseJSON(t, wHijackEdit)["code"] != "PERMISSION_DENIED" {
		t.Fatalf("P0-1 regression: Teacher B edited Teacher A's student after AddMember! got %d (%s)", wHijackEdit.Code, wHijackEdit.Body.String())
	}
	wHijackDel := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/students/%d", stuA.ID), teacherBToken, nil)
	if wHijackDel.Code != http.StatusForbidden || parseJSON(t, wHijackDel)["code"] != "PERMISSION_DENIED" {
		t.Fatalf("P0-1 regression: Teacher B deleted Teacher A's student after AddMember! got %d (%s)", wHijackDel.Code, wHijackDel.Body.String())
	}

	// Teacher B CAN still edit/delete a student they created themselves, and Admin Teacher A CAN edit Teacher B's student.
	wOwnStu := do(t, srv, "POST", "/api/teacher/students", teacherBToken, gin.H{
		"full_name": "Owned By B", "email": "owned-by-b@test.com", "password": "password123",
	})
	ownStuID := uint(parseJSON(t, wOwnStu)["student"].(map[string]interface{})["id"].(float64))
	if w := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/students/%d", ownStuID), teacherBToken, gin.H{"full_name": "Updated By B"}); w.Code != http.StatusOK {
		t.Fatalf("creator Teacher B editing own student: want 200, got %d (%s)", w.Code, w.Body.String())
	}
	if w := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/students/%d", ownStuID), adminToken, gin.H{"full_name": "Updated By Admin"}); w.Code != http.StatusOK {
		t.Fatalf("admin editing student: want 200, got %d (%s)", w.Code, w.Body.String())
	}

	// 3. P0-2: Non-admin Teacher B CANNOT promote/demote anyone via PATCH /api/teacher/users/:id/role -> 403 PERMISSION_DENIED.
	wNonAdminRole := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/users/%d/role", stuA.ID), teacherBToken, gin.H{"role": "teacher"})
	if wNonAdminRole.Code != http.StatusForbidden || parseJSON(t, wNonAdminRole)["code"] != "PERMISSION_DENIED" {
		t.Fatalf("P0-2 regression: non-admin teacher promoted student! got %d (%s)", wNonAdminRole.Code, wNonAdminRole.Body.String())
	}

	// Admin CAN promote student and demote non-admin teacher, but CANNOT demote another is_admin=true teacher (regardless of email).
	if w := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/users/%d/role", stuA.ID), adminToken, gin.H{"role": "teacher"}); w.Code != http.StatusOK {
		t.Fatalf("admin promote student: want 200, got %d (%s)", w.Code, w.Body.String())
	}
	wDemoteAdminC := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/users/%d/role", teacherC.ID), adminToken, gin.H{"role": "student"})
	if wDemoteAdminC.Code != http.StatusForbidden || parseJSON(t, wDemoteAdminC)["code"] != "USER_CANNOT_DEMOTE_PRIMARY" {
		t.Fatalf("demoting is_admin=true teacher with custom email: want 403 USER_CANNOT_DEMOTE_PRIMARY, got %d (%s)", wDemoteAdminC.Code, wDemoteAdminC.Body.String())
	}
}

func TestFinalPatch_P1_2_3_4_Validation_And_P2_5_DedupQuestionID(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	// P1-2 & P1-3: Embedded PaginationQuery must not leak "PaginationQuery." and must reject page_size=-1.
	for _, url := range []string{
		"/api/users/directory?page=0",
		"/api/users/directory?page_size=-1",
		"/api/teacher/students?page_size=-1",
		"/api/student/history?page=0",
	} {
		tok := teacherToken
		if strings.HasPrefix(url, "/api/student/") {
			tok = studentToken
		}
		w := do(t, srv, "GET", url, tok, nil)
		if w.Code != http.StatusBadRequest {
			t.Fatalf("GET %s: want 400, got %d (%s)", url, w.Code, w.Body.String())
		}
		body := w.Body.String()
		if strings.Contains(body, "PaginationQuery") || strings.Contains(body, "eq=-1") || strings.Contains(body, "=1=1") {
			t.Errorf("GET %s returned leaked/malformed validation message: %s", url, body)
		}
	}

	// P1-4: Empty password "" on PUT /api/profile is a no-op (does not revoke session), whitespace-only is 400.
	if w := do(t, srv, "PUT", "/api/profile", studentToken, gin.H{"password": "", "bio": "Updated Bio"}); w.Code != http.StatusOK {
		t.Fatalf("PUT /api/profile with empty password: want 200, got %d (%s)", w.Code, w.Body.String())
	}
	if w := do(t, srv, "GET", "/api/profile", studentToken, nil); w.Code != http.StatusOK {
		t.Fatalf("token should still be valid after empty-password no-op: got %d", w.Code)
	}
	if w := do(t, srv, "PUT", "/api/profile", studentToken, gin.H{"password": "      "}); w.Code != http.StatusBadRequest {
		t.Fatalf("PUT /api/profile with whitespace-only password: want 400, got %d (%s)", w.Code, w.Body.String())
	}

	// P1-4 & P2-5: SaveAnswers & SubmitExam accept lowercase a..d, "" (clear), and deduplicate duplicate question_id (last wins).
	examID, qIDs := createPublishedExamForConcurrency(t, srv, teacherToken, 30, 2)
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))

	wSave := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attemptID), studentToken, gin.H{
		"answers": []gin.H{
			{"question_id": qIDs[0], "chosen_option": "b"},
			{"question_id": qIDs[0], "chosen_option": "a"}, // duplicate question_id -> last ("A") wins
			{"question_id": qIDs[1], "chosen_option": "c"},
			{"question_id": qIDs[1], "chosen_option": ""}, // clear selection
		},
	})
	if wSave.Code != http.StatusOK {
		t.Fatalf("SaveAnswers with lowercase/empty/duplicate question_id: want 200, got %d (%s)", wSave.Code, wSave.Body.String())
	}

	// Submit with duplicate question_id on Q2: first "B" (wrong), last "A" (correct) -> total score = 4.0.
	wSub := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, gin.H{
		"answers": []gin.H{
			{"question_id": qIDs[1], "chosen_option": "b"},
			{"question_id": qIDs[1], "chosen_option": "a"},
		},
	})
	if wSub.Code != http.StatusOK {
		t.Fatalf("SubmitExam with duplicate question_id: want 200, got %d (%s)", wSub.Code, wSub.Body.String())
	}
	subAttempt := parseJSON(t, wSub)["attempt"].(map[string]interface{})
	if subAttempt["score"].(float64) != 4.0 {
		t.Fatalf("expected score 4.0 after deduplicating duplicate question_id (last wins), got %v", subAttempt["score"])
	}
}

func TestFinalPatch_P1_5_ConditionalUpdateSession_And_P1_9_SoftDeleteIntegrity(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")

	// Create dedicated student, enroll in class, take exam, submit, create appeal.
	wStu := do(t, srv, "POST", "/api/teacher/students", teacherToken, gin.H{
		"full_name": "SoftDelete Student", "email": "softdel-stu@test.com", "password": "password123",
	})
	stuID := uint(parseJSON(t, wStu)["student"].(map[string]interface{})["id"].(float64))
	stuToken := loginUser(t, srv, "softdel-stu@test.com", "password123")

	// P1-5: Simulate concurrent password change bumping token_version while an older Login attempts UpdateSession with stale version.
	userRepo := repository.NewUserRepository(testDB)
	var before models.User
	testDB.First(&before, stuID)
	testDB.Model(&models.User{}).Where("id = ?", stuID).Updates(map[string]interface{}{
		"token_version":     before.TokenVersion + 1,
		"active_session_id": "newer-session-id",
	})
	rows, err := userRepo.UpdateSession(context.Background(), stuID, "stale-attacker-sid", before.TokenVersion)
	if err != nil {
		t.Fatalf("UpdateSession stale version error: %v", err)
	}
	if rows != 0 {
		t.Fatalf("P1-5 regression: UpdateSession with stale token_version updated %d rows (want 0)", rows)
	}
	var after models.User
	testDB.First(&after, stuID)
	if after.TokenVersion != before.TokenVersion+1 || after.ActiveSessionID != "newer-session-id" {
		t.Fatalf("P1-5 regression: stale UpdateSession downgraded token_version=%d sid=%q", after.TokenVersion, after.ActiveSessionID)
	}

	// Re-login cleanly to get active session matching bumped token_version.
	stuToken = loginUser(t, srv, "softdel-stu@test.com", "password123")

	// Enroll in classroom, complete exam, file appeal.
	wCls := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{"name": "SoftDelete Class"})
	clsID := uint(parseJSON(t, wCls)["class"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/teacher/classes/%d/members", clsID), teacherToken, gin.H{"student_id": stuID})

	examID, _ := createPublishedExamForConcurrency(t, srv, teacherToken, 30, 1)
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), stuToken, gin.H{"confirmed": true})
	attID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attID), stuToken, gin.H{})
	testDB.Model(&models.Exam{}).Where("id = ?", examID).Update("end_time", time.Now().Add(-time.Minute))

	wAppeal := do(t, srv, "POST", "/api/student/appeals", stuToken, gin.H{
		"submission_id": attID, "title": "Appeal before delete", "content": "Please review my historical attempt.",
	})
	appealID := uint(parseJSON(t, wAppeal)["appeal"].(map[string]interface{})["id"].(float64))

	// P1-9: Soft-delete student.
	if w := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/students/%d", stuID), teacherToken, nil); w.Code != http.StatusOK {
		t.Fatalf("delete student: want 200, got %d (%s)", w.Code, w.Body.String())
	}

	// (a) classroom_members cleaned up (no ghost members in gradebook/class detail).
	var memCount int64
	testDB.Model(&models.ClassroomMember{}).Where("student_id = ?", stuID).Count(&memCount)
	if memCount != 0 {
		t.Fatalf("expected 0 classroom_members after student delete, got %d", memCount)
	}

	// (b) Historical appeal detail STILL returns 200 with student full_name/email (not 404).
	wAppDetail := do(t, srv, "GET", fmt.Sprintf("/api/teacher/appeals/%d", appealID), teacherToken, nil)
	if wAppDetail.Code != http.StatusOK {
		t.Fatalf("GET appeal detail for soft-deleted student: want 200, got %d (%s)", wAppDetail.Code, wAppDetail.Body.String())
	}
	if parseJSON(t, wAppDetail)["student"].(map[string]interface{})["full_name"] != "SoftDelete Student" {
		t.Fatalf("appeal detail missing soft-deleted student's name: %s", wAppDetail.Body.String())
	}

	// (c) Historical exam results STILL show student full_name/email.
	wRes := do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%d/results", examID), teacherToken, nil)
	results := parseJSON(t, wRes)["results"].([]interface{})
	if len(results) != 1 || results[0].(map[string]interface{})["full_name"] != "SoftDelete Student" {
		t.Fatalf("exam results lost soft-deleted student name: %+v", results)
	}

	// (d) Re-registering or recreating with the soft-deleted email returns 409 (not 500).
	wReReg := do(t, srv, "POST", "/api/auth/register", "", gin.H{
		"full_name": "Reuse Email", "email": "softdel-stu@test.com", "password": "password123",
	})
	if wReReg.Code != http.StatusConflict {
		t.Fatalf("re-register with soft-deleted email: want 409, got %d (%s)", wReReg.Code, wReReg.Body.String())
	}
	wReCreate := do(t, srv, "POST", "/api/teacher/students", teacherToken, gin.H{
		"full_name": "Reuse Email", "email": "softdel-stu@test.com", "password": "password123",
	})
	if wReCreate.Code != http.StatusConflict {
		t.Fatalf("teacher create student with soft-deleted email: want 409, got %d (%s)", wReCreate.Code, wReCreate.Body.String())
	}
}

func TestCloneExam_CopiesQuestionsAsDraft_AndAuditLog(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")

	now := time.Now()
	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":       "Original Midterm Exam",
		"description": "Original description",
		"duration":    45,
		"start_time":  now.Add(-time.Hour),
		"end_time":    now.Add(2 * time.Hour),
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create source exam: want 201, got %d (%s)", wCreate.Code, wCreate.Body.String())
	}
	srcExam := parseJSON(t, wCreate)["exam"].(map[string]interface{})
	srcID := uint(srcExam["id"].(float64))
	srcCode := srcExam["exam_code"].(string)

	wQ := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", srcID), teacherToken, gin.H{
		"questions": []gin.H{
			{"prompt": "Clone Q1?", "option_a": "A1", "option_b": "B1", "option_c": "C1", "option_d": "D1", "correct_option": "A", "points": 2},
			{"prompt": "Clone Q2?", "option_a": "A2", "option_b": "B2", "option_c": "C2", "option_d": "D2", "correct_option": "C", "points": 3},
		},
	})
	if wQ.Code != http.StatusCreated {
		t.Fatalf("add questions: want 201, got %d", wQ.Code)
	}
	if wPub := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", srcID), teacherToken, nil); wPub.Code != http.StatusOK {
		t.Fatalf("publish source exam: want 200, got %d", wPub.Code)
	}

	// Clone with custom title/duration/schedule into a brand new draft exam.
	wClone := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/clone", srcID), teacherToken, gin.H{
		"title":      "Midterm Exam - Semester 2",
		"duration":   60,
		"start_time": now.Add(24 * time.Hour),
		"end_time":   now.Add(48 * time.Hour),
	})
	if wClone.Code != http.StatusCreated {
		t.Fatalf("clone exam: want 201, got %d (%s)", wClone.Code, wClone.Body.String())
	}
	cloned := parseJSON(t, wClone)["exam"].(map[string]interface{})
	clonedID := uint(cloned["id"].(float64))
	if clonedID == srcID {
		t.Fatal("cloned exam must have a distinct ID")
	}
	if cloned["exam_code"].(string) == srcCode {
		t.Fatal("cloned exam must have a new exam_code")
	}
	if cloned["status"].(string) != "draft" {
		t.Fatalf("cloned exam must start as draft, got %v", cloned["status"])
	}
	if cloned["title"].(string) != "Midterm Exam - Semester 2" || int(cloned["duration"].(float64)) != 60 {
		t.Fatalf("cloned exam fields mismatch: %+v", cloned)
	}
	qs := cloned["questions"].([]interface{})
	if len(qs) != 2 {
		t.Fatalf("expected 2 copied questions, got %d", len(qs))
	}

	// Cloned exam is draft, so teacher can freely add another question.
	wAddExtra := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", clonedID), teacherToken, gin.H{
		"questions": []gin.H{
			{"prompt": "Clone Q3?", "option_a": "A3", "option_b": "B3", "option_c": "C3", "option_d": "D3", "correct_option": "D", "points": 5},
		},
	})
	if wAddExtra.Code != http.StatusCreated {
		t.Fatalf("add question to cloned draft: want 201, got %d (%s)", wAddExtra.Code, wAddExtra.Body.String())
	}

	var cloneLogCount int64
	testDB.Model(&models.AuditLog{}).Where("action = ? AND target_id = ?", "CLONE_EXAM", clonedID).Count(&cloneLogCount)
	if cloneLogCount != 1 {
		t.Fatalf("expected 1 CLONE_EXAM audit log, got %d", cloneLogCount)
	}

	// Default clone with empty body on a live exam generates "[Bản sao] ..." title
	// and automatically shifts default schedule into the future so publishing won't trap the teacher.
	wDefaultClone := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/clone", srcID), teacherToken, nil)
	if wDefaultClone.Code != http.StatusCreated {
		t.Fatalf("default clone: want 201, got %d (%s)", wDefaultClone.Code, wDefaultClone.Body.String())
	}
	defExam := parseJSON(t, wDefaultClone)["exam"].(map[string]interface{})
	if !strings.HasPrefix(defExam["title"].(string), "[Bản sao] ") {
		t.Fatalf("expected default cloned title prefix '[Bản sao] ', got %q", defExam["title"])
	}
	parsedStart, err := time.Parse(time.RFC3339Nano, defExam["start_time"].(string))
	if err != nil || !parsedStart.After(time.Now().Add(-time.Second)) {
		t.Fatalf("default clone of live exam should shift start_time into future, got %v (err=%v)", defExam["start_time"], err)
	}
	parsedEnd, err := time.Parse(time.RFC3339Nano, defExam["end_time"].(string))
	if err != nil || !parsedEnd.After(parsedStart) {
		t.Fatalf("default clone end_time must be after start_time, got start=%v end=%v", parsedStart, parsedEnd)
	}
}

func TestLiveExamLock_ForbidsScheduleEditAndDeleteWhileLiveEvenWithZeroAttempts(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")

	now := time.Now()
	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":      "Live Window Exam",
		"duration":   30,
		"start_time": now.Add(-10 * time.Minute),
		"end_time":   now.Add(2 * time.Hour),
	})
	examID := uint(parseJSON(t, wCreate)["exam"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{
			{"prompt": "Live Q?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 1},
		},
	})
	if wPub := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil); wPub.Code != http.StatusOK {
		t.Fatalf("publish live exam: want 200, got %d", wPub.Code)
	}

	// Even with 0 attempts, modifying start_time, end_time, duration, or status while live must return 409 EXAM_IN_PROGRESS_LOCKED.
	lockedPayloads := []struct {
		name string
		body gin.H
	}{
		{"start_time", gin.H{"start_time": now.Add(-30 * time.Minute)}},
		{"end_time", gin.H{"end_time": now.Add(4 * time.Hour)}},
		{"duration", gin.H{"duration": 45}},
		{"status", gin.H{"status": "draft"}},
	}
	for _, tc := range lockedPayloads {
		w := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, tc.body)
		if w.Code != http.StatusConflict || parseJSON(t, w)["code"] != "EXAM_IN_PROGRESS_LOCKED" {
			t.Errorf("update %s while live (0 attempts): want 409 EXAM_IN_PROGRESS_LOCKED, got %d (%s)", tc.name, w.Code, w.Body.String())
		}
	}

	// Deleting a live published exam must also be blocked with 409 EXAM_IN_PROGRESS_LOCKED.
	wDel := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, nil)
	if wDel.Code != http.StatusConflict || parseJSON(t, wDel)["code"] != "EXAM_IN_PROGRESS_LOCKED" {
		t.Fatalf("delete live exam (0 attempts): want 409 EXAM_IN_PROGRESS_LOCKED, got %d (%s)", wDel.Code, wDel.Body.String())
	}

	// Editing title and description is also forbidden while live (teachers should clone instead).
	wTitle := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, gin.H{
		"title":       "Live Window Exam (Clarified)",
		"description": "Updated note",
	})
	if wTitle.Code != http.StatusConflict || parseJSON(t, wTitle)["code"] != "EXAM_IN_PROGRESS_LOCKED" {
		t.Fatalf("update title/description while live: want 409 EXAM_IN_PROGRESS_LOCKED, got %d (%s)", wTitle.Code, wTitle.Body.String())
	}
}

func TestGetResult_AutoGradesExpiredTimeUpAttempt_AndAvailableIncludesAttemptID(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	now := time.Now()
	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":      "TimeUp Result Exam",
		"duration":   10,
		"start_time": now.Add(-time.Hour),
		"end_time":   now.Add(2 * time.Hour),
	})
	examID := uint(parseJSON(t, wCreate)["exam"].(map[string]interface{})["id"].(float64))
	wQ := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{
			{"prompt": "Q1?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "B", "points": 10},
		},
	})
	qID := uint(parseJSON(t, wQ)["questions"].([]interface{})[0].(map[string]interface{})["id"].(float64))
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)

	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	attID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attID), studentToken, gin.H{
		"answers": []gin.H{{"question_id": qID, "chosen_option": "B"}},
	})

	// Simulate an attempt whose deadline passed (time_up) but has NOT yet been graded by the background worker.
	testDB.Model(&models.ExamAttempt{}).Where("id = ?", attID).Update("started_at", time.Now().Add(-10*time.Minute-2*time.Second))

	// Clicking "Xem kết quả" calls GET /api/student/attempts/:id/result -> must auto-grade and return 200 (not 409).
	wRes := do(t, srv, "GET", fmt.Sprintf("/api/student/attempts/%d/result", attID), studentToken, nil)
	if wRes.Code != http.StatusOK {
		t.Fatalf("GET result on expired time_up attempt: want 200, got %d (%s)", wRes.Code, wRes.Body.String())
	}
	resBody := parseJSON(t, wRes)
	attObj := resBody["attempt"].(map[string]interface{})
	if attObj["status"].(string) != "completed" || attObj["score"].(float64) != 10 {
		t.Fatalf("expected auto-graded score=10 completed, got %+v", attObj)
	}

	// Verify GET /api/student/exams/available includes attempt_id, score, and attempt.
	wAvail := do(t, srv, "GET", "/api/student/exams/available", studentToken, nil)
	if wAvail.Code != http.StatusOK {
		t.Fatalf("GET available exams: want 200, got %d", wAvail.Code)
	}
	foundExam := false
	for _, raw := range parseJSON(t, wAvail)["exams"].([]interface{}) {
		ex := raw.(map[string]interface{})
		if uint(ex["id"].(float64)) == examID {
			foundExam = true
			if uint(ex["attempt_id"].(float64)) != attID {
				t.Fatalf("available exam missing/wrong attempt_id: %+v", ex)
			}
			if ex["score"].(float64) != 10 {
				t.Fatalf("available exam missing/wrong score: %+v", ex)
			}
		}
	}
	if !foundExam {
		t.Fatalf("exam %d not found in available exams", examID)
	}

	// Verify GET /api/teacher/exams includes attempt_count = 1.
	wList := do(t, srv, "GET", "/api/teacher/exams", teacherToken, nil)
	if wList.Code != http.StatusOK {
		t.Fatalf("GET teacher exams: want 200, got %d", wList.Code)
	}
	for _, raw := range parseJSON(t, wList)["exams"].([]interface{}) {
		ex := raw.(map[string]interface{})
		if uint(ex["id"].(float64)) == examID {
			if int64(ex["attempt_count"].(float64)) != 1 {
				t.Fatalf("expected attempt_count=1 on teacher exam list, got %+v", ex["attempt_count"])
			}
		}
	}
}

func TestEndedExamLock_ForbidsAllEditsAfterEndTime(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	now := time.Now()
	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":       "Ended Exam Lock Test",
		"description": "Original description",
		"duration":    30,
		"start_time":  now.Add(-3 * time.Hour),
		"end_time":    now.Add(-1 * time.Hour),
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create ended exam: want 201, got %d (%s)", wCreate.Code, wCreate.Body.String())
	}
	examID := uint(parseJSON(t, wCreate)["exam"].(map[string]interface{})["id"].(float64))

	do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{
			{"prompt": "Ended Q?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "C", "points": 1},
		},
	})

	// Publishing a draft whose end_time is already in the past must be rejected with 422 EXAM_END_TIME_IN_PAST.
	if wPubPast := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil); wPubPast.Code != http.StatusUnprocessableEntity || parseJSON(t, wPubPast)["code"] != "EXAM_END_TIME_IN_PAST" {
		t.Fatalf("publish past-end_time draft via PATCH: want 422 EXAM_END_TIME_IN_PAST, got %d (%s)", wPubPast.Code, wPubPast.Body.String())
	}
	if wPutPubPast := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, gin.H{"status": "published"}); wPutPubPast.Code != http.StatusUnprocessableEntity || parseJSON(t, wPutPubPast)["code"] != "EXAM_END_TIME_IN_PAST" {
		t.Fatalf("publish past-end_time draft via PUT: want 422 EXAM_END_TIME_IN_PAST, got %d (%s)", wPutPubPast.Code, wPutPubPast.Body.String())
	}

	// Update schedule to future, publish, then fast-forward end_time into the past.
	if wFix := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, gin.H{
		"start_time": now.Add(10 * time.Minute),
		"end_time":   now.Add(2 * time.Hour),
	}); wFix.Code != http.StatusOK {
		t.Fatalf("update schedule before publish: want 200, got %d (%s)", wFix.Code, wFix.Body.String())
	}
	if wPub := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil); wPub.Code != http.StatusOK {
		t.Fatalf("publish valid exam: want 200, got %d (%s)", wPub.Code, wPub.Body.String())
	}
	testDB.Model(&models.Exam{}).Where("id = ?", examID).Updates(map[string]interface{}{
		"start_time": now.Add(-3 * time.Hour),
		"end_time":   now.Add(-1 * time.Hour),
	})

	// Once published & ended (even with 0 attempts), ALL edits must be rejected with 409 EXAM_ENDED_LOCKED.
	payloads := []struct {
		name string
		body gin.H
	}{
		{"title", gin.H{"title": "Tampered Title"}},
		{"description", gin.H{"description": "Tampered Description"}},
		{"duration", gin.H{"duration": 60}},
		{"start_time", gin.H{"start_time": now.Add(10 * time.Minute)}},
		{"end_time", gin.H{"end_time": now.Add(2 * time.Hour)}},
		{"status_draft", gin.H{"status": "draft"}},
		{"classroom_id", gin.H{"classroom_id": 0}},
		{"empty_body", gin.H{}},
	}
	for _, tc := range payloads {
		w := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, tc.body)
		if w.Code != http.StatusConflict || parseJSON(t, w)["code"] != "EXAM_ENDED_LOCKED" {
			t.Errorf("update %s on ended published exam (0 attempts): want 409 EXAM_ENDED_LOCKED, got %d (%s)", tc.name, w.Code, w.Body.String())
		}
	}

	// Cloning an ended exam must still work and produce a fresh draft exam.
	wClone := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/clone", examID), teacherToken, gin.H{
		"title":      "Cloned From Ended Exam",
		"start_time": now.Add(1 * time.Hour),
		"end_time":   now.Add(4 * time.Hour),
	})
	if wClone.Code != http.StatusCreated {
		t.Fatalf("clone ended exam: want 201, got %d (%s)", wClone.Code, wClone.Body.String())
	}

	// Also verify an exam taken by a student and then ended cannot be edited or deleted,
	// preserving student result & answer visibility.
	wCreate2 := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":      "Taken Then Ended Exam",
		"duration":   15,
		"start_time": now.Add(-30 * time.Minute),
		"end_time":   now.Add(30 * time.Minute),
	})
	examID2 := uint(parseJSON(t, wCreate2)["exam"].(map[string]interface{})["id"].(float64))
	wQ2 := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID2), teacherToken, gin.H{
		"questions": []gin.H{
			{"prompt": "Q2?", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 5},
		},
	})
	qID2 := uint(parseJSON(t, wQ2)["questions"].([]interface{})[0].(map[string]interface{})["id"].(float64))
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID2), teacherToken, nil)

	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID2), studentToken, gin.H{"confirmed": true})
	attID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attID), studentToken, gin.H{
		"answers": []gin.H{{"question_id": qID2, "chosen_option": "A"}},
	})

	// Fast-forward exam end_time to the past.
	testDB.Model(&models.Exam{}).Where("id = ?", examID2).Update("end_time", time.Now().Add(-5*time.Minute))

	wEditEnded := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID2), teacherToken, gin.H{"title": "Cannot Edit After End"})
	if wEditEnded.Code != http.StatusConflict || parseJSON(t, wEditEnded)["code"] != "EXAM_ENDED_LOCKED" {
		t.Fatalf("edit title on ended exam with attempts: want 409 EXAM_ENDED_LOCKED, got %d (%s)", wEditEnded.Code, wEditEnded.Body.String())
	}

	wDelEnded := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/exams/%d", examID2), teacherToken, nil)
	if wDelEnded.Code != http.StatusConflict || parseJSON(t, wDelEnded)["code"] != "EXAM_HAS_ATTEMPTS_LOCKED" {
		t.Fatalf("delete ended exam with attempts: want 409 EXAM_HAS_ATTEMPTS_LOCKED, got %d (%s)", wDelEnded.Code, wDelEnded.Body.String())
	}

	// Student can still view full result & correct answers uninterrupted.
	wRes := do(t, srv, "GET", fmt.Sprintf("/api/student/attempts/%d/result", attID), studentToken, nil)
	if wRes.Code != http.StatusOK {
		t.Fatalf("student GET result after exam ended: want 200, got %d (%s)", wRes.Code, wRes.Body.String())
	}
	if show, _ := parseJSON(t, wRes)["show_correct_answers"].(bool); !show {
		t.Fatalf("expected show_correct_answers=true after exam ended")
	}
}

func TestQuestionBank_AndQuestionReuse_WithLiveLockAndHorizontalIsolation(t *testing.T) {
	srv := setupTestServer(t)
	teacherAToken := loginUser(t, srv, "teacher@test.com", "123456")

	// Create Teacher B to verify horizontal isolation (Rule 4B).
	hashB, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.DefaultCost)
	teacherB := models.User{
		Email: "teacher-qbank-b@test.com", PasswordHash: string(hashB),
		FullName: "Teacher QBank B", Role: models.RoleTeacher, TokenVersion: 1,
	}
	testDB.Create(&teacherB)
	teacherBToken := loginUser(t, srv, "teacher-qbank-b@test.com", "123456")

	// 1. Teacher A creates a bank item and bulk-creates 2 more.
	wCreate := do(t, srv, "POST", "/api/teacher/question-bank", teacherAToken, gin.H{
		"category":       "Lập trình Go",
		"difficulty":     "hard",
		"prompt":         "Goroutine sử dụng cơ chế đồng bộ nào trong stdlib?",
		"option_a":       "channel",
		"option_b":       "fork",
		"option_c":       "pthread",
		"option_d":       "eval",
		"correct_option": "A",
		"points":         2,
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create bank item: want 201, got %d (%s)", wCreate.Code, wCreate.Body.String())
	}
	bankItemID := uint(parseJSON(t, wCreate)["item"].(map[string]interface{})["id"].(float64))

	wBulk := do(t, srv, "POST", "/api/teacher/question-bank/bulk", teacherAToken, gin.H{
		"questions": []gin.H{
			{"category": "Lập trình Go", "difficulty": "easy", "prompt": "Từ khóa khai báo gói trong Go?", "option_a": "module", "option_b": "package", "option_c": "import", "option_d": "namespace", "correct_option": "B", "points": 1},
			{"category": "Docker", "difficulty": "medium", "prompt": "Lệnh build & chạy docker compose?", "option_a": "docker run", "option_b": "docker compose up --build", "option_c": "docker init", "option_d": "docker pull", "correct_option": "B", "points": 1.5},
		},
	})
	if wBulk.Code != http.StatusCreated {
		t.Fatalf("bulk create bank items: want 201, got %d (%s)", wBulk.Code, wBulk.Body.String())
	}

	// Filter by category & difficulty.
	wFilter := do(t, srv, "GET", "/api/teacher/question-bank?category=L%E1%BA%ADp%20tr%C3%ACnh%20Go&difficulty=hard", teacherAToken, nil)
	if wFilter.Code != http.StatusOK {
		t.Fatalf("list bank filtered: want 200, got %d (%s)", wFilter.Code, wFilter.Body.String())
	}
	filteredBody := parseJSON(t, wFilter)
	filteredItems := filteredBody["items"].([]interface{})
	if len(filteredItems) != 1 || uint(filteredItems[0].(map[string]interface{})["id"].(float64)) != bankItemID {
		t.Fatalf("expected 1 filtered bank item id=%d, got %+v", bankItemID, filteredItems)
	}

	// Update bank item.
	wUpd := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/question-bank/%d", bankItemID), teacherAToken, gin.H{
		"category":       "Lập trình Go",
		"difficulty":     "medium",
		"prompt":         "Goroutine giao tiếp an toàn qua cấu trúc nào?",
		"option_a":       "channel",
		"option_b":       "fork",
		"option_c":       "pthread",
		"option_d":       "eval",
		"correct_option": "A",
		"points":         2.5,
	})
	if wUpd.Code != http.StatusOK {
		t.Fatalf("update bank item: want 200, got %d (%s)", wUpd.Code, wUpd.Body.String())
	}

	// 2. Teacher A creates a live published source exam and a target draft exam.
	srcExamID, srcQIDs := createPublishedExamForConcurrency(t, srv, teacherAToken, 30, 2)

	// Save questions from a LIVE published exam to the bank (read-only on exam -> allowed!).
	wSaveBank := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions/save-to-bank", srcExamID), teacherAToken, gin.H{
		"category":   "Đề mẫu lưu trữ",
		"difficulty": "easy",
	})
	if wSaveBank.Code != http.StatusCreated {
		t.Fatalf("save live exam questions to bank: want 201, got %d (%s)", wSaveBank.Code, wSaveBank.Body.String())
	}
	if int(parseJSON(t, wSaveBank)["count"].(float64)) != 2 {
		t.Fatalf("expected 2 saved bank items, got %s", wSaveBank.Body.String())
	}

	// Teacher A creates a fresh draft exam.
	now := time.Now()
	wDraft := do(t, srv, "POST", "/api/teacher/exams", teacherAToken, gin.H{
		"title":      "Target Draft For Reuse",
		"duration":   45,
		"start_time": now.Add(1 * time.Hour),
		"end_time":   now.Add(3 * time.Hour),
	})
	draftExamID := uint(parseJSON(t, wDraft)["exam"].(map[string]interface{})["id"].(float64))

	// List reusable exam questions excluding draftExamID.
	wReuseList := do(t, srv, "GET", fmt.Sprintf("/api/teacher/questions?exam_id=%d&exclude_exam_id=%d", srcExamID, draftExamID), teacherAToken, nil)
	if wReuseList.Code != http.StatusOK {
		t.Fatalf("list reusable questions: want 200, got %d (%s)", wReuseList.Code, wReuseList.Body.String())
	}
	if len(parseJSON(t, wReuseList)["questions"].([]interface{})) != 2 {
		t.Fatalf("expected 2 reusable questions from srcExam, got %s", wReuseList.Body.String())
	}

	// Copy 1 question from srcExam + 1 question from question bank into draftExamID.
	wCopy := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions/copy", draftExamID), teacherAToken, gin.H{
		"question_ids":  []uint{srcQIDs[0]},
		"bank_item_ids": []uint{bankItemID},
	})
	if wCopy.Code != http.StatusCreated {
		t.Fatalf("copy questions into draft: want 201, got %d (%s)", wCopy.Code, wCopy.Body.String())
	}
	copiedQs := parseJSON(t, wCopy)["questions"].([]interface{})
	if len(copiedQs) != 2 {
		t.Fatalf("expected 2 copied questions, got %d", len(copiedQs))
	}

	// Verify COPY_QUESTIONS audit log was created.
	var copyLogCount int64
	testDB.Model(&models.AuditLog{}).Where("action = ? AND target_id = ?", "COPY_QUESTIONS", draftExamID).Count(&copyLogCount)
	if copyLogCount != 1 {
		t.Fatalf("expected 1 COPY_QUESTIONS audit log, got %d", copyLogCount)
	}

	// Deep-copy independence: deleting bank item does NOT delete copied question in draft exam.
	if wDelBank := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/question-bank/%d", bankItemID), teacherAToken, nil); wDelBank.Code != http.StatusOK {
		t.Fatalf("delete bank item: want 200, got %d (%s)", wDelBank.Code, wDelBank.Body.String())
	}
	wGetDraft := do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%d", draftExamID), teacherAToken, nil)
	if len(parseJSON(t, wGetDraft)["exam"].(map[string]interface{})["questions"].([]interface{})) != 2 {
		t.Fatalf("deleting bank item must not affect copied questions in exam")
	}

	// 3. Live/published exam MUST reject copying questions into it (409 EXAM_NOT_DRAFT).
	wCopyLive := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions/copy", srcExamID), teacherAToken, gin.H{
		"question_ids": []uint{srcQIDs[0]},
	})
	if wCopyLive.Code != http.StatusConflict || parseJSON(t, wCopyLive)["code"] != "EXAM_NOT_DRAFT" {
		t.Fatalf("copy questions into live published exam: want 409 EXAM_NOT_DRAFT, got %d (%s)", wCopyLive.Code, wCopyLive.Body.String())
	}

	// 4. Horizontal Isolation (Rule 4B): Teacher B cannot view/copy/save/modify Teacher A's bank or questions.
	wBList := do(t, srv, "GET", "/api/teacher/question-bank", teacherBToken, nil)
	if len(parseJSON(t, wBList)["items"].([]interface{})) != 0 {
		t.Fatalf("teacher B must not see Teacher A's bank items: %s", wBList.Body.String())
	}
	wBReuse := do(t, srv, "GET", "/api/teacher/questions", teacherBToken, nil)
	if len(parseJSON(t, wBReuse)["questions"].([]interface{})) != 0 {
		t.Fatalf("teacher B must not see Teacher A's exam questions: %s", wBReuse.Body.String())
	}

	wBDraft := do(t, srv, "POST", "/api/teacher/exams", teacherBToken, gin.H{
		"title":      "Teacher B Draft",
		"duration":   30,
		"start_time": now.Add(1 * time.Hour),
		"end_time":   now.Add(2 * time.Hour),
	})
	bDraftID := uint(parseJSON(t, wBDraft)["exam"].(map[string]interface{})["id"].(float64))

	wBStealQ := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions/copy", bDraftID), teacherBToken, gin.H{
		"question_ids": []uint{srcQIDs[0]},
	})
	if wBStealQ.Code != http.StatusNotFound {
		t.Fatalf("teacher B copying Teacher A's exam question: want 404, got %d (%s)", wBStealQ.Code, wBStealQ.Body.String())
	}

	wBSaveForeign := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions/save-to-bank", srcExamID), teacherBToken, gin.H{})
	if wBSaveForeign.Code != http.StatusNotFound {
		t.Fatalf("teacher B saving Teacher A's exam to bank: want 404, got %d (%s)", wBSaveForeign.Code, wBSaveForeign.Body.String())
	}

	// Teacher B creates a bank item; Teacher A tries to delete it -> 403 PERMISSION_DENIED.
	wBBank := do(t, srv, "POST", "/api/teacher/question-bank", teacherBToken, gin.H{
		"prompt": "B private?", "option_a": "1", "option_b": "2", "option_c": "3", "option_d": "4", "correct_option": "A", "points": 1,
	})
	bBankID := uint(parseJSON(t, wBBank)["item"].(map[string]interface{})["id"].(float64))
	wADelForeign := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/question-bank/%d", bBankID), teacherAToken, nil)
	if wADelForeign.Code != http.StatusForbidden || parseJSON(t, wADelForeign)["code"] != "PERMISSION_DENIED" {
		t.Fatalf("teacher A deleting Teacher B's bank item: want 403 PERMISSION_DENIED, got %d (%s)", wADelForeign.Code, wADelForeign.Body.String())
	}
}

func TestMediumPriorityFixes_GuardsScoreCapLateSubmitAndTeacherAttemptDetail(t *testing.T) {
	srv := setupTestServer(t)
	teacherAToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	// Create Teacher B for Rule 4B isolation on GET /api/teacher/attempts/:id
	hashB, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.DefaultCost)
	teacherB := models.User{
		Email:        "teacher-med-b@test.com",
		PasswordHash: string(hashB),
		FullName:     "Teacher Medium B",
		Role:         models.RoleTeacher,
		TokenVersion: 1,
	}
	testDB.Create(&teacherB)
	teacherBToken := loginUser(t, srv, "teacher-med-b@test.com", "123456")

	// 1. Create a classroom, enroll student@test.com, create & publish a 2-question (4.0 pts total) class exam.
	wCls := do(t, srv, "POST", "/api/teacher/classes", teacherAToken, gin.H{"name": "Lớp Guard Thi"})
	if wCls.Code != http.StatusCreated {
		t.Fatalf("create class: want 201, got %d (%s)", wCls.Code, wCls.Body.String())
	}
	clsID := uint(parseJSON(t, wCls)["class"].(map[string]interface{})["id"].(float64))

	var stuUser models.User
	testDB.Where("email = ?", "student@test.com").First(&stuUser)
	wAdd := do(t, srv, "POST", fmt.Sprintf("/api/teacher/classes/%d/members", clsID), teacherAToken, gin.H{"student_id": stuUser.ID})
	if wAdd.Code != http.StatusCreated {
		t.Fatalf("add member: want 201, got %d (%s)", wAdd.Code, wAdd.Body.String())
	}

	now := time.Now()
	wExam := do(t, srv, "POST", "/api/teacher/exams", teacherAToken, gin.H{
		"title":        "Medium Guard Exam",
		"duration":     30,
		"classroom_id": clsID,
		"start_time":   now.Add(-time.Minute),
		"end_time":     now.Add(2 * time.Hour),
	})
	examID := uint(parseJSON(t, wExam)["exam"].(map[string]interface{})["id"].(float64))
	wQs := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherAToken, gin.H{
		"questions": []gin.H{
			{"prompt": "Q1?", "option_a": "A1", "option_b": "B1", "option_c": "C1", "option_d": "D1", "correct_option": "A", "points": 2.0},
			{"prompt": "Q2?", "option_a": "A2", "option_b": "B2", "option_c": "C2", "option_d": "D2", "correct_option": "B", "points": 2.0},
		},
	})
	rawQs := parseJSON(t, wQs)["questions"].([]interface{})
	q1ID := uint(rawQs[0].(map[string]interface{})["id"].(float64))
	q2ID := uint(rawQs[1].(map[string]interface{})["id"].(float64))
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherAToken, nil)

	// Student starts exam and saves Q1=A
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	if wStart.Code != http.StatusOK {
		t.Fatalf("start exam: want 200, got %d (%s)", wStart.Code, wStart.Body.String())
	}
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attemptID), studentToken, gin.H{
		"question_id": q1ID, "chosen_option": "A",
	})

	// 2. Guard: Teacher CANNOT reset an attempt while student is actively taking the exam.
	wResetActive := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/attempts/%d", attemptID), teacherAToken, nil)
	if wResetActive.Code != http.StatusConflict || parseJSON(t, wResetActive)["code"] != "ATTEMPT_IN_PROGRESS_RESET_FORBIDDEN" {
		t.Fatalf("reset active attempt: want 409 ATTEMPT_IN_PROGRESS_RESET_FORBIDDEN, got %d (%s)", wResetActive.Code, wResetActive.Body.String())
	}

	// 3. Guard: Teacher CANNOT remove student from classroom while student has an active in-progress exam.
	wRemoveActive := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/classes/%d/members/%d", clsID, stuUser.ID), teacherAToken, nil)
	if wRemoveActive.Code != http.StatusConflict || parseJSON(t, wRemoveActive)["code"] != "CLASSROOM_MEMBER_ACTIVE_EXAM" {
		t.Fatalf("remove active member: want 409 CLASSROOM_MEMBER_ACTIVE_EXAM, got %d (%s)", wRemoveActive.Code, wRemoveActive.Body.String())
	}

	// 4. Late submission past gracePeriod returns 200 with explicit submitted_after_grace=true & unapplied_answers_count=1.
	//    Q1=A was already saved; Q2=B is sent after deadline+5s so Q2 is NOT applied (only Q1 graded -> score 2.0).
	testDB.Model(&models.ExamAttempt{}).Where("id = ?", attemptID).
		Update("started_at", time.Now().Add(-35*time.Minute))
	wLateSubmit := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, gin.H{
		"answers": []gin.H{
			{"question_id": q1ID, "chosen_option": "A"},
			{"question_id": q2ID, "chosen_option": "B"},
		},
	})
	if wLateSubmit.Code != http.StatusOK {
		t.Fatalf("late submit: want 200, got %d (%s)", wLateSubmit.Code, wLateSubmit.Body.String())
	}
	lateBody := parseJSON(t, wLateSubmit)
	if lateBody["submitted_after_grace"] != true || lateBody["unapplied_answers_count"].(float64) != 1 {
		t.Fatalf("expected submitted_after_grace=true and unapplied_answers_count=1, got %+v", lateBody)
	}
	if lateBody["attempt"].(map[string]interface{})["score"].(float64) != 2.0 {
		t.Fatalf("expected late submit to grade only previously saved Q1 (score=2.0), got %+v", lateBody["attempt"])
	}

	// 5. After student finishes exam, removing student from class succeeds (200).
	wRemoveAfter := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/classes/%d/members/%d", clsID, stuUser.ID), teacherAToken, nil)
	if wRemoveAfter.Code != http.StatusOK {
		t.Fatalf("remove member after submit: want 200, got %d (%s)", wRemoveAfter.Code, wRemoveAfter.Body.String())
	}

	// 6. Score cap: max points is 4.0 -> 4.01 rejected with 422 SCORE_EXCEEDS_MAX_POINTS; 4.0 succeeds.
	wOverScore := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/attempts/%d/score", attemptID), teacherAToken, gin.H{
		"score": 4.01, "teacher_note": "Typo over max",
	})
	if wOverScore.Code != http.StatusUnprocessableEntity || parseJSON(t, wOverScore)["code"] != "SCORE_EXCEEDS_MAX_POINTS" {
		t.Fatalf("score over max: want 422 SCORE_EXCEEDS_MAX_POINTS, got %d (%s)", wOverScore.Code, wOverScore.Body.String())
	}
	wExactMax := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/attempts/%d/score", attemptID), teacherAToken, gin.H{
		"score": 4.0, "teacher_note": "Adjusted to max",
	})
	if wExactMax.Code != http.StatusOK {
		t.Fatalf("score at exact max 4.0: want 200, got %d (%s)", wExactMax.Code, wExactMax.Body.String())
	}

	// 7. GET /api/teacher/exams/:id/results returns total_points = 4.0
	wResults := do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%d/results", examID), teacherAToken, nil)
	if wResults.Code != http.StatusOK || parseJSON(t, wResults)["total_points"].(float64) != 4.0 {
		t.Fatalf("expected results total_points=4.0, got %d (%s)", wResults.Code, wResults.Body.String())
	}

	// 8. GET /api/teacher/attempts/:id returns full student/question/answer breakdown for owning teacher.
	wDetail := do(t, srv, "GET", fmt.Sprintf("/api/teacher/attempts/%d", attemptID), teacherAToken, nil)
	if wDetail.Code != http.StatusOK {
		t.Fatalf("teacher get attempt detail: want 200, got %d (%s)", wDetail.Code, wDetail.Body.String())
	}
	detailJSON := parseJSON(t, wDetail)
	if detailJSON["total_points"].(float64) != 4.0 {
		t.Fatalf("attempt detail total_points: want 4.0, got %v", detailJSON["total_points"])
	}
	stuSummary := detailJSON["student"].(map[string]interface{})
	if stuSummary["email"] != "student@test.com" {
		t.Fatalf("attempt detail student mismatch: %+v", stuSummary)
	}
	ansList := detailJSON["answers"].([]interface{})
	if len(ansList) != 2 {
		t.Fatalf("expected 2 answers in attempt detail, got %d", len(ansList))
	}
	a0 := ansList[0].(map[string]interface{})
	a1 := ansList[1].(map[string]interface{})
	if a0["chosen_option"] != "A" || a0["correct_option"] != "A" || a0["is_correct"] != true {
		t.Fatalf("unexpected Q1 detail: %+v", a0)
	}
	if a1["chosen_option"] != nil || a1["correct_option"] != "B" || a1["is_correct"] != false {
		t.Fatalf("unexpected Q2 detail: %+v", a1)
	}

	// Rule 4B horizontal isolation: Teacher B gets 403 PERMISSION_DENIED; Student gets 403 AUTH_INSUFFICIENT_ROLE.
	wDetailForeign := do(t, srv, "GET", fmt.Sprintf("/api/teacher/attempts/%d", attemptID), teacherBToken, nil)
	if wDetailForeign.Code != http.StatusForbidden || parseJSON(t, wDetailForeign)["code"] != "PERMISSION_DENIED" {
		t.Fatalf("foreign teacher attempt detail: want 403 PERMISSION_DENIED, got %d (%s)", wDetailForeign.Code, wDetailForeign.Body.String())
	}
	wDetailStudent := do(t, srv, "GET", fmt.Sprintf("/api/teacher/attempts/%d", attemptID), studentToken, nil)
	if wDetailStudent.Code != http.StatusForbidden {
		t.Fatalf("student calling teacher attempt detail: want 403, got %d", wDetailStudent.Code)
	}
}

func TestProfileSecurity_CurrentPasswordVerification_AndRevokeSessions(t *testing.T) {
	srv := setupTestServer(t)
	token := loginUser(t, srv, "student@test.com", "123456")

	// 1. Providing an incorrect current_password must return 400 USER_INVALID_CURRENT_PASSWORD
	//    and leave the existing session valid.
	wWrong := do(t, srv, "PUT", "/api/profile", token, gin.H{
		"current_password": "wrong-password",
		"password":         "newSecret99",
	})
	if wWrong.Code != http.StatusBadRequest || parseJSON(t, wWrong)["code"] != "USER_INVALID_CURRENT_PASSWORD" {
		t.Fatalf("wrong current_password: want 400 USER_INVALID_CURRENT_PASSWORD, got %d (%s)", wWrong.Code, wWrong.Body.String())
	}
	if wStillValid := do(t, srv, "GET", "/api/profile", token, nil); wStillValid.Code != http.StatusOK {
		t.Fatalf("token should remain valid after failed password change, got %d", wStillValid.Code)
	}

	// 2. POST /api/profile/revoke-sessions must revoke all sessions immediately (token_version++ & active_session_id="").
	wRevoke := do(t, srv, "POST", "/api/profile/revoke-sessions", token, nil)
	if wRevoke.Code != http.StatusOK {
		t.Fatalf("revoke sessions: want 200, got %d (%s)", wRevoke.Code, wRevoke.Body.String())
	}
	wAfterRevoke := do(t, srv, "GET", "/api/profile", token, nil)
	if wAfterRevoke.Code != http.StatusUnauthorized || parseJSON(t, wAfterRevoke)["code"] != "AUTH_SESSION_REVOKED" {
		t.Fatalf("token after revoke-sessions: want 401 AUTH_SESSION_REVOKED, got %d (%s)", wAfterRevoke.Code, wAfterRevoke.Body.String())
	}

	// 3. Re-login and change password with the valid current_password -> succeeds and revokes token.
	token2 := loginUser(t, srv, "student@test.com", "123456")
	wOK := do(t, srv, "PUT", "/api/profile", token2, gin.H{
		"current_password": "123456",
		"password":         "verifiedNewPass123",
	})
	if wOK.Code != http.StatusOK {
		t.Fatalf("valid current_password change: want 200, got %d (%s)", wOK.Code, wOK.Body.String())
	}
	wAfterChange := do(t, srv, "GET", "/api/profile", token2, nil)
	if wAfterChange.Code != http.StatusUnauthorized || parseJSON(t, wAfterChange)["code"] != "AUTH_SESSION_REVOKED" {
		t.Fatalf("token2 after password change: want 401 AUTH_SESSION_REVOKED, got %d (%s)", wAfterChange.Code, wAfterChange.Body.String())
	}
	// Can log in with the new password.
	_ = loginUser(t, srv, "student@test.com", "verifiedNewPass123")
}

func TestAppealResolve_AtomicScoreAdjustment_ValidationAndAuditLog(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	now := time.Now()
	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":      "Appeal Score Adjustment Exam",
		"duration":   30,
		"start_time": now.Add(-20 * time.Minute),
		"end_time":   now.Add(2 * time.Hour),
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create exam: want 201, got %d (%s)", wCreate.Code, wCreate.Body.String())
	}
	examID := uint(parseJSON(t, wCreate)["exam"].(map[string]interface{})["id"].(float64))

	wAddQ := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{
			{"prompt": "Q1", "option_a": "A1", "option_b": "B1", "option_c": "C1", "option_d": "D1", "correct_option": "A", "points": 2.5},
			{"prompt": "Q2", "option_a": "A2", "option_b": "B2", "option_c": "C2", "option_d": "D2", "correct_option": "B", "points": 2.5},
		},
	})
	if wAddQ.Code != http.StatusCreated {
		t.Fatalf("add questions: want 201, got %d (%s)", wAddQ.Code, wAddQ.Body.String())
	}
	if wPub := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil); wPub.Code != http.StatusOK {
		t.Fatalf("publish exam: want 200, got %d (%s)", wPub.Code, wPub.Body.String())
	}

	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	if wStart.Code != http.StatusOK {
		t.Fatalf("start exam: want 200, got %d (%s)", wStart.Code, wStart.Body.String())
	}
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))
	if wSub := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, gin.H{"answers": []gin.H{}}); wSub.Code != http.StatusOK {
		t.Fatalf("submit exam: want 200, got %d (%s)", wSub.Code, wSub.Body.String())
	}

	// Move exam end_time to the past so student can appeal.
	testDB.Model(&models.Exam{}).Where("id = ?", examID).Update("end_time", now.Add(-5*time.Minute))

	wAppeal := do(t, srv, "POST", "/api/student/appeals", studentToken, gin.H{
		"submission_id": attemptID,
		"title":         "Đề nghị xem lại câu 1 và câu 2",
		"content":       "Em nghi ngờ đáp án câu 1 và câu 2 bị lỗi đề thi, nhờ thầy cô xem lại.",
	})
	if wAppeal.Code != http.StatusCreated {
		t.Fatalf("create appeal: want 201, got %d (%s)", wAppeal.Code, wAppeal.Body.String())
	}
	appealID := uint(parseJSON(t, wAppeal)["appeal"].(map[string]interface{})["id"].(float64))

	// 1. Score exceeding max_points (5.0) must fail with 422 SCORE_EXCEEDS_MAX_POINTS and keep appeal PENDING.
	wOver := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/appeals/%d/resolve", appealID), teacherToken, gin.H{
		"response":  "Thử cộng quá tổng điểm",
		"new_score": 8.0,
	})
	if wOver.Code != http.StatusUnprocessableEntity || parseJSON(t, wOver)["code"] != "SCORE_EXCEEDS_MAX_POINTS" {
		t.Fatalf("over-max resolve: want 422 SCORE_EXCEEDS_MAX_POINTS, got %d (%s)", wOver.Code, wOver.Body.String())
	}

	// 2. Valid new_score atomically resolves appeal, updates ExamAttempt.Score + TeacherNote, and writes RESOLVE_APPEAL audit log.
	wResolve := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/appeals/%d/resolve", appealID), teacherToken, gin.H{
		"response":  "Đã xác nhận lỗi đáp án câu 1 và cộng lại 4.5 điểm.",
		"new_score": 4.5,
	})
	if wResolve.Code != http.StatusOK {
		t.Fatalf("resolve appeal with score: want 200, got %d (%s)", wResolve.Code, wResolve.Body.String())
	}
	resolvedAppeal := parseJSON(t, wResolve)["appeal"].(map[string]interface{})
	if resolvedAppeal["status"] != models.AppealStatusResolved {
		t.Fatalf("expected RESOLVED status, got %v", resolvedAppeal["status"])
	}
	if resolvedAppeal["old_score"].(float64) != 0 || resolvedAppeal["new_score"].(float64) != 4.5 {
		t.Fatalf("expected old_score=0 new_score=4.5, got old=%v new=%v", resolvedAppeal["old_score"], resolvedAppeal["new_score"])
	}

	var updatedAttempt models.ExamAttempt
	if err := testDB.First(&updatedAttempt, attemptID).Error; err != nil {
		t.Fatalf("load updated attempt: %v", err)
	}
	if updatedAttempt.Score != 4.5 {
		t.Fatalf("expected ExamAttempt.Score=4.5, got %.2f", updatedAttempt.Score)
	}
	if !strings.Contains(updatedAttempt.TeacherNote, "Phúc khảo") {
		t.Fatalf("expected ExamAttempt.TeacherNote to mention appeal adjustment, got %q", updatedAttempt.TeacherNote)
	}

	var logCount int64
	testDB.Model(&models.AuditLog{}).Where("action = ? AND target_id = ?", "RESOLVE_APPEAL", attemptID).Count(&logCount)
	if logCount != 1 {
		t.Fatalf("expected 1 RESOLVE_APPEAL audit log, got %d", logCount)
	}
}

func TestExamAccessPassword_HiddenFromStudent_VerifiedOnStart_AndViolationAuditLog(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	now := time.Now()
	const secretPwd = "CMC-ROOM-2026"
	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":           "Password Protected Exam",
		"duration":        45,
		"start_time":      now.Add(-15 * time.Minute),
		"end_time":        now.Add(2 * time.Hour),
		"access_password": secretPwd,
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create password exam: want 201, got %d (%s)", wCreate.Code, wCreate.Body.String())
	}
	createdExam := parseJSON(t, wCreate)["exam"].(map[string]interface{})
	examID := uint(createdExam["id"].(float64))
	examCode := createdExam["exam_code"].(string)
	if createdExam["requires_password"] != true || createdExam["access_password"] != secretPwd {
		t.Fatalf("teacher create response should include requires_password=true and access_password, got %+v", createdExam)
	}

	do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{
			{"prompt": "Secret Q1", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 2},
		},
	})
	if wPub := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil); wPub.Code != http.StatusOK {
		t.Fatalf("publish exam: want 200, got %d", wPub.Code)
	}

	// 1. Student lookup must show requires_password=true and NEVER leak the secret password.
	wLookup := do(t, srv, "GET", "/api/student/exams/lookup?code="+examCode, studentToken, nil)
	if wLookup.Code != http.StatusOK {
		t.Fatalf("lookup exam: want 200, got %d (%s)", wLookup.Code, wLookup.Body.String())
	}
	if strings.Contains(wLookup.Body.String(), secretPwd) {
		t.Fatalf("student lookup response leaked access_password: %s", wLookup.Body.String())
	}
	lookupExam := parseJSON(t, wLookup)["exam"].(map[string]interface{})
	if lookupExam["requires_password"] != true {
		t.Fatalf("expected requires_password=true in student lookup, got %+v", lookupExam)
	}
	if _, leaked := lookupExam["access_password"]; leaked {
		t.Fatalf("access_password key must not be present in student lookup response")
	}

	// 2. Starting with missing or wrong password returns 403 EXAM_INVALID_PASSWORD.
	wWrong := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{
		"confirmed":       true,
		"access_password": "WRONG-PASSWORD",
	})
	if wWrong.Code != http.StatusForbidden || parseJSON(t, wWrong)["code"] != "EXAM_INVALID_PASSWORD" {
		t.Fatalf("wrong password start: want 403 EXAM_INVALID_PASSWORD, got %d (%s)", wWrong.Code, wWrong.Body.String())
	}

	// 3. Starting with the right password succeeds.
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{
		"confirmed":       true,
		"access_password": secretPwd,
	})
	if wStart.Code != http.StatusOK {
		t.Fatalf("valid password start: want 200, got %d (%s)", wStart.Code, wStart.Body.String())
	}
	attemptID := uint(parseJSON(t, wStart)["attempt"].(map[string]interface{})["id"].(float64))

	// 4. Resuming (F5) without re-sending password succeeds seamlessly.
	wResume := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{})
	if wResume.Code != http.StatusOK {
		t.Fatalf("resume without password: want 200, got %d (%s)", wResume.Code, wResume.Body.String())
	}
	if uint(parseJSON(t, wResume)["attempt"].(map[string]interface{})["id"].(float64)) != attemptID {
		t.Fatalf("resume returned different attempt ID")
	}

	// 5. Recording a violation persists EXAM_VIOLATION audit log with the exact reason.
	wViol := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/violation", attemptID), studentToken, gin.H{
		"reason": "fullscreen_exit",
	})
	if wViol.Code != http.StatusOK {
		t.Fatalf("record violation: want 200, got %d (%s)", wViol.Code, wViol.Body.String())
	}
	var violLog models.AuditLog
	if err := testDB.Where("action = ? AND target_id = ?", "EXAM_VIOLATION", attemptID).First(&violLog).Error; err != nil {
		t.Fatalf("expected EXAM_VIOLATION audit log, err=%v", err)
	}
	if !strings.Contains(violLog.Details, "fullscreen_exit") {
		t.Fatalf("expected violation audit log details to include reason 'fullscreen_exit', got %q", violLog.Details)
	}
}

func TestUserAcademicProfile_AndClassroomControlsAndAnnouncements(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")
	student2Token := loginUser(t, srv, "student2@test.com", "123456")

	// 1. User academic profile fields (department, major, cohort) persist & filter cleanly in directory.
	wProf := do(t, srv, "PUT", "/api/profile", studentToken, gin.H{
		"department": "Khoa Công nghệ thông tin",
		"major":      "An toàn thông tin (CyberSec)",
		"cohort":     "K69",
	})
	if wProf.Code != http.StatusOK {
		t.Fatalf("update profile academic fields: want 200, got %d (%s)", wProf.Code, wProf.Body.String())
	}
	profUser := parseJSON(t, wProf)["user"].(map[string]interface{})
	if profUser["major"] != "An toàn thông tin (CyberSec)" || profUser["cohort"] != "K69" {
		t.Fatalf("expected major/cohort persisted, got %+v", profUser)
	}
	wDir := do(t, srv, "GET", "/api/users/directory?cohort=K69", teacherToken, nil)
	if wDir.Code != http.StatusOK {
		t.Fatalf("directory filter by cohort: want 200, got %d (%s)", wDir.Code, wDir.Body.String())
	}
	dirUsers := parseJSON(t, wDir)["users"].([]interface{})
	if len(dirUsers) != 1 || dirUsers[0].(map[string]interface{})["email"] != "student@test.com" {
		t.Fatalf("expected exactly student@test.com for cohort K69, got %+v", dirUsers)
	}

	// 2. Teacher creates a class with require_approval=true and an exam inside it.
	wCls := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{
		"name":             "CyberSec Lab K69",
		"description":      "Restricted lab class",
		"require_approval": true,
	})
	if wCls.Code != http.StatusCreated {
		t.Fatalf("create approval class: want 201, got %d (%s)", wCls.Code, wCls.Body.String())
	}
	cls := parseJSON(t, wCls)["class"].(map[string]interface{})
	classID := uint(cls["id"].(float64))
	classCode := cls["code"].(string)

	now := time.Now()
	wExam := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":        "Lab Exam",
		"duration":     20,
		"start_time":   now.Add(-10 * time.Minute),
		"end_time":     now.Add(2 * time.Hour),
		"classroom_id": classID,
	})
	examID := uint(parseJSON(t, wExam)["exam"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{
			{"prompt": "Q1", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 2},
		},
	})
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)

	// 3. Student 1 joins -> status is pending; cannot open class detail or start class exam yet.
	wJoin1 := do(t, srv, "POST", "/api/student/classes/join", studentToken, gin.H{"code": classCode})
	if wJoin1.Code != http.StatusOK || parseJSON(t, wJoin1)["membership_status"] != models.MemberStatusPending {
		t.Fatalf("pending join: want 200 membership_status=pending, got %d (%s)", wJoin1.Code, wJoin1.Body.String())
	}
	wDetailPending := do(t, srv, "GET", fmt.Sprintf("/api/classes/%d", classID), studentToken, nil)
	if wDetailPending.Code != http.StatusForbidden {
		t.Fatalf("pending member viewing class detail: want 403, got %d", wDetailPending.Code)
	}
	wStartPending := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	if wStartPending.Code != http.StatusForbidden {
		t.Fatalf("pending member starting class exam: want 403, got %d (%s)", wStartPending.Code, wStartPending.Body.String())
	}

	// 4. Teacher locks enrollment -> Student 2 is blocked with 403 CLASSROOM_ENROLLMENT_LOCKED.
	wLock := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/classes/%d", classID), teacherToken, gin.H{"is_enrollment_locked": true})
	if wLock.Code != http.StatusOK {
		t.Fatalf("lock enrollment: want 200, got %d", wLock.Code)
	}
	wJoinLocked := do(t, srv, "POST", "/api/student/classes/join", student2Token, gin.H{"code": classCode})
	if wJoinLocked.Code != http.StatusForbidden || parseJSON(t, wJoinLocked)["code"] != "CLASSROOM_ENROLLMENT_LOCKED" {
		t.Fatalf("join locked class: want 403 CLASSROOM_ENROLLMENT_LOCKED, got %d (%s)", wJoinLocked.Code, wJoinLocked.Body.String())
	}

	// 5. Teacher rotates class code -> old code returns 404 even after unlocking.
	do(t, srv, "PUT", fmt.Sprintf("/api/teacher/classes/%d", classID), teacherToken, gin.H{"is_enrollment_locked": false})
	wRotate := do(t, srv, "POST", fmt.Sprintf("/api/teacher/classes/%d/rotate-code", classID), teacherToken, nil)
	if wRotate.Code != http.StatusOK {
		t.Fatalf("rotate code: want 200, got %d (%s)", wRotate.Code, wRotate.Body.String())
	}
	newCode := parseJSON(t, wRotate)["class"].(map[string]interface{})["code"].(string)
	if newCode == classCode {
		t.Fatalf("expected rotated code to differ from old code %q", classCode)
	}
	wOldCode := do(t, srv, "POST", "/api/student/classes/join", student2Token, gin.H{"code": classCode})
	if wOldCode.Code != http.StatusNotFound {
		t.Fatalf("joining with old rotated code: want 404, got %d", wOldCode.Code)
	}

	// 6. Teacher approves Student 1 -> Student 1 can now view class detail & start class exam.
	var stu1 models.User
	testDB.Where("email = ?", "student@test.com").First(&stu1)
	wApprove := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/classes/%d/members/%d/approve", classID, stu1.ID), teacherToken, nil)
	if wApprove.Code != http.StatusOK {
		t.Fatalf("approve student1: want 200, got %d (%s)", wApprove.Code, wApprove.Body.String())
	}
	if wDetailOK := do(t, srv, "GET", fmt.Sprintf("/api/classes/%d", classID), studentToken, nil); wDetailOK.Code != http.StatusOK {
		t.Fatalf("approved student viewing class detail: want 200, got %d", wDetailOK.Code)
	}
	if wStartOK := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true}); wStartOK.Code != http.StatusOK {
		t.Fatalf("approved student starting class exam: want 200, got %d (%s)", wStartOK.Code, wStartOK.Body.String())
	}

	// 7. Class announcements: rejects unsafe javascript: URL, creates valid announcement, notifies approved student.
	wBadAnn := do(t, srv, "POST", fmt.Sprintf("/api/teacher/classes/%d/announcements", classID), teacherToken, gin.H{
		"title":          "Bad Link",
		"content":        "Should reject javascript URL",
		"attachment_url": "javascript:alert(1)",
	})
	if wBadAnn.Code != http.StatusBadRequest || parseJSON(t, wBadAnn)["code"] != "CLASSROOM_INVALID_ATTACHMENT_URL" {
		t.Fatalf("unsafe attachment_url: want 400 CLASSROOM_INVALID_ATTACHMENT_URL, got %d (%s)", wBadAnn.Code, wBadAnn.Body.String())
	}

	wAnn := do(t, srv, "POST", fmt.Sprintf("/api/teacher/classes/%d/announcements", classID), teacherToken, gin.H{
		"title":          "Nhắc lịch thi Lab",
		"content":        "Các em chuẩn bị máy tính trước 15 phút.",
		"attachment_url": "https://cmcu.edu.vn/syllabus",
		"is_pinned":      true,
	})
	if wAnn.Code != http.StatusCreated {
		t.Fatalf("create announcement: want 201, got %d (%s)", wAnn.Code, wAnn.Body.String())
	}
	annID := uint(parseJSON(t, wAnn)["announcement"].(map[string]interface{})["id"].(float64))

	// Student 1 receives the announcement notification.
	var notifCount int64
	testDB.Model(&models.Notification{}).Where("user_id = ? AND message = ?", stu1.ID, "Nhắc lịch thi Lab").Count(&notifCount)
	if notifCount != 1 {
		t.Fatalf("expected 1 announcement notification for approved student, got %d", notifCount)
	}

	// Update and delete announcement work cleanly.
	if wUpdAnn := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/classes/%d/announcements/%d", classID, annID), teacherToken, gin.H{"is_pinned": false}); wUpdAnn.Code != http.StatusOK {
		t.Fatalf("update announcement: want 200, got %d", wUpdAnn.Code)
	}
	if wDelAnn := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/classes/%d/announcements/%d", classID, annID), teacherToken, nil); wDelAnn.Code != http.StatusOK {
		t.Fatalf("delete announcement: want 200, got %d", wDelAnn.Code)
	}
}
