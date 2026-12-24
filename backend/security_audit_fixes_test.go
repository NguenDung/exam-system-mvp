package main

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"exam-system-mvp/models"
	"exam-system-mvp/sse"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
)

func TestSecurityAudit_QuestionBankActiveExamGuard_AndPublishedExamStateLock(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")

	// Create a class so we can test published classroom_id immutability too.
	wCls := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{"name": "Audit Guard Class"})
	if wCls.Code != http.StatusCreated {
		t.Fatalf("create class: want 201, got %d", wCls.Code)
	}
	classID := uint(parseJSON(t, wCls)["class"].(map[string]interface{})["id"].(float64))

	// Create an upcoming published exam with 1 question (auto-synced to Question Bank on publish).
	now := time.Now()
	wExam := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":        "Audit State Lock Exam",
		"duration":     30,
		"classroom_id": classID,
		"start_time":   now.Add(15 * time.Minute),
		"end_time":     now.Add(2 * time.Hour),
	})
	if wExam.Code != http.StatusCreated {
		t.Fatalf("create exam: want 201, got %d (%s)", wExam.Code, wExam.Body.String())
	}
	examID := uint(parseJSON(t, wExam)["exam"].(map[string]interface{})["id"].(float64))

	const uniquePrompt = "AuditUniqueQuestionPrompt_2026_ActiveBankGuard"
	wAdd := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{{
			"prompt": uniquePrompt, "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 2,
		}},
	})
	if wAdd.Code != http.StatusCreated {
		t.Fatalf("add question: want 201, got %d", wAdd.Code)
	}
	if wPub := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil); wPub.Code != http.StatusOK {
		t.Fatalf("publish exam: want 200, got %d (%s)", wPub.Code, wPub.Body.String())
	}

	// 1. Reverting an upcoming published exam back to draft must be REJECTED (409).
	wUnpub := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, gin.H{"status": "draft"})
	if wUnpub.Code != http.StatusConflict {
		t.Fatalf("published->draft must be rejected (409), got %d (%s)", wUnpub.Code, wUnpub.Body.String())
	}

	// 2. Detaching classroom_id on an already-published exam must be REJECTED (409).
	wDetach := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, gin.H{"classroom_id": 0})
	if wDetach.Code != http.StatusConflict {
		t.Fatalf("detaching classroom_id on published exam must be rejected (409), got %d (%s)", wDetach.Code, wDetach.Body.String())
	}

	// 3. Pushing end_time into the past on an upcoming published exam must be REJECTED (422).
	wPast := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/exams/%d", examID), teacherToken, gin.H{
		"start_time": now.Add(-2 * time.Hour),
		"end_time":   now.Add(-1 * time.Hour),
	})
	if wPast.Code != http.StatusUnprocessableEntity {
		t.Fatalf("moving published end_time into past must be rejected (422), got %d (%s)", wPast.Code, wPast.Body.String())
	}

	// 4. Deleting the auto-synced Question Bank item while exam is active/open must be REJECTED (409 BANK_ITEM_USED_IN_ACTIVE_EXAM).
	var bankItem models.QuestionBankItem
	if err := testDB.Where("prompt = ?", uniquePrompt).First(&bankItem).Error; err != nil {
		t.Fatalf("expected auto-synced bank item: %v", err)
	}
	wDelBank := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/question-bank/%d", bankItem.ID), teacherToken, nil)
	if wDelBank.Code != http.StatusConflict || parseJSON(t, wDelBank)["code"] != "BANK_ITEM_USED_IN_ACTIVE_EXAM" {
		t.Fatalf("deleting bank item used in active exam: want 409 BANK_ITEM_USED_IN_ACTIVE_EXAM, got %d (%s)", wDelBank.Code, wDelBank.Body.String())
	}

	// Once the exam has ended (and has no in_progress attempts), deleting from bank succeeds cleanly.
	if err := testDB.Exec(`UPDATE exams SET end_time = ? WHERE id = ?`, now.Add(-5*time.Minute), examID).Error; err != nil {
		t.Fatalf("end exam in db: %v", err)
	}
	wDelBankAfter := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/question-bank/%d", bankItem.ID), teacherToken, nil)
	if wDelBankAfter.Code != http.StatusOK {
		t.Fatalf("deleting bank item after exam ended: want 200, got %d (%s)", wDelBankAfter.Code, wDelBankAfter.Body.String())
	}
}

func TestSecurityAudit_ExtendedAttemptResume_AndRule3BAnswerLock(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	student1Token := loginUser(t, srv, "student@test.com", "123456")
	student2Token := loginUser(t, srv, "student2@test.com", "123456")

	now := time.Now()
	wExam := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":      "Extended Time & Rule 3B Test",
		"duration":   30,
		"start_time": now.Add(-5 * time.Minute),
		"end_time":   now.Add(10 * time.Minute),
	})
	examID := uint(parseJSON(t, wExam)["exam"].(map[string]interface{})["id"].(float64))
	wAdd := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{{
			"prompt": "Secret Answer Q1", "option_a": "Yes", "option_b": "No", "option_c": "Maybe", "option_d": "None",
			"correct_option": "A", "explanation": "Secret Explanation", "points": 10,
		}},
	})
	qID := uint(parseJSON(t, wAdd)["questions"].([]interface{})[0].(map[string]interface{})["id"].(float64))
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)

	// Both students start the exam. Student 1 submits immediately.
	wStart1 := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), student1Token, gin.H{"confirmed": true})
	att1ID := uint(parseJSON(t, wStart1)["attempt"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", att1ID), student1Token, gin.H{
		"answers": []gin.H{{"question_id": qID, "chosen_option": "A"}},
	})

	wStart2 := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), student2Token, gin.H{"confirmed": true})
	att2ID := uint(parseJSON(t, wStart2)["attempt"].(map[string]interface{})["id"].(float64))

	// Teacher extends Student 2 by +20 minutes (before exam.EndTime).
	wExt := do(t, srv, "POST", fmt.Sprintf("/api/teacher/attempts/%d/extend", att2ID), teacherToken, gin.H{
		"extra_minutes": 20, "reason": "WiFi drop",
	})
	if wExt.Code != http.StatusOK {
		t.Fatalf("extend attempt: want 200, got %d (%s)", wExt.Code, wExt.Body.String())
	}

	// Simulate exam.EndTime having just passed 1 minute ago (so Student 2's extended deadline is still +19m in the future!).
	if err := testDB.Exec(`UPDATE exams SET end_time = ? WHERE id = ?`, now.Add(-1*time.Minute), examID).Error; err != nil {
		t.Fatalf("shift exam end_time: %v", err)
	}

	// 1. Student 2 refreshes / resumes exam -> MUST succeed (200), NOT 409 EXAM_ENDED!
	wResume2 := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), student2Token, gin.H{"confirmed": true})
	if wResume2.Code != http.StatusOK {
		t.Fatalf("extended student resume after exam.EndTime: want 200, got %d (%s)", wResume2.Code, wResume2.Body.String())
	}

	// 2. Rule 3B: Student 1 checking result/history MUST NOT see correct_option while Student 2 is still actively taking!
	wRes1 := do(t, srv, "GET", fmt.Sprintf("/api/student/attempts/%d/result", att1ID), student1Token, nil)
	res1Body := parseJSON(t, wRes1)
	if res1Body["show_correct_answers"] != false {
		t.Fatalf("Rule 3B violated! Student 1 saw correct answers while Student 2 still had extended time: %+v", res1Body)
	}
	wHist1 := do(t, srv, "GET", fmt.Sprintf("/api/student/history/%d", att1ID), student1Token, nil)
	if parseJSON(t, wHist1)["show_correct_answers"] != false {
		t.Fatalf("Rule 3B violated on history endpoint while Student 2 still had extended time")
	}

	// 3. Once Student 2 submits, Student 1 immediately sees correct answers.
	do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", att2ID), student2Token, gin.H{
		"answers": []gin.H{{"question_id": qID, "chosen_option": "A"}},
	})
	wRes1After := do(t, srv, "GET", fmt.Sprintf("/api/student/attempts/%d/result", att1ID), student1Token, nil)
	if parseJSON(t, wRes1After)["show_correct_answers"] != true {
		t.Fatalf("expected show_correct_answers=true once extended student submitted")
	}
}

func TestSecurityAudit_ClassDirectExamMeta_PendingPrivacy_AndScopeFields(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	student1Token := loginUser(t, srv, "student@test.com", "123456")
	student2Token := loginUser(t, srv, "student2@test.com", "123456")

	// Create approval-gated class + 1 draft exam + 1 published exam
	wCls := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{
		"name":             "Scoped Exams Class",
		"require_approval": true,
	})
	clsObj := parseJSON(t, wCls)["class"].(map[string]interface{})
	classID := uint(clsObj["id"].(float64))
	classCode := clsObj["code"].(string)

	now := time.Now()
	// Draft exam (must NOT be counted for students)
	do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title": "Hidden Class Draft", "duration": 20, "classroom_id": classID,
		"start_time": now.Add(-5 * time.Minute), "end_time": now.Add(2 * time.Hour),
	})
	// Published exam
	wPubEx := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title": "Visible Class Published Exam", "duration": 20, "classroom_id": classID,
		"start_time": now.Add(-5 * time.Minute), "end_time": now.Add(2 * time.Hour),
	})
	pubExamID := uint(parseJSON(t, wPubEx)["exam"].(map[string]interface{})["id"].(float64))
	do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", pubExamID), teacherToken, gin.H{
		"questions": []gin.H{{"prompt": "Class Q1", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 5}},
	})
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", pubExamID), teacherToken, nil)

	// Student 1 joins (pending), Student 2 added directly (approved)
	do(t, srv, "POST", "/api/student/classes/join", student1Token, gin.H{"code": classCode})
	do(t, srv, "POST", fmt.Sprintf("/api/teacher/classes/%d/members", classID), teacherToken, gin.H{"email": "student2@test.com"})

	// 1. Pending Student 1 MUST NOT see class code or invite_token in pending_classes, and exam_count must only count published (1, not 2).
	wList1 := do(t, srv, "GET", "/api/classes", student1Token, nil)
	pendingList := parseJSON(t, wList1)["pending_classes"].([]interface{})
	if len(pendingList) != 1 {
		t.Fatalf("expected 1 pending class for student1, got %d", len(pendingList))
	}
	pCls := pendingList[0].(map[string]interface{})
	if pCls["code"] != "" || pCls["invite_token"] != "" {
		t.Fatalf("pending class leaked code/invite_token: %+v", pCls)
	}
	if int(pCls["exam_count"].(float64)) != 1 {
		t.Fatalf("pending class leaked draft exam count: want 1 published, got %v", pCls["exam_count"])
	}

	// 2. Approved Student 2 sees class exam with attempt_status & question_count in GET /api/classes/:id, and NO invite_token!
	wDetail2 := do(t, srv, "GET", fmt.Sprintf("/api/classes/%d", classID), student2Token, nil)
	detailBody := parseJSON(t, wDetail2)
	if detailBody["class"].(map[string]interface{})["invite_token"] != "" {
		t.Fatalf("student class detail should not expose invite_token")
	}
	clsExams := detailBody["exams"].([]interface{})
	if len(clsExams) != 1 {
		t.Fatalf("expected 1 published class exam, got %d", len(clsExams))
	}
	ce := clsExams[0].(map[string]interface{})
	if ce["attempt_status"] != "not_attempted" || int(ce["question_count"].(float64)) != 1 {
		t.Fatalf("expected enriched student class exam metadata, got %+v", ce)
	}

	// 3. GET /api/student/exams/available includes classroom_name/classroom_code for Student 2, and hides the class exam from unapproved Student 1!
	wAvail2 := do(t, srv, "GET", "/api/student/exams/available", student2Token, nil)
	foundClassExam := false
	for _, raw := range parseJSON(t, wAvail2)["exams"].([]interface{}) {
		em := raw.(map[string]interface{})
		if uint(em["id"].(float64)) == pubExamID {
			foundClassExam = true
			if em["classroom_name"] != "Scoped Exams Class" {
				t.Fatalf("expected classroom_name on available class exam, got %+v", em)
			}
		}
	}
	if !foundClassExam {
		t.Fatalf("approved student2 should see class exam in available exams")
	}

	wAvail1 := do(t, srv, "GET", "/api/student/exams/available", student1Token, nil)
	for _, raw := range parseJSON(t, wAvail1)["exams"].([]interface{}) {
		em := raw.(map[string]interface{})
		if uint(em["id"].(float64)) == pubExamID {
			t.Fatalf("unapproved student1 must NOT see private class exam in available exams")
		}
	}
}

func TestSecurityAudit_ProfileLocks_UploadIDOR_XSS_AndSSEDisconnect(t *testing.T) {
	t.Setenv("UPLOAD_DIR", t.TempDir())
	srv := setupTestServer(t)
	teacherAToken := loginUser(t, srv, "teacher@test.com", "123456")

	// Create Teacher B (non-admin) in a different department
	hash, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.MinCost)
	teacherB := models.User{
		Email: "teacher_b_audit@test.com", PasswordHash: string(hash), FullName: "Teacher B",
		Role: models.RoleTeacher, Department: "Khoa Kinh tế", TokenVersion: 1,
	}
	if err := testDB.Create(&teacherB).Error; err != nil {
		t.Fatalf("create teacher B: %v", err)
	}
	teacherBToken := loginUser(t, srv, "teacher_b_audit@test.com", "123456")

	// 1. Non-admin Teacher B cannot switch department to snoop on another faculty's shared bank.
	wDept := do(t, srv, "PUT", "/api/profile", teacherBToken, gin.H{"department": "Khoa Công nghệ thông tin"})
	if wDept.Code != http.StatusForbidden || parseJSON(t, wDept)["code"] != "USER_DEPARTMENT_LOCKED" {
		t.Fatalf("teacher department change: want 403 USER_DEPARTMENT_LOCKED, got %d (%s)", wDept.Code, wDept.Body.String())
	}

	// 2. Teacher A uploads a .txt file containing HTML/JS; Teacher B tries to hijack it into their class (403 IDOR blocked!).
	wUp := uploadMultipartFile(t, srv, teacherAToken, "class_attachment", "payload.txt", []byte("<script>alert('xss')</script>"))
	if wUp.Code != http.StatusCreated {
		t.Fatalf("upload txt: want 201, got %d (%s)", wUp.Code, wUp.Body.String())
	}
	storedPath := parseJSON(t, wUp)["file_path"].(string)

	wClsB := do(t, srv, "POST", "/api/teacher/classes", teacherBToken, gin.H{"name": "Teacher B Class"})
	clsBID := uint(parseJSON(t, wClsB)["class"].(map[string]interface{})["id"].(float64))
	wHijack := do(t, srv, "POST", fmt.Sprintf("/api/teacher/classes/%d/announcements", clsBID), teacherBToken, gin.H{
		"title": "Hijack", "content": "Stealing Teacher A file",
		"attachment_file_path": storedPath, "attachment_file_name": "stolen.txt",
	})
	if wHijack.Code != http.StatusForbidden || parseJSON(t, wHijack)["code"] != "CLASSROOM_ATTACHMENT_NOT_OWNED" {
		t.Fatalf("cross-teacher attachment hijack: want 403 CLASSROOM_ATTACHMENT_NOT_OWNED, got %d (%s)", wHijack.Code, wHijack.Body.String())
	}

	// 3. Stored XSS check: Teacher A attaches their own .txt file with spoofed display name "evil.html" -> server MUST send text/plain!
	wClsA := do(t, srv, "POST", "/api/teacher/classes", teacherAToken, gin.H{"name": "Teacher A Class"})
	clsAID := uint(parseJSON(t, wClsA)["class"].(map[string]interface{})["id"].(float64))
	wAnnA := do(t, srv, "POST", fmt.Sprintf("/api/teacher/classes/%d/announcements", clsAID), teacherAToken, gin.H{
		"title": "XSS Check", "content": "Attachment MIME safety test",
		"attachment_file_path": storedPath, "attachment_file_name": "evil.html", "attachment_file_size": 30,
	})
	if wAnnA.Code != http.StatusCreated {
		t.Fatalf("create announcement A: want 201, got %d (%s)", wAnnA.Code, wAnnA.Body.String())
	}
	annAID := uint(parseJSON(t, wAnnA)["announcement"].(map[string]interface{})["id"].(float64))

	wInline := do(t, srv, "GET", fmt.Sprintf("/api/classes/%d/announcements/%d/download?inline=1", clsAID, annAID), teacherAToken, nil)
	if wInline.Code != http.StatusOK {
		t.Fatalf("download inline: want 200, got %d", wInline.Code)
	}
	ct := wInline.Header().Get("Content-Type")
	if !strings.HasPrefix(ct, "text/plain") {
		t.Fatalf("Stored XSS risk! Expected Content-Type text/plain for stored .txt file, got %q", ct)
	}

	// 4. SSE Hub DisconnectUser & connection cap verification.
	hub := sse.NewHub()
	var channels []<-chan sse.Event
	for i := 0; i < 7; i++ {
		ch, _ := hub.Subscribe(77)
		channels = append(channels, ch)
	}
	if hub.ActiveConnections() != 5 {
		t.Fatalf("expected SSE per-user cap of 5, got %d", hub.ActiveConnections())
	}
	// Oldest two channels must already be closed.
	if _, ok := <-channels[0]; ok {
		t.Fatalf("expected oldest SSE channel to be evicted and closed")
	}
	hub.DisconnectUser(77)
	if hub.ActiveConnections() != 0 {
		t.Fatalf("expected 0 connections after DisconnectUser, got %d", hub.ActiveConnections())
	}
	if _, ok := <-channels[6]; ok {
		t.Fatalf("expected remaining SSE channel to be closed after DisconnectUser")
	}
}
