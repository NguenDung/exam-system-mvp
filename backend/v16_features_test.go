package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"exam-system-mvp/models"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
)

func uploadMultipartFile(t *testing.T, srv http.Handler, token, purpose, filename string, content []byte) *httptest.ResponseRecorder {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	if purpose != "" {
		if err := mw.WriteField("purpose", purpose); err != nil {
			t.Fatalf("write purpose field: %v", err)
		}
	}
	part, err := mw.CreateFormFile("file", filename)
	if err != nil {
		t.Fatalf("create form file: %v", err)
	}
	if _, err := part.Write(content); err != nil {
		t.Fatalf("write file content: %v", err)
	}
	if err := mw.Close(); err != nil {
		t.Fatalf("close multipart writer: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, "/api/teacher/uploads", &body)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	srv.ServeHTTP(w, req)
	return w
}

func TestV16_QuestionTypes_MultipleChoice_TrueFalse_AndExplanationSecurity(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	student1Token := loginUser(t, srv, "student@test.com", "123456")
	student2Token := loginUser(t, srv, "student2@test.com", "123456")

	now := time.Now()
	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":             "V1.6 Multi-type Exam",
		"duration":          30,
		"start_time":        now.Add(-5 * time.Minute),
		"end_time":          now.Add(2 * time.Hour),
		"shuffle_questions": false,
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create exam: want 201, got %d (%s)", wCreate.Code, wCreate.Body.String())
	}
	examObj := parseJSON(t, wCreate)["exam"].(map[string]interface{})
	examID := uint(examObj["id"].(float64))
	if examObj["shuffle_questions"] != false {
		t.Fatalf("expected shuffle_questions=false, got %v", examObj["shuffle_questions"])
	}

	wAdd := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{
			{
				"question_type":  "single",
				"prompt":         "Q1 Single choice",
				"option_a":       "Wrong A",
				"option_b":       "Right B",
				"option_c":       "Wrong C",
				"option_d":       "Wrong D",
				"correct_option": "B",
				"explanation":    "B is the single correct answer",
				"points":         2.0,
			},
			{
				"question_type":  "multiple",
				"prompt":         "Q2 Multiple choice",
				"option_a":       "Right A",
				"option_b":       "Wrong B",
				"option_c":       "Right C",
				"option_d":       "Wrong D",
				"correct_option": "c, a",
				"explanation":    "Both A and C must be selected",
				"media_url":      "/brand/q-osi-diagram.png",
				"media_type":     "image",
				"points":         3.0,
			},
			{
				"question_type":  "true_false",
				"prompt":         "Q3 True or False",
				"correct_option": "A",
				"explanation":    "This statement is true",
				"points":         1.0,
			},
		},
	})
	if wAdd.Code != http.StatusCreated {
		t.Fatalf("add questions: want 201, got %d (%s)", wAdd.Code, wAdd.Body.String())
	}
	addedQs := parseJSON(t, wAdd)["questions"].([]interface{})
	q1ID := uint(addedQs[0].(map[string]interface{})["id"].(float64))
	q2ID := uint(addedQs[1].(map[string]interface{})["id"].(float64))
	q3ID := uint(addedQs[2].(map[string]interface{})["id"].(float64))

	if addedQs[1].(map[string]interface{})["correct_option"] != "A,C" {
		t.Fatalf("expected canonical A,C on multiple question, got %v", addedQs[1].(map[string]interface{})["correct_option"])
	}
	if addedQs[2].(map[string]interface{})["option_a"] != "Đúng" || addedQs[2].(map[string]interface{})["option_b"] != "Sai" {
		t.Fatalf("expected true_false default options Đúng/Sai, got %v / %v", addedQs[2].(map[string]interface{})["option_a"], addedQs[2].(map[string]interface{})["option_b"])
	}

	wPub := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)
	if wPub.Code != http.StatusOK {
		t.Fatalf("publish exam: want 200, got %d (%s)", wPub.Code, wPub.Body.String())
	}

	// Student 1 starts exam -> verifies order preserved & no explanation/correct_option leaked
	wStart1 := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), student1Token, gin.H{"confirmed": true})
	if wStart1.Code != http.StatusOK {
		t.Fatalf("student1 start: want 200, got %d (%s)", wStart1.Code, wStart1.Body.String())
	}
	startBody1 := parseJSON(t, wStart1)
	attempt1ID := uint(startBody1["attempt"].(map[string]interface{})["id"].(float64))
	qs1 := startBody1["questions"].([]interface{})
	if len(qs1) != 3 {
		t.Fatalf("want 3 questions, got %d", len(qs1))
	}
	if uint(qs1[0].(map[string]interface{})["id"].(float64)) != q1ID ||
		uint(qs1[1].(map[string]interface{})["id"].(float64)) != q2ID ||
		uint(qs1[2].(map[string]interface{})["id"].(float64)) != q3ID {
		t.Fatalf("shuffle_questions=false should preserve exact sort_order")
	}
	for _, rawQ := range qs1 {
		qm := rawQ.(map[string]interface{})
		if _, leaked := qm["explanation"]; leaked {
			t.Fatalf("explanation must NOT be leaked in QuestionSafe during active exam")
		}
		if _, leaked := qm["correct_option"]; leaked {
			t.Fatalf("correct_option must NOT be leaked in QuestionSafe during active exam")
		}
	}

	// Invalid multi-choice on single question -> 400
	wBadSingle := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attempt1ID), student1Token, gin.H{
		"question_id": q1ID, "chosen_option": "A,B",
	})
	if wBadSingle.Code != http.StatusBadRequest {
		t.Fatalf("multi option on single question: want 400, got %d (%s)", wBadSingle.Code, wBadSingle.Body.String())
	}

	// Invalid option C on true_false question -> 400
	wBadTF := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attempt1ID), student1Token, gin.H{
		"question_id": q3ID, "chosen_option": "C",
	})
	if wBadTF.Code != http.StatusBadRequest {
		t.Fatalf("option C on true_false question: want 400, got %d (%s)", wBadTF.Code, wBadTF.Body.String())
	}

	// Valid unordered multi-choice "c, a" saved and full-point graded on submit
	wSaveMulti := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attempt1ID), student1Token, gin.H{
		"question_id": q2ID, "chosen_option": "c, a",
	})
	if wSaveMulti.Code != http.StatusOK {
		t.Fatalf("save multi-choice: want 200, got %d (%s)", wSaveMulti.Code, wSaveMulti.Body.String())
	}

	wSub1 := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attempt1ID), student1Token, gin.H{
		"answers": []gin.H{
			{"question_id": q1ID, "chosen_option": "B"},
			{"question_id": q2ID, "chosen_option": "c,a"},
			{"question_id": q3ID, "chosen_option": "A"},
		},
	})
	if wSub1.Code != http.StatusOK {
		t.Fatalf("student1 submit: want 200, got %d (%s)", wSub1.Code, wSub1.Body.String())
	}
	sub1Attempt := parseJSON(t, wSub1)["attempt"].(map[string]interface{})
	if sub1Attempt["score"].(float64) != 6.0 || int(sub1Attempt["correct_count"].(float64)) != 3 {
		t.Fatalf("student1 expected score=6.0 correct=3, got score=%v correct=%v", sub1Attempt["score"], sub1Attempt["correct_count"])
	}

	// Student 2 submits partial answer "A" for multiple-choice Q2 (All-or-Nothing => 0 pts for Q2), wrong on Q1, wrong on Q3
	wStart2 := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), student2Token, gin.H{"confirmed": true})
	attempt2ID := uint(parseJSON(t, wStart2)["attempt"].(map[string]interface{})["id"].(float64))
	wSub2 := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attempt2ID), student2Token, gin.H{
		"answers": []gin.H{
			{"question_id": q1ID, "chosen_option": "A"},
			{"question_id": q2ID, "chosen_option": "A"},
			{"question_id": q3ID, "chosen_option": "B"},
		},
	})
	if wSub2.Code != http.StatusOK {
		t.Fatalf("student2 submit: want 200, got %d (%s)", wSub2.Code, wSub2.Body.String())
	}
	sub2Attempt := parseJSON(t, wSub2)["attempt"].(map[string]interface{})
	if sub2Attempt["score"].(float64) != 0.0 || int(sub2Attempt["correct_count"].(float64)) != 0 {
		t.Fatalf("student2 partial multi-choice should score 0 (All-or-Nothing), got score=%v", sub2Attempt["score"])
	}

	// Before exam EndTime: explanation MUST remain hidden in both GetResult and GetHistoryDetail
	wResBefore := do(t, srv, "GET", fmt.Sprintf("/api/student/attempts/%d/result", attempt1ID), student1Token, nil)
	resBefore := parseJSON(t, wResBefore)
	if resBefore["show_correct_answers"] != false {
		t.Fatalf("expected show_correct_answers=false before EndTime")
	}
	for _, a := range resBefore["answers"].([]interface{}) {
		if _, leaked := a.(map[string]interface{})["explanation"]; leaked {
			t.Fatalf("explanation leaked in /result before exam EndTime")
		}
	}

	wHistBefore := do(t, srv, "GET", fmt.Sprintf("/api/student/history/%d", attempt1ID), student1Token, nil)
	histBefore := parseJSON(t, wHistBefore)
	for _, a := range histBefore["answers"].([]interface{}) {
		if _, leaked := a.(map[string]interface{})["explanation"]; leaked {
			t.Fatalf("explanation leaked in /history before exam EndTime")
		}
	}

	// Close exam in DB and verify explanations are revealed after EndTime
	testDB.Model(&models.Exam{}).Where("id = ?", examID).Update("end_time", now.Add(-time.Minute))

	wResAfter := do(t, srv, "GET", fmt.Sprintf("/api/student/attempts/%d/result", attempt1ID), student1Token, nil)
	resAfter := parseJSON(t, wResAfter)
	if resAfter["show_correct_answers"] != true {
		t.Fatalf("expected show_correct_answers=true after EndTime")
	}
	if resAfter["answers"].([]interface{})[1].(map[string]interface{})["explanation"] != "Both A and C must be selected" {
		t.Fatalf("expected explanation on Q2 after EndTime, got %v", resAfter["answers"].([]interface{})[1])
	}

	wHistAfter := do(t, srv, "GET", fmt.Sprintf("/api/student/history/%d", attempt1ID), student1Token, nil)
	histAfter := parseJSON(t, wHistAfter)
	if histAfter["answers"].([]interface{})[2].(map[string]interface{})["explanation"] != "This statement is true" {
		t.Fatalf("expected explanation on Q3 in history after EndTime, got %v", histAfter["answers"].([]interface{})[2])
	}

	// Teacher results must include Item Analysis (question_analytics)
	wResults := do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%d/results", examID), teacherToken, nil)
	if wResults.Code != http.StatusOK {
		t.Fatalf("teacher results: want 200, got %d (%s)", wResults.Code, wResults.Body.String())
	}
	resultsBody := parseJSON(t, wResults)
	analytics := resultsBody["question_analytics"].([]interface{})
	if len(analytics) != 3 {
		t.Fatalf("expected 3 analytics items, got %d", len(analytics))
	}
	q2Analytic := analytics[1].(map[string]interface{})
	if int(q2Analytic["total_attempts"].(float64)) != 2 ||
		int(q2Analytic["correct_count"].(float64)) != 1 ||
		q2Analytic["correct_rate"].(float64) != 50.0 {
		t.Fatalf("unexpected Q2 analytics: %+v", q2Analytic)
	}
	optCounts := q2Analytic["option_counts"].(map[string]interface{})
	// Student1 picked A,C and Student2 picked A => A=2, C=1
	if int(optCounts["A"].(float64)) != 2 || int(optCounts["C"].(float64)) != 1 {
		t.Fatalf("expected multi-choice option_counts A=2, C=1, got %+v", optCounts)
	}
}

func TestV16_RandomDrawFromQuestionBank(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")

	// Seed 4 dedicated bank items under category "RandomDrawTest" (1 easy, 2 medium, 1 hard)
	wBulk := do(t, srv, "POST", "/api/teacher/question-bank/bulk", teacherToken, gin.H{
		"questions": []gin.H{
			{"category": "RandomDrawTest", "difficulty": "easy", "prompt": "RD Easy 1", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A"},
			{"category": "RandomDrawTest", "difficulty": "medium", "prompt": "RD Med 1", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "B"},
			{"category": "RandomDrawTest", "difficulty": "medium", "prompt": "RD Med 2", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "C"},
			{"category": "RandomDrawTest", "difficulty": "hard", "prompt": "RD Hard 1", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "D"},
		},
	})
	if wBulk.Code != http.StatusCreated {
		t.Fatalf("bulk create bank items: want 201, got %d (%s)", wBulk.Code, wBulk.Body.String())
	}

	now := time.Now()
	wExam := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title": "Random Draw Draft", "duration": 20,
		"start_time": now.Add(time.Hour), "end_time": now.Add(2 * time.Hour),
	})
	examID := uint(parseJSON(t, wExam)["exam"].(map[string]interface{})["id"].(float64))

	// Pre-add "RD Med 1" so random draw skips duplicates already in exam
	do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{
			{"prompt": "RD Med 1", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "B"},
		},
	})

	wDraw := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions/random-draw", examID), teacherToken, gin.H{
		"category":     "RandomDrawTest",
		"easy_count":   1,
		"medium_count": 2, // only 1 unused medium left -> shortage=1
		"hard_count":   2, // only 1 hard available -> shortage=1
	})
	if wDraw.Code != http.StatusCreated {
		t.Fatalf("random draw: want 201, got %d (%s)", wDraw.Code, wDraw.Body.String())
	}
	drawBody := parseJSON(t, wDraw)
	if int(drawBody["added_count"].(float64)) != 3 {
		t.Fatalf("expected added_count=3 (1 easy + 1 unused med + 1 hard), got %v", drawBody["added_count"])
	}
	shortages := drawBody["shortages"].(map[string]interface{})
	if int(shortages["easy"].(float64)) != 0 || int(shortages["medium"].(float64)) != 1 || int(shortages["hard"].(float64)) != 1 {
		t.Fatalf("unexpected shortages: %+v", shortages)
	}

	// Publish exam and verify random-draw is rejected on non-draft exam
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)
	wDrawPub := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions/random-draw", examID), teacherToken, gin.H{
		"easy_count": 1,
	})
	if wDrawPub.Code != http.StatusConflict {
		t.Fatalf("random draw on published exam: want 409, got %d (%s)", wDrawPub.Code, wDrawPub.Body.String())
	}
}

func TestV16_Uploads_And_AuthorizedClassAttachmentDownload(t *testing.T) {
	t.Setenv("UPLOAD_DIR", t.TempDir())
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	student1Token := loginUser(t, srv, "student@test.com", "123456")
	student2Token := loginUser(t, srv, "student2@test.com", "123456")

	// 1. Upload valid minimal PNG image for question_media
	pngHeader := []byte{
		0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
		0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
		0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
		0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, 0xC4, 0x89,
	}
	wImg := uploadMultipartFile(t, srv, teacherToken, "question_media", "diagram.png", pngHeader)
	if wImg.Code != http.StatusCreated {
		t.Fatalf("upload valid PNG: want 201, got %d (%s)", wImg.Code, wImg.Body.String())
	}
	imgBody := parseJSON(t, wImg)
	mediaURL := imgBody["url"].(string)
	if !strings.HasPrefix(mediaURL, "/api/media/") || imgBody["media_type"] != "image" {
		t.Fatalf("unexpected image upload response: %+v", imgBody)
	}

	// Unauthenticated media access must be blocked (401); authenticated access returns 200 + nosniff.
	wMediaAnon := do(t, srv, "GET", mediaURL, "", nil)
	if wMediaAnon.Code != http.StatusUnauthorized {
		t.Fatalf("GET media unauthenticated: want 401, got %d", wMediaAnon.Code)
	}
	wMedia := do(t, srv, "GET", mediaURL, teacherToken, nil)
	if wMedia.Code != http.StatusOK || wMedia.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("GET media authenticated: want 200+nosniff, got %d headers=%v", wMedia.Code, wMedia.Header())
	}

	// Path traversal blocked
	wTrav := do(t, srv, "GET", "/api/media/..%2Fsecret.png", teacherToken, nil)
	if wTrav.Code != http.StatusNotFound {
		t.Fatalf("media traversal: want 404, got %d", wTrav.Code)
	}

	// 2. Spoofed .png containing HTML/JS must be rejected (415)
	wSpoof := uploadMultipartFile(t, srv, teacherToken, "question_media", "evil.png", []byte("<html><script>alert(1)</script></html>"))
	if wSpoof.Code != http.StatusUnsupportedMediaType {
		t.Fatalf("spoofed PNG: want 415, got %d (%s)", wSpoof.Code, wSpoof.Body.String())
	}

	// 3. Student cannot upload to teacher endpoint (403)
	wStuUp := uploadMultipartFile(t, srv, student1Token, "question_media", "diagram.png", pngHeader)
	if wStuUp.Code != http.StatusForbidden {
		t.Fatalf("student upload: want 403, got %d", wStuUp.Code)
	}

	// 4. Upload PDF as private classroom attachment
	pdfBytes := []byte("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n")
	wPDF := uploadMultipartFile(t, srv, teacherToken, "class_attachment", "GiaoTrinh_Web.pdf", pdfBytes)
	if wPDF.Code != http.StatusCreated {
		t.Fatalf("upload PDF class attachment: want 201, got %d (%s)", wPDF.Code, wPDF.Body.String())
	}
	pdfBody := parseJSON(t, wPDF)
	filePath := pdfBody["file_path"].(string)
	fileName := pdfBody["file_name"].(string)
	fileSize := int64(pdfBody["file_size"].(float64))

	// Create approval-gated classroom and announcement with attachment
	wCls := do(t, srv, "POST", "/api/teacher/classes", teacherToken, gin.H{
		"name":             "Private Files Class",
		"require_approval": true,
	})
	clsObj := parseJSON(t, wCls)["class"].(map[string]interface{})
	classID := uint(clsObj["id"].(float64))
	classCode := clsObj["code"].(string)

	wAnn := do(t, srv, "POST", fmt.Sprintf("/api/teacher/classes/%d/announcements", classID), teacherToken, gin.H{
		"title":                "Tài liệu chương 1",
		"content":              "Các em tải file PDF giáo trình về ôn tập.",
		"attachment_file_path": filePath,
		"attachment_file_name": fileName,
		"attachment_file_size": fileSize,
	})
	if wAnn.Code != http.StatusCreated {
		t.Fatalf("create announcement with file: want 201, got %d (%s)", wAnn.Code, wAnn.Body.String())
	}
	var annEnvelope map[string]interface{}
	_ = json.Unmarshal(wAnn.Body.Bytes(), &annEnvelope)
	annObj := annEnvelope["announcement"].(map[string]interface{})
	annID := uint(annObj["id"].(float64))
	if annObj["has_attachment_file"] != true || annObj["attachment_file_name"] != "GiaoTrinh_Web.pdf" {
		t.Fatalf("unexpected announcement attachment fields: %+v", annObj)
	}
	if _, leaked := annObj["attachment_file_path"]; leaked {
		t.Fatalf("internal attachment_file_path must never be serialized to JSON")
	}

	downloadURL := fmt.Sprintf("/api/classes/%d/announcements/%d/download", classID, annID)

	// Unenrolled student -> 403
	wDenied1 := do(t, srv, "GET", downloadURL, student2Token, nil)
	if wDenied1.Code != http.StatusForbidden {
		t.Fatalf("unenrolled student download: want 403, got %d", wDenied1.Code)
	}

	// Pending (not yet approved) student -> 403
	do(t, srv, "POST", "/api/student/classes/join", student1Token, gin.H{"code": classCode})
	wDeniedPending := do(t, srv, "GET", downloadURL, student1Token, nil)
	if wDeniedPending.Code != http.StatusForbidden {
		t.Fatalf("pending student download: want 403, got %d", wDeniedPending.Code)
	}

	// Approve student1 -> 200 with exact PDF bytes
	var s1 models.User
	testDB.Where("email = ?", "student@test.com").First(&s1)
	wApprove := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/classes/%d/members/%d/approve", classID, s1.ID), teacherToken, nil)
	if wApprove.Code != http.StatusOK {
		t.Fatalf("approve student1: want 200, got %d", wApprove.Code)
	}

	wAllowed := do(t, srv, "GET", downloadURL, student1Token, nil)
	if wAllowed.Code != http.StatusOK {
		t.Fatalf("approved student download: want 200, got %d (%s)", wAllowed.Code, wAllowed.Body.String())
	}
	if !bytes.Equal(wAllowed.Body.Bytes(), pdfBytes) {
		t.Fatalf("downloaded PDF bytes mismatch")
	}
}

func TestV16_AutoSaveToBankOnPublish_And_SameFacultySharing(t *testing.T) {
	srv := setupTestServer(t)

	// Set Faculty on teacher@test.com (Teacher A) = "Khoa Công nghệ thông tin"
	teacherAToken := loginUser(t, srv, "teacher@test.com", "123456")
	testDB.Model(&models.User{}).Where("email = ?", "teacher@test.com").Update("department", "Khoa Công nghệ thông tin")

	// Create Teacher B (same faculty) & Teacher C (different faculty) & Teacher D (empty faculty)
	hash, _ := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.MinCost)
	teacherB := models.User{
		Email: "faculty_peer@test.com", PasswordHash: string(hash), FullName: "GV Cùng Khoa",
		Role: models.RoleTeacher, Department: "  khoa công nghệ thông tin ", TokenVersion: 1,
	}
	teacherC := models.User{
		Email: "other_faculty@test.com", PasswordHash: string(hash), FullName: "GV Khoa Khác",
		Role: models.RoleTeacher, Department: "Khoa Trí tuệ nhân tạo & KHDL", TokenVersion: 1,
	}
	teacherD := models.User{
		Email: "no_faculty@test.com", PasswordHash: string(hash), FullName: "GV Chưa Có Khoa",
		Role: models.RoleTeacher, Department: "", TokenVersion: 1,
	}
	for _, u := range []*models.User{&teacherB, &teacherC, &teacherD} {
		if err := testDB.Create(u).Error; err != nil {
			t.Fatalf("create teacher %s failed: %v", u.Email, err)
		}
	}
	teacherBToken := loginUser(t, srv, "faculty_peer@test.com", "123456")
	teacherCToken := loginUser(t, srv, "other_faculty@test.com", "123456")
	teacherDToken := loginUser(t, srv, "no_faculty@test.com", "123456")

	// --- PART 1: Auto-Save Exam Questions to Personal Bank on Publish (with deduplication) ---
	now := time.Now()
	wCls := do(t, srv, "POST", "/api/teacher/classes", teacherAToken, gin.H{"name": "Mạng máy tính nâng cao"})
	clsID := uint(parseJSON(t, wCls)["class"].(map[string]interface{})["id"].(float64))

	// Pre-seed one bank item with the exact same prompt to prove deduplication on publish.
	wPreBank := do(t, srv, "POST", "/api/teacher/question-bank", teacherAToken, gin.H{
		"category":       "Mạng máy tính nâng cao",
		"difficulty":     "easy",
		"prompt":         "AutoSave Duplicate Prompt?",
		"option_a":       "A1",
		"option_b":       "B1",
		"option_c":       "C1",
		"option_d":       "D1",
		"correct_option": "A",
		"points":         1,
	})
	if wPreBank.Code != http.StatusCreated {
		t.Fatalf("pre-seed bank item failed: %d (%s)", wPreBank.Code, wPreBank.Body.String())
	}

	wExam := do(t, srv, "POST", "/api/teacher/exams", teacherAToken, gin.H{
		"title":           "Đề thi Auto-Save & Share",
		"duration":        30,
		"classroom_id":    clsID,
		"access_password": "SECRET_ROOM_PWD",
		"start_time":      now.Add(1 * time.Hour),
		"end_time":        now.Add(3 * time.Hour),
	})
	if wExam.Code != http.StatusCreated {
		t.Fatalf("create exam: want 201, got %d (%s)", wExam.Code, wExam.Body.String())
	}
	examID := uint(parseJSON(t, wExam)["exam"].(map[string]interface{})["id"].(float64))

	wAddQ := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherAToken, gin.H{
		"questions": []gin.H{
			{
				"prompt": "  autosave duplicate prompt? ", "option_a": "A1", "option_b": "B1",
				"option_c": "C1", "option_d": "D1", "correct_option": "A", "points": 1,
			},
			{
				"question_type": "multiple", "prompt": "AutoSave Brand New Question?",
				"option_a": "TLS", "option_b": "HTTP", "option_c": "HTTPS", "option_d": "Telnet",
				"correct_option": "A,C", "points": 2, "explanation": "TLS & HTTPS are encrypted.",
			},
		},
	})
	if wAddQ.Code != http.StatusCreated {
		t.Fatalf("add questions: want 201, got %d (%s)", wAddQ.Code, wAddQ.Body.String())
	}

	// Count Teacher A's bank items before publish
	var bankCountBefore int64
	testDB.Model(&models.QuestionBankItem{}).Where("teacher_id = ?", 1).Count(&bankCountBefore)

	// Publish -> must auto-save ONLY the 1 brand new question (skipping the duplicate prompt)
	wPub := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherAToken, nil)
	if wPub.Code != http.StatusOK {
		t.Fatalf("publish exam: want 200, got %d (%s)", wPub.Code, wPub.Body.String())
	}

	var bankCountAfter int64
	testDB.Model(&models.QuestionBankItem{}).Where("teacher_id = ?", 1).Count(&bankCountAfter)
	if bankCountAfter != bankCountBefore+1 {
		t.Fatalf("auto-save on publish: expected bank count %d -> %d, got %d", bankCountBefore, bankCountBefore+1, bankCountAfter)
	}
	var savedItem models.QuestionBankItem
	if err := testDB.Where("prompt = ?", "AutoSave Brand New Question?").First(&savedItem).Error; err != nil {
		t.Fatalf("expected auto-saved bank item to exist: %v", err)
	}
	if savedItem.Category != "Mạng máy tính nâng cao" || savedItem.QuestionType != models.QuestionTypeMultiple || savedItem.CorrectOption != "A,C" {
		t.Fatalf("unexpected auto-saved item fields: %+v", savedItem)
	}

	// --- PART 2: Same-Faculty Sharing for Bank Items & Exam Templates ---
	// Before sharing: Teacher B (same faculty) sees 0 shared bank items and 0 shared exams.
	wBDeptBank0 := do(t, srv, "GET", "/api/teacher/question-bank?scope=department", teacherBToken, nil)
	if len(parseJSON(t, wBDeptBank0)["items"].([]interface{})) != 0 {
		t.Fatalf("expected 0 shared bank items before sharing, got %s", wBDeptBank0.Body.String())
	}
	wBDeptExams0 := do(t, srv, "GET", "/api/teacher/exams?scope=department", teacherBToken, nil)
	if len(parseJSON(t, wBDeptExams0)["exams"].([]interface{})) != 0 {
		t.Fatalf("expected 0 shared exams before sharing, got %s", wBDeptExams0.Body.String())
	}

	// Teacher A toggles share ON for both the bank item and the published exam.
	wShareBank := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/question-bank/%d/share", savedItem.ID), teacherAToken, gin.H{"is_shared": true})
	if wShareBank.Code != http.StatusOK || parseJSON(t, wShareBank)["item"].(map[string]interface{})["is_shared"] != true {
		t.Fatalf("share bank item failed: %d (%s)", wShareBank.Code, wShareBank.Body.String())
	}
	wShareExam := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/share", examID), teacherAToken, gin.H{"is_shared": true})
	if wShareExam.Code != http.StatusOK || parseJSON(t, wShareExam)["exam"].(map[string]interface{})["is_shared"] != true {
		t.Fatalf("share exam failed: %d (%s)", wShareExam.Code, wShareExam.Body.String())
	}

	// Teacher B (same faculty, case/space-insensitive) sees 1 shared bank item + 1 shared exam (with NO password/classroom leak).
	wBDeptBank1 := do(t, srv, "GET", "/api/teacher/question-bank?scope=department", teacherBToken, nil)
	bBankBody := parseJSON(t, wBDeptBank1)
	bBankItems := bBankBody["items"].([]interface{})
	if len(bBankItems) != 1 {
		t.Fatalf("same-faculty teacher B expected 1 shared bank item, got %d (%s)", len(bBankItems), wBDeptBank1.Body.String())
	}
	wBDeptExams1 := do(t, srv, "GET", "/api/teacher/exams?scope=department", teacherBToken, nil)
	bExamItems := parseJSON(t, wBDeptExams1)["exams"].([]interface{})
	if len(bExamItems) != 1 {
		t.Fatalf("same-faculty teacher B expected 1 shared exam, got %d (%s)", len(bExamItems), wBDeptExams1.Body.String())
	}
	sharedExamObj := bExamItems[0].(map[string]interface{})
	if _, hasPwd := sharedExamObj["access_password"]; hasPwd {
		t.Fatalf("shared colleague exam must NOT leak access_password: %+v", sharedExamObj)
	}
	if _, hasCls := sharedExamObj["classroom_id"]; hasCls {
		t.Fatalf("shared colleague exam must NOT leak classroom_id: %+v", sharedExamObj)
	}

	// Teacher B CAN copy Teacher A's shared bank item & random-draw with include_department_shared=true into Teacher B's draft!
	wBDraft := do(t, srv, "POST", "/api/teacher/exams", teacherBToken, gin.H{
		"title": "Draft B Borrowing", "duration": 20, "start_time": now.Add(time.Hour), "end_time": now.Add(2 * time.Hour),
	})
	bDraftID := uint(parseJSON(t, wBDraft)["exam"].(map[string]interface{})["id"].(float64))

	wBCopy := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions/copy", bDraftID), teacherBToken, gin.H{
		"bank_item_ids": []uint{savedItem.ID},
	})
	if wBCopy.Code != http.StatusCreated {
		t.Fatalf("same-faculty teacher B copy shared bank item: want 201, got %d (%s)", wBCopy.Code, wBCopy.Body.String())
	}

	// Random draw from shared faculty pool into another draft of Teacher B
	wBDraft2 := do(t, srv, "POST", "/api/teacher/exams", teacherBToken, gin.H{
		"title": "Draft B Random Shared", "duration": 20, "start_time": now.Add(time.Hour), "end_time": now.Add(2 * time.Hour),
	})
	bDraft2ID := uint(parseJSON(t, wBDraft2)["exam"].(map[string]interface{})["id"].(float64))
	wBDraw := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions/random-draw", bDraft2ID), teacherBToken, gin.H{
		"medium_count":              1,
		"include_department_shared": true,
	})
	if wBDraw.Code != http.StatusCreated || int(parseJSON(t, wBDraw)["added_count"].(float64)) != 1 {
		t.Fatalf("same-faculty random draw with include_department_shared: want 201+added=1, got %d (%s)", wBDraw.Code, wBDraw.Body.String())
	}

	// Teacher B CAN clone Teacher A's shared exam into an independent draft without inheriting password or classroom.
	wBClone := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/clone", examID), teacherBToken, gin.H{
		"title": "B Cloned From Same Faculty",
	})
	if wBClone.Code != http.StatusCreated {
		t.Fatalf("same-faculty teacher B clone shared exam: want 201, got %d (%s)", wBClone.Code, wBClone.Body.String())
	}
	clonedObj := parseJSON(t, wBClone)["exam"].(map[string]interface{})
	if clonedObj["status"] != "draft" || clonedObj["requires_password"] == true || clonedObj["classroom_id"] != nil {
		t.Fatalf("cloned colleague exam must be clean draft with no password/classroom: %+v", clonedObj)
	}

	// Teacher B MUST NOT edit/delete Teacher A's shared bank item or toggle share on Teacher A's exam or view Teacher A's results!
	wBEditForeign := do(t, srv, "PUT", fmt.Sprintf("/api/teacher/question-bank/%d", savedItem.ID), teacherBToken, gin.H{
		"prompt": "Hacked?", "option_a": "1", "option_b": "2", "option_c": "3", "option_d": "4", "correct_option": "A",
	})
	if wBEditForeign.Code != http.StatusForbidden {
		t.Fatalf("teacher B editing teacher A's shared bank item: want 403, got %d", wBEditForeign.Code)
	}
	wBDelForeign := do(t, srv, "DELETE", fmt.Sprintf("/api/teacher/question-bank/%d", savedItem.ID), teacherBToken, nil)
	if wBDelForeign.Code != http.StatusForbidden {
		t.Fatalf("teacher B deleting teacher A's shared bank item: want 403, got %d", wBDelForeign.Code)
	}
	wBResultsForeign := do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%d/results", examID), teacherBToken, nil)
	if wBResultsForeign.Code != http.StatusNotFound {
		t.Fatalf("teacher B viewing teacher A's shared exam results: want 404, got %d", wBResultsForeign.Code)
	}

	// --- PART 3: Strict Cross-Faculty & Empty-Faculty Isolation ---
	for _, tc := range []struct {
		name  string
		token string
	}{
		{"different_faculty_C", teacherCToken},
		{"empty_faculty_D", teacherDToken},
	} {
		wBank := do(t, srv, "GET", "/api/teacher/question-bank?scope=department", tc.token, nil)
		if len(parseJSON(t, wBank)["items"].([]interface{})) != 0 {
			t.Fatalf("%s must see 0 shared bank items, got %s", tc.name, wBank.Body.String())
		}
		wEx := do(t, srv, "GET", "/api/teacher/exams?scope=department", tc.token, nil)
		if len(parseJSON(t, wEx)["exams"].([]interface{})) != 0 {
			t.Fatalf("%s must see 0 shared exams, got %s", tc.name, wEx.Body.String())
		}
		wCloneDenied := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/clone", examID), tc.token, gin.H{})
		if wCloneDenied.Code != http.StatusNotFound {
			t.Fatalf("%s cloning other faculty shared exam: want 404, got %d", tc.name, wCloneDenied.Code)
		}
		wDraftOther := do(t, srv, "POST", "/api/teacher/exams", tc.token, gin.H{
			"title": "Draft " + tc.name, "duration": 15, "start_time": now.Add(time.Hour), "end_time": now.Add(2 * time.Hour),
		})
		otherDraftID := uint(parseJSON(t, wDraftOther)["exam"].(map[string]interface{})["id"].(float64))
		wCopyDenied := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions/copy", otherDraftID), tc.token, gin.H{
			"bank_item_ids": []uint{savedItem.ID},
		})
		if wCopyDenied.Code != http.StatusNotFound {
			t.Fatalf("%s copying other faculty shared bank item: want 404, got %d", tc.name, wCopyDenied.Code)
		}
	}
}
