package main

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"exam-system-mvp/models"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
)

func TestV17_LiveProctoring_ExtendTime_ForceSubmit_AndStudentHeartbeat(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	// Create a second teacher to verify cross-teacher isolation on proctoring actions
	otherHash, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.MinCost)
	otherTeacher := models.User{
		Email:        "other_proctor@test.com",
		PasswordHash: string(otherHash),
		FullName:     "Other Teacher",
		Role:         models.RoleTeacher,
		TokenVersion: 1,
	}
	if err := testDB.Create(&otherTeacher).Error; err != nil {
		t.Fatalf("create other teacher: %v", err)
	}
	otherToken := loginUser(t, srv, "other_proctor@test.com", "123456")

	// 1. Teacher creates & publishes a live 20-minute exam with 2 questions
	now := time.Now()
	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":      "V1.7 Live Proctoring Exam",
		"duration":   20,
		"start_time": now.Add(-2 * time.Minute),
		"end_time":   now.Add(1 * time.Hour),
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create exam: want 201, got %d (%s)", wCreate.Code, wCreate.Body.String())
	}
	createdExam := parseJSON(t, wCreate)["exam"].(map[string]interface{})
	examID := uint(createdExam["id"].(float64))
	examCode, _ := createdExam["exam_code"].(string)

	wAdd := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{
			{
				"question_type":  "single",
				"prompt":         "Q1",
				"option_a":       "A1",
				"option_b":       "B1",
				"option_c":       "C1",
				"option_d":       "D1",
				"correct_option": "A",
				"points":         5.0,
			},
			{
				"question_type":  "single",
				"prompt":         "Q2",
				"option_a":       "A2",
				"option_b":       "B2",
				"option_c":       "C2",
				"option_d":       "D2",
				"correct_option": "B",
				"points":         5.0,
			},
		},
	})
	if wAdd.Code != http.StatusCreated {
		t.Fatalf("add questions: want 201, got %d (%s)", wAdd.Code, wAdd.Body.String())
	}
	qRows := parseJSON(t, wAdd)["questions"].([]interface{})
	q1ID := uint(qRows[0].(map[string]interface{})["id"].(float64))

	wPub := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)
	if wPub.Code != http.StatusOK {
		t.Fatalf("publish exam: want 200, got %d (%s)", wPub.Code, wPub.Body.String())
	}

	// 2. Student starts exam and answers Q1 correctly
	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{
		"confirmed": true,
	})
	if wStart.Code != http.StatusOK {
		t.Fatalf("start exam: want 200, got %d (%s)", wStart.Code, wStart.Body.String())
	}
	startBody := parseJSON(t, wStart)
	attemptID := uint(startBody["attempt"].(map[string]interface{})["id"].(float64))
	initialRemaining := int64(startBody["remaining_seconds"].(float64))

	wSave := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attemptID), studentToken, gin.H{
		"answers": []gin.H{
			{"question_id": q1ID, "chosen_option": "A"},
		},
	})
	if wSave.Code != http.StatusOK {
		t.Fatalf("save answer: want 200, got %d (%s)", wSave.Code, wSave.Body.String())
	}

	// 3. Another teacher MUST NOT access live monitor or proctoring actions
	wOtherLive := do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%d/live", examID), otherToken, nil)
	if wOtherLive.Code != http.StatusNotFound {
		t.Fatalf("non-owner live monitor: want 404, got %d", wOtherLive.Code)
	}
	wOtherExtend := do(t, srv, "POST", fmt.Sprintf("/api/teacher/attempts/%d/extend", attemptID), otherToken, gin.H{"extra_minutes": 5})
	if wOtherExtend.Code != http.StatusForbidden {
		t.Fatalf("non-owner extend: want 403, got %d", wOtherExtend.Code)
	}

	// 4. Owner fetches Live Monitor snapshot
	wLive := do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%d/live", examID), teacherToken, nil)
	if wLive.Code != http.StatusOK {
		t.Fatalf("live monitor: want 200, got %d (%s)", wLive.Code, wLive.Body.String())
	}
	liveBody := parseJSON(t, wLive)
	summary := liveBody["summary"].(map[string]interface{})
	if int(summary["in_progress"].(float64)) != 1 || int(summary["total_attempts"].(float64)) != 1 {
		t.Fatalf("unexpected live summary: %+v", summary)
	}
	attempts := liveBody["attempts"].([]interface{})
	att0 := attempts[0].(map[string]interface{})
	if int(att0["answered_count"].(float64)) != 1 || int(att0["total_questions"].(float64)) != 2 {
		t.Fatalf("expected 1/2 answered, got %v/%v", att0["answered_count"], att0["total_questions"])
	}

	// 5. Teacher extends time by +10 minutes -> Student heartbeat immediately sees extra_minutes=10 and longer remaining_seconds
	wExt := do(t, srv, "POST", fmt.Sprintf("/api/teacher/attempts/%d/extend", attemptID), teacherToken, gin.H{
		"extra_minutes": 10,
		"reason":        "Network outage recovery",
	})
	if wExt.Code != http.StatusOK {
		t.Fatalf("extend time: want 200, got %d (%s)", wExt.Code, wExt.Body.String())
	}
	extBody := parseJSON(t, wExt)
	if int(extBody["extra_minutes"].(float64)) != 10 {
		t.Fatalf("expected extra_minutes=10, got %v", extBody["extra_minutes"])
	}

	wStatus := do(t, srv, "GET", fmt.Sprintf("/api/student/attempts/%d/status", attemptID), studentToken, nil)
	if wStatus.Code != http.StatusOK {
		t.Fatalf("student status heartbeat: want 200, got %d (%s)", wStatus.Code, wStatus.Body.String())
	}
	statusBody := parseJSON(t, wStatus)
	if int(statusBody["extra_minutes"].(float64)) != 10 {
		t.Fatalf("heartbeat extra_minutes = %v, want 10", statusBody["extra_minutes"])
	}
	newRemaining := int64(statusBody["remaining_seconds"].(float64))
	if newRemaining < initialRemaining+540 {
		t.Fatalf("expected remaining_seconds to increase by ~600s: initial=%d new=%d", initialRemaining, newRemaining)
	}

	// Cumulative limit > 180 min must be rejected cleanly with 400
	wExtOver := do(t, srv, "POST", fmt.Sprintf("/api/teacher/attempts/%d/extend", attemptID), teacherToken, gin.H{
		"extra_minutes": 120,
	})
	if wExtOver.Code != http.StatusOK {
		t.Fatalf("second extend (+120 -> 130 total): want 200, got %d", wExtOver.Code)
	}
	wExtExceed := do(t, srv, "POST", fmt.Sprintf("/api/teacher/attempts/%d/extend", attemptID), teacherToken, gin.H{
		"extra_minutes": 60,
	})
	if wExtExceed.Code != http.StatusBadRequest {
		t.Fatalf("exceeding 180-min cap: want 400, got %d (%s)", wExtExceed.Code, wExtExceed.Body.String())
	}

	// 6. Teacher force-submits the attempt -> auto-grades Q1 (5.0 pts) and marks completed
	wForce := do(t, srv, "POST", fmt.Sprintf("/api/teacher/attempts/%d/force-submit", attemptID), teacherToken, gin.H{
		"reason": "Proctor ended session",
	})
	if wForce.Code != http.StatusOK {
		t.Fatalf("force-submit: want 200, got %d (%s)", wForce.Code, wForce.Body.String())
	}
	forceAtt := parseJSON(t, wForce)["attempt"].(map[string]interface{})
	if forceAtt["status"] != "completed" {
		t.Fatalf("expected completed status, got %v", forceAtt["status"])
	}
	if forceAtt["score"].(float64) != 5.0 {
		t.Fatalf("expected auto-graded score 5.0, got %v", forceAtt["score"])
	}

	// Double force-submit or extend on completed attempt must return 409
	wForceAgain := do(t, srv, "POST", fmt.Sprintf("/api/teacher/attempts/%d/force-submit", attemptID), teacherToken, nil)
	if wForceAgain.Code != http.StatusConflict {
		t.Fatalf("double force-submit: want 409, got %d", wForceAgain.Code)
	}
	wExtAfter := do(t, srv, "POST", fmt.Sprintf("/api/teacher/attempts/%d/extend", attemptID), teacherToken, gin.H{"extra_minutes": 5})
	if wExtAfter.Code != http.StatusConflict {
		t.Fatalf("extend after submit: want 409, got %d", wExtAfter.Code)
	}

	// Student heartbeat immediately sees completed status + score
	wStatusAfter := do(t, srv, "GET", fmt.Sprintf("/api/student/attempts/%d/status", attemptID), studentToken, nil)
	if wStatusAfter.Code != http.StatusOK {
		t.Fatalf("student heartbeat after force-submit: want 200, got %d", wStatusAfter.Code)
	}
	afterBody := parseJSON(t, wStatusAfter)
	if afterBody["status"] != "completed" || afterBody["score"].(float64) != 5.0 {
		t.Fatalf("unexpected heartbeat after force-submit: %+v", afterBody)
	}

	// Verify force-submit notification uses the valid /student/attempts/:id/result route
	var forceNotif models.Notification
	if err := testDB.Where("title = ?", "Bài thi đã được giảng viên thu bài").Order("id DESC").First(&forceNotif).Error; err != nil {
		t.Fatalf("expected force-submit notification: %v", err)
	}
	wantForceURL := fmt.Sprintf("/student/attempts/%d/result", attemptID)
	if forceNotif.TargetURL != wantForceURL {
		t.Fatalf("force-submit notification target_url = %q, want %q", forceNotif.TargetURL, wantForceURL)
	}

	// 7. Teacher grants retake (ResetAttempt) -> notification links directly to /student?retake=<exam_code>
	// and student can immediately start a fresh attempt.
	wResetAtt := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/attempts/%d", attemptID), teacherToken, nil)
	if wResetAtt.Code != http.StatusOK {
		t.Fatalf("reset attempt: want 200, got %d (%s)", wResetAtt.Code, wResetAtt.Body.String())
	}
	var retakeNotif models.Notification
	if err := testDB.Where("title = ?", "Được phép thi lại").Order("id DESC").First(&retakeNotif).Error; err != nil {
		t.Fatalf("expected retake notification: %v", err)
	}
	wantRetakeURL := fmt.Sprintf("/student?retake=%s", examCode)
	if retakeNotif.TargetURL != wantRetakeURL {
		t.Fatalf("retake notification target_url = %q, want %q", retakeNotif.TargetURL, wantRetakeURL)
	}
	wRetakeStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	if wRetakeStart.Code != http.StatusOK {
		t.Fatalf("student retake start: want 200, got %d (%s)", wRetakeStart.Code, wRetakeStart.Body.String())
	}
}

func TestV17_TeacherResetStudentPassword_RevokesOldSessionAndAllowsNewLogin(t *testing.T) {
	srv := setupTestServer(t)
	adminToken := loginUser(t, srv, "teacher@test.com", "123456")
	oldStudentToken := loginUser(t, srv, "student@test.com", "123456")

	// Find student ID
	var student models.User
	if err := testDB.Where("email = ?", "student@test.com").First(&student).Error; err != nil {
		t.Fatalf("find student: %v", err)
	}

	// Create a non-admin teacher who did NOT create student@test.com -> must receive 403
	nonAdminHash, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.MinCost)
	nonAdmin := models.User{
		Email:        "nonadmin_reset@test.com",
		PasswordHash: string(nonAdminHash),
		FullName:     "Non Admin Teacher",
		Role:         models.RoleTeacher,
		IsAdmin:      false,
		TokenVersion: 1,
	}
	if err := testDB.Create(&nonAdmin).Error; err != nil {
		t.Fatalf("create non-admin teacher: %v", err)
	}
	nonAdminToken := loginUser(t, srv, "nonadmin_reset@test.com", "123456")

	wForbidden := do(t, srv, "POST", fmt.Sprintf("/api/teacher/students/%d/reset-password", student.ID), nonAdminToken, nil)
	if wForbidden.Code != http.StatusForbidden {
		t.Fatalf("non-admin non-creator reset password: want 403, got %d (%s)", wForbidden.Code, wForbidden.Body.String())
	}

	// Cannot reset a teacher account via student reset endpoint -> 404
	wTeacherTarget := do(t, srv, "POST", fmt.Sprintf("/api/teacher/students/%d/reset-password", nonAdmin.ID), adminToken, nil)
	if wTeacherTarget.Code != http.StatusNotFound {
		t.Fatalf("reset teacher account as student: want 404, got %d", wTeacherTarget.Code)
	}

	// Admin resets student password -> returns CMC-XXXXXX temp password
	wReset := do(t, srv, "POST", fmt.Sprintf("/api/teacher/students/%d/reset-password", student.ID), adminToken, nil)
	if wReset.Code != http.StatusOK {
		t.Fatalf("admin reset password: want 200, got %d (%s)", wReset.Code, wReset.Body.String())
	}
	resetBody := parseJSON(t, wReset)
	tempPass, _ := resetBody["temporary_password"].(string)
	if !strings.HasPrefix(tempPass, "CMC-") || len(tempPass) != 10 {
		t.Fatalf("unexpected temporary_password format: %q", tempPass)
	}

	// Old student JWT must be IMMEDIATELY revoked (401 AUTH_SESSION_REVOKED)
	wOldProfile := do(t, srv, "GET", "/api/profile", oldStudentToken, nil)
	if wOldProfile.Code != http.StatusUnauthorized {
		t.Fatalf("old student token after password reset: want 401, got %d (%s)", wOldProfile.Code, wOldProfile.Body.String())
	}
	if code := parseJSON(t, wOldProfile)["code"]; code != "AUTH_SESSION_REVOKED" {
		t.Fatalf("expected AUTH_SESSION_REVOKED, got %v", code)
	}

	// Old password must fail login; new temporary password must succeed
	wOldLogin := do(t, srv, "POST", "/api/auth/login", "", gin.H{
		"email":    "student@test.com",
		"password": "123456",
	})
	if wOldLogin.Code != http.StatusUnauthorized {
		t.Fatalf("login with old password: want 401, got %d", wOldLogin.Code)
	}

	newStudentToken := loginUser(t, srv, "student@test.com", tempPass)
	wNewProfile := do(t, srv, "GET", "/api/profile", newStudentToken, nil)
	if wNewProfile.Code != http.StatusOK {
		t.Fatalf("profile with new temp password token: want 200, got %d", wNewProfile.Code)
	}
}
