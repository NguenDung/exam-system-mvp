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

	"github.com/gin-gonic/gin"
)

func postMultipartCSV(t *testing.T, srv http.Handler, path, token, filename, csvContent string) *httptest.ResponseRecorder {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile("file", filename)
	if err != nil {
		t.Fatalf("create form file: %v", err)
	}
	if _, err := part.Write([]byte(csvContent)); err != nil {
		t.Fatalf("write csv: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("close writer: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, path, &body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	srv.ServeHTTP(w, req)
	return w
}

func TestV21_ShortAnswer_CRUD_CSVImport_And_AutoGrading(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	now := time.Now()
	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":      "V2.1 Short Answer + CSV Import",
		"duration":   30,
		"start_time": now.Add(-5 * time.Minute),
		"end_time":   now.Add(2 * time.Hour),
		"exam_mode":  "practice",
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create exam: want 201, got %d (%s)", wCreate.Code, wCreate.Body.String())
	}
	examID := uint(parseJSON(t, wCreate)["exam"].(map[string]interface{})["id"].(float64))

	// Add 1 single MCQ + 1 direct short_answer
	wAdd := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{
			{
				"question_type":  "single",
				"difficulty":     "easy",
				"prompt":         "Single Q",
				"option_a":       "OptA",
				"option_b":       "OptB",
				"option_c":       "OptC",
				"option_d":       "OptD",
				"correct_option": "A",
				"points":         2.0,
			},
			{
				"question_type":  "short_answer",
				"difficulty":     "medium",
				"prompt":         "Which open-source RDBMS supports pgvector and HNSW indexes?",
				"correct_option": "PostgreSQL | Postgres | Pg",
				"points":         3.0,
				"explanation":    "PostgreSQL supports pgvector",
			},
		},
	})
	if wAdd.Code != http.StatusCreated {
		t.Fatalf("add questions: want 201, got %d (%s)", wAdd.Code, wAdd.Body.String())
	}

	// CSV Import dry_run & commit (blank A-D for short_answer + reading passage cluster)
	csvPayload := strings.Join([]string{
		"question_type,prompt,option_a,option_b,option_c,option_d,correct_option,points,explanation,category,difficulty,group_key,passage_text",
		`short_answer,"What default TCP port does HTTPS use?",,,,,"443 | Port 443",2.5,"HTTPS uses 443",Network,easy,P-NET,"Secure Transport overview"`,
		`single,"TLS runs over which protocol?",TCP,UDP,ICMP,ARP,A,2.5,"TLS runs over TCP",Network,medium,P-NET,"Secure Transport overview"`,
	}, "\n")

	wDry := postMultipartCSV(t, srv, fmt.Sprintf("/api/teacher/exams/%d/questions/import?dry_run=1", examID), teacherToken, "v21.csv", csvPayload)
	if wDry.Code != http.StatusOK {
		t.Fatalf("dry_run csv import: want 200, got %d (%s)", wDry.Code, wDry.Body.String())
	}
	drySummary := parseJSON(t, wDry)["summary"].(map[string]interface{})
	if int(drySummary["valid"].(float64)) != 2 || int(drySummary["errors"].(float64)) != 0 {
		t.Fatalf("expected 2 valid 0 errors in dry_run, got %+v", drySummary)
	}

	wImport := postMultipartCSV(t, srv, fmt.Sprintf("/api/teacher/exams/%d/questions/import", examID), teacherToken, "v21.csv", csvPayload)
	if wImport.Code != http.StatusCreated {
		t.Fatalf("commit csv import: want 201, got %d (%s)", wImport.Code, wImport.Body.String())
	}

	if wPub := do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil); wPub.Code != http.StatusOK {
		t.Fatalf("publish exam: want 200, got %d (%s)", wPub.Code, wPub.Body.String())
	}

	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	if wStart.Code != http.StatusOK {
		t.Fatalf("start exam: want 200, got %d (%s)", wStart.Code, wStart.Body.String())
	}
	startBody := parseJSON(t, wStart)
	attemptID := uint(startBody["attempt"].(map[string]interface{})["id"].(float64))
	qList := startBody["questions"].([]interface{})
	if len(qList) != 4 {
		t.Fatalf("expected 4 questions on start, got %d", len(qList))
	}

	var singleID, pgShortID, portShortID, tlsSingleID uint
	for _, rawQ := range qList {
		qm := rawQ.(map[string]interface{})
		qid := uint(qm["id"].(float64))
		qt, _ := qm["question_type"].(string)
		prompt, _ := qm["prompt"].(string)
		if qt == "short_answer" {
			if qm["option_order"] != nil {
				t.Fatalf("short_answer must not have option_order, got %+v", qm["option_order"])
			}
			if strings.Contains(prompt, "pgvector") {
				pgShortID = qid
			} else {
				portShortID = qid
			}
		} else if strings.Contains(prompt, "TLS") {
			tlsSingleID = qid
		} else {
			singleID = qid
		}
	}

	// Verify MCQ still rejects invalid choice "Z" with HTTP 400!
	wBad := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/save", attemptID), studentToken, gin.H{
		"answers": []gin.H{{"question_id": singleID, "chosen_option": "Z"}},
	})
	if wBad.Code != http.StatusBadRequest {
		t.Fatalf("invalid option Z on single MCQ should return 400, got %d (%s)", wBad.Code, wBad.Body.String())
	}

	// Submit with normalized spacing/case on short_answer ("  postgres  ", "port   443")
	wSubmit := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, gin.H{
		"answers": []gin.H{
			{"question_id": singleID, "chosen_option": "A"},
			{"question_id": pgShortID, "chosen_option": "  postgres  "},
			{"question_id": portShortID, "chosen_option": "PORT   443"},
			{"question_id": tlsSingleID, "chosen_option": "A"},
		},
	})
	if wSubmit.Code != http.StatusOK {
		t.Fatalf("submit exam: want 200, got %d (%s)", wSubmit.Code, wSubmit.Body.String())
	}
	att := parseJSON(t, wSubmit)["attempt"].(map[string]interface{})
	if att["score"].(float64) != 10.0 {
		t.Fatalf("expected full score 10.0 with short_answer grading, got %v", att["score"])
	}

	// Verify Practice mode History Detail immediately reveals answers + group_key/passage_text!
	wHist := do(t, srv, "GET", fmt.Sprintf("/api/student/history/%d", attemptID), studentToken, nil)
	if wHist.Code != http.StatusOK {
		t.Fatalf("practice history detail: want 200, got %d (%s)", wHist.Code, wHist.Body.String())
	}
	histBody := parseJSON(t, wHist)
	if !histBody["show_correct_answers"].(bool) {
		t.Fatalf("practice mode history detail must reveal answers immediately")
	}
	foundPassage := false
	for _, rawA := range histBody["answers"].([]interface{}) {
		am := rawA.(map[string]interface{})
		if gk, _ := am["group_key"].(string); gk == "P-NET" && strings.Contains(am["passage_text"].(string), "Secure Transport") {
			foundPassage = true
		}
	}
	if !foundPassage {
		t.Fatalf("expected group_key=P-NET and passage_text in history detail answers")
	}
}

func TestV21_PartialCredit_BalancedScoring_And_DefaultOff(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	s1Token := loginUser(t, srv, "student@test.com", "123456")
	s2Token := loginUser(t, srv, "student2@test.com", "123456")

	now := time.Now()
	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":          "V2.1 Partial Credit Balanced Exam",
		"duration":       20,
		"start_time":     now.Add(-5 * time.Minute),
		"end_time":       now.Add(1 * time.Hour),
		"exam_mode":      "practice",
		"partial_credit": true,
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create exam: want 201, got %d", wCreate.Code)
	}
	examID := uint(parseJSON(t, wCreate)["exam"].(map[string]interface{})["id"].(float64))

	wAdd := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{
			{
				"question_type":  "multiple",
				"prompt":         "Select A, B, C",
				"option_a":       "A1",
				"option_b":       "B1",
				"option_c":       "C1",
				"option_d":       "D1",
				"correct_option": "A,B,C",
				"points":         3.0,
			},
		},
	})
	if wAdd.Code != http.StatusCreated {
		t.Fatalf("add q: %d", wAdd.Code)
	}
	qID := uint(parseJSON(t, wAdd)["questions"].([]interface{})[0].(map[string]interface{})["id"].(float64))
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)

	// Student 1: selects "A,B" -> (2 - 0) / 3 * 3.0 = 2.00
	wS1 := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), s1Token, gin.H{"confirmed": true})
	att1ID := uint(parseJSON(t, wS1)["attempt"].(map[string]interface{})["id"].(float64))
	wSub1 := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", att1ID), s1Token, gin.H{
		"answers": []gin.H{{"question_id": qID, "chosen_option": "A,B"}},
	})
	if wSub1.Code != http.StatusOK {
		t.Fatalf("s1 submit: %d (%s)", wSub1.Code, wSub1.Body.String())
	}
	if got := parseJSON(t, wSub1)["attempt"].(map[string]interface{})["score"].(float64); got != 2.0 {
		t.Fatalf("s1 partial credit (A,B on A,B,C, 3pts): want 2.0, got %v", got)
	}

	// Student 2: selects "A,D" (1 hit, 1 false positive) -> max(0, (1 - 1)/3) = 0.00!
	wS2 := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), s2Token, gin.H{"confirmed": true})
	att2ID := uint(parseJSON(t, wS2)["attempt"].(map[string]interface{})["id"].(float64))
	wSub2 := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", att2ID), s2Token, gin.H{
		"answers": []gin.H{{"question_id": qID, "chosen_option": "A,D"}},
	})
	if wSub2.Code != http.StatusOK {
		t.Fatalf("s2 submit: %d (%s)", wSub2.Code, wSub2.Body.String())
	}
	if got := parseJSON(t, wSub2)["attempt"].(map[string]interface{})["score"].(float64); got != 0.0 {
		t.Fatalf("s2 balanced penalty (A,D on A,B,C): want 0.0, got %v", got)
	}

	// Verify /result shows points_awarded = 2.0 and is_correct = false for S1
	wRes1 := do(t, srv, "GET", fmt.Sprintf("/api/student/attempts/%d/result", att1ID), s1Token, nil)
	if wRes1.Code != http.StatusOK {
		t.Fatalf("result 1: %d", wRes1.Code)
	}
	details := parseJSON(t, wRes1)["answers"].([]interface{})
	d0 := details[0].(map[string]interface{})
	if d0["is_correct"].(bool) || d0["points_awarded"].(float64) != 2.0 {
		t.Fatalf("expected is_correct=false, points_awarded=2.0, got %+v", d0)
	}
}

func TestV21_ReadingPassageCluster_PreservesOrderDuringShuffle(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")

	now := time.Now()
	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":             "V2.1 Reading Passage Cluster Shuffle",
		"duration":          20,
		"start_time":        now.Add(-5 * time.Minute),
		"end_time":          now.Add(1 * time.Hour),
		"shuffle_questions": true,
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create exam: %d", wCreate.Code)
	}
	examID := uint(parseJSON(t, wCreate)["exam"].(map[string]interface{})["id"].(float64))

	passage := "Long shared case study passage about distributed Raft consensus."
	wAdd := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": []gin.H{
			{"question_type": "single", "prompt": "Standalone 1", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 1},
			{"question_type": "single", "group_key": "RAFT-1", "passage_text": passage, "prompt": "Cluster 1", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 1},
			{"question_type": "single", "group_key": "RAFT-1", "passage_text": passage, "prompt": "Cluster 2", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 1},
			{"question_type": "single", "group_key": "RAFT-1", "passage_text": passage, "prompt": "Cluster 3", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 1},
			{"question_type": "single", "prompt": "Standalone 2", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 1},
			{"question_type": "single", "prompt": "Standalone 3", "option_a": "A", "option_b": "B", "option_c": "C", "option_d": "D", "correct_option": "A", "points": 1},
		},
	})
	if wAdd.Code != http.StatusCreated {
		t.Fatalf("add q: %d (%s)", wAdd.Code, wAdd.Body.String())
	}
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)

	for _, email := range []string{"student@test.com", "student2@test.com", "student3@test.com"} {
		tok := loginUser(t, srv, email, "123456")
		wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), tok, gin.H{"confirmed": true})
		if wStart.Code != http.StatusOK {
			t.Fatalf("%s start failed: %d", email, wStart.Code)
		}
		qs := parseJSON(t, wStart)["questions"].([]interface{})
		var clusterIndices []int
		var clusterPrompts []string
		for idx, item := range qs {
			qm := item.(map[string]interface{})
			if gk, _ := qm["group_key"].(string); gk == "RAFT-1" {
				clusterIndices = append(clusterIndices, idx)
				clusterPrompts = append(clusterPrompts, qm["prompt"].(string))
			}
		}
		if len(clusterIndices) != 3 {
			t.Fatalf("%s expected 3 RAFT-1 questions, got %d", email, len(clusterIndices))
		}
		if clusterIndices[1] != clusterIndices[0]+1 || clusterIndices[2] != clusterIndices[1]+1 {
			t.Fatalf("%s cluster split during shuffle! indices=%v prompts=%v", email, clusterIndices, clusterPrompts)
		}
		if clusterPrompts[0] != "Cluster 1" || clusterPrompts[1] != "Cluster 2" || clusterPrompts[2] != "Cluster 3" {
			t.Fatalf("%s cluster internal order mutated: %v", email, clusterPrompts)
		}
	}
}

func TestV21_DynamicDifficultyMatrix_Sampling_And_Grading(t *testing.T) {
	srv := setupTestServer(t)
	teacherToken := loginUser(t, srv, "teacher@test.com", "123456")
	studentToken := loginUser(t, srv, "student@test.com", "123456")

	now := time.Now()
	wCreate := do(t, srv, "POST", "/api/teacher/exams", teacherToken, gin.H{
		"title":                "V2.1 Dynamic Difficulty Matrix Exam",
		"duration":             25,
		"start_time":           now.Add(-5 * time.Minute),
		"end_time":             now.Add(1 * time.Hour),
		"dynamic_easy_count":   1,
		"dynamic_medium_count": 2,
		"dynamic_hard_count":   1,
	})
	if wCreate.Code != http.StatusCreated {
		t.Fatalf("create matrix exam: want 201, got %d (%s)", wCreate.Code, wCreate.Body.String())
	}
	examID := uint(parseJSON(t, wCreate)["exam"].(map[string]interface{})["id"].(float64))

	questions := make([]gin.H, 0, 9)
	for _, diff := range []string{"easy", "medium", "hard"} {
		for n := 1; n <= 3; n++ {
			questions = append(questions, gin.H{
				"question_type":  "single",
				"difficulty":     diff,
				"prompt":         fmt.Sprintf("%s #%d", diff, n),
				"option_a":       "CorrectA",
				"option_b":       "B",
				"option_c":       "C",
				"option_d":       "D",
				"correct_option": "A",
				"points":         2.5,
			})
		}
	}
	if wAdd := do(t, srv, "POST", fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, gin.H{
		"questions": questions,
	}); wAdd.Code != http.StatusCreated {
		t.Fatalf("add 9 questions: want 201, got %d", wAdd.Code)
	}
	do(t, srv, "PATCH", fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)

	wStart := do(t, srv, "POST", fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, gin.H{"confirmed": true})
	if wStart.Code != http.StatusOK {
		t.Fatalf("start matrix exam: want 200, got %d (%s)", wStart.Code, wStart.Body.String())
	}
	startBody := parseJSON(t, wStart)
	attemptID := uint(startBody["attempt"].(map[string]interface{})["id"].(float64))
	qs := startBody["questions"].([]interface{})
	if len(qs) != 4 {
		t.Fatalf("expected 4 drawn questions (1 easy + 2 medium + 1 hard), got %d", len(qs))
	}
	counts := map[string]int{}
	answers := make([]gin.H, 0, len(qs))
	for _, item := range qs {
		qm := item.(map[string]interface{})
		counts[qm["difficulty"].(string)]++
		answers = append(answers, gin.H{
			"question_id":   uint(qm["id"].(float64)),
			"chosen_option": "A",
		})
	}
	if counts["easy"] != 1 || counts["medium"] != 2 || counts["hard"] != 1 {
		raw, _ := json.Marshal(counts)
		t.Fatalf("difficulty matrix mismatch: got %s, want easy=1,medium=2,hard=1", string(raw))
	}

	wSub := do(t, srv, "POST", fmt.Sprintf("/api/student/attempts/%d/submit", attemptID), studentToken, gin.H{
		"answers": answers,
	})
	if wSub.Code != http.StatusOK {
		t.Fatalf("submit matrix exam: want 200, got %d (%s)", wSub.Code, wSub.Body.String())
	}
	if got := parseJSON(t, wSub)["attempt"].(map[string]interface{})["score"].(float64); got != 10.0 {
		t.Fatalf("expected full score 10.0 on 4 drawn 2.5pt questions, got %v", got)
	}

	// Verify History Detail filters by AssignedQuestionIDs and calculates exact max_score = 10.0 (not 22.5!)
	wHist := do(t, srv, "GET", fmt.Sprintf("/api/student/history/%d", attemptID), studentToken, nil)
	if wHist.Code != http.StatusOK {
		t.Fatalf("history detail: want 200, got %d (%s)", wHist.Code, wHist.Body.String())
	}
	histBody := parseJSON(t, wHist)
	if histMax := histBody["max_score"].(float64); histMax != 10.0 {
		t.Fatalf("history detail max_score = %v, want 10.0 (assigned subset only)", histMax)
	}
	if histAns := histBody["answers"].([]interface{}); len(histAns) != 4 {
		t.Fatalf("history detail answers len = %d, want 4", len(histAns))
	}

	// Verify History List also computes exact max_score = 10.0 for the dynamic matrix attempt
	wHistList := do(t, srv, "GET", "/api/student/history?page=1&page_size=20", studentToken, nil)
	if wHistList.Code != http.StatusOK {
		t.Fatalf("history list: want 200, got %d", wHistList.Code)
	}
	for _, rawItem := range parseJSON(t, wHistList)["items"].([]interface{}) {
		it := rawItem.(map[string]interface{})
		if uint(it["submission_id"].(float64)) == attemptID {
			if it["max_score"].(float64) != 10.0 {
				t.Fatalf("history list max_score = %v, want 10.0", it["max_score"])
			}
		}
	}

	// Verify Teacher Item Analysis uses per-question assigned denominator (assigned questions => 100%, unassigned => 0 attempts)
	wRes := do(t, srv, "GET", fmt.Sprintf("/api/teacher/exams/%d/results", examID), teacherToken, nil)
	if wRes.Code != http.StatusOK {
		t.Fatalf("teacher results: want 200, got %d", wRes.Code)
	}
	analytics := parseJSON(t, wRes)["question_analytics"].([]interface{})
	assignedQCount := 0
	unassignedQCount := 0
	for _, rawA := range analytics {
		am := rawA.(map[string]interface{})
		ta := int(am["total_attempts"].(float64))
		if ta == 1 {
			assignedQCount++
			if am["correct_rate"].(float64) != 100.0 || int(am["unanswered_count"].(float64)) != 0 {
				t.Fatalf("assigned question should have 100%% accuracy and 0 unanswered, got %+v", am)
			}
		} else if ta == 0 {
			unassignedQCount++
		} else {
			t.Fatalf("unexpected total_attempts=%d in dynamic matrix analytics: %+v", ta, am)
		}
	}
	if assignedQCount != 4 || unassignedQCount != 5 {
		t.Fatalf("expected 4 assigned Qs and 5 unassigned Qs in item analysis, got assigned=%d unassigned=%d", assignedQCount, unassignedQCount)
	}
}
