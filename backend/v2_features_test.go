package main

import (
	"bytes"
	"fmt"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
	"time"

	"exam-system-mvp/config"
	"exam-system-mvp/handlers"
	applogger "exam-system-mvp/logger"
	"exam-system-mvp/models"
	"exam-system-mvp/server"

	"github.com/gin-gonic/gin"
	"github.com/xuri/excelize/v2"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

func setupV2TestServer(t *testing.T) (*server.Server, *gin.Engine, *gorm.DB) {
	t.Helper()
	slog.SetDefault(applogger.NewFromWriter("error", "json", io.Discard))

	dbPath := fmt.Sprintf("file:test_v2_%d?mode=memory&cache=shared&_foreign_keys=on&_busy_timeout=5000&_txlock=immediate", time.Now().UnixNano())
	db, err := gorm.Open(sqlite.Dialector{DriverName: "sqlite3_test", DSN: dbPath}, &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent),
	})
	if err != nil {
		t.Fatalf("failed to open v2 test DB: %v", err)
	}
	testDB = db
	if sqlDB, sqlErr := db.DB(); sqlErr == nil {
		sqlDB.SetMaxOpenConns(1)
		t.Cleanup(func() { _ = sqlDB.Close() })
	}

	t.Setenv("JWT_SECRET", testJWTSecret)
	t.Setenv("RATE_LIMIT_DISABLED", "true")
	t.Setenv("METRICS_ENABLED", "true")
	t.Setenv("UPLOAD_DIR", t.TempDir())
	cfg := config.LoadFromEnv()
	config.EnableSQLitePragmas(db, cfg.Database.BusyTimeoutMs)

	if err := models.Migrate(db); err != nil {
		t.Fatalf("Migrate failed: %v", err)
	}
	models.SeedData(db)

	gin.SetMode(gin.TestMode)
	srv := server.New(cfg, db)
	return srv, srv.Engine(), db
}

func doMultipartUpload(t *testing.T, eng *gin.Engine, path, token, fieldName, filename string, content []byte) *httptest.ResponseRecorder {
	t.Helper()
	var body bytes.Buffer
	writer := multipart.NewWriter(&body)
	part, err := writer.CreateFormFile(fieldName, filename)
	if err != nil {
		t.Fatalf("CreateFormFile failed: %v", err)
	}
	if _, err := part.Write(content); err != nil {
		t.Fatalf("part.Write failed: %v", err)
	}
	if err := writer.Close(); err != nil {
		t.Fatalf("writer.Close failed: %v", err)
	}

	req := httptest.NewRequest(http.MethodPost, path, &body)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	eng.ServeHTTP(w, req)
	return w
}

func doWithCookies(t *testing.T, eng *gin.Engine, method, path, token string, cookies []*http.Cookie, body interface{}) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	if body != nil {
		b, err := jsonMarshal(body)
		if err != nil {
			t.Fatalf("marshal failed: %v", err)
		}
		buf.Write(b)
	}
	req := httptest.NewRequest(method, path, &buf)
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	for _, ck := range cookies {
		req.AddCookie(ck)
	}
	w := httptest.NewRecorder()
	eng.ServeHTTP(w, req)
	return w
}

func jsonMarshal(v interface{}) ([]byte, error) {
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.JSON(http.StatusOK, v)
	return w.Body.Bytes(), nil
}

func TestV2_CatalogAdminOverviewAndClassArchive(t *testing.T) {
	_, eng, _ := setupV2TestServer(t)

	// Login as primary admin teacher & student
	wLogin := do(t, eng, http.MethodPost, "/api/auth/login", "", map[string]string{
		"email": "teacher@test.com", "password": "123456",
	})
	if wLogin.Code != http.StatusOK {
		t.Fatalf("teacher login failed: %d %s", wLogin.Code, wLogin.Body.String())
	}
	adminToken := getString(parseJSON(t, wLogin), "token")

	wStu := do(t, eng, http.MethodPost, "/api/auth/login", "", map[string]string{
		"email": "student@test.com", "password": "123456",
	})
	studentToken := getString(parseJSON(t, wStu), "token")

	// Non-admin cannot access /api/admin/overview or create departments
	wForbid := do(t, eng, http.MethodGet, "/api/admin/overview", studentToken, nil)
	if wForbid.Code != http.StatusForbidden {
		t.Fatalf("student /api/admin/overview = %d, want 403", wForbid.Code)
	}
	wForbidDept := do(t, eng, http.MethodPost, "/api/admin/departments", studentToken, map[string]string{
		"code": "TEST", "name": "Test Dept",
	})
	if wForbidDept.Code != http.StatusForbidden {
		t.Fatalf("student create department = %d, want 403", wForbidDept.Code)
	}

	// Admin creates Department + Semester and sets Semester as current
	wDept := do(t, eng, http.MethodPost, "/api/admin/departments", adminToken, map[string]any{
		"code":        "CNTT",
		"name":        "Khoa Công nghệ thông tin",
		"description": "IT & Cyber Security",
	})
	if wDept.Code != http.StatusCreated {
		t.Fatalf("create department = %d %s", wDept.Code, wDept.Body.String())
	}
	deptID := getUint(parseJSON(t, wDept), "department", "id")

	wDeptList := do(t, eng, http.MethodGet, "/api/catalog/departments", studentToken, nil)
	if wDeptList.Code != http.StatusOK {
		t.Fatalf("list departments = %d", wDeptList.Code)
	}

	wSem := do(t, eng, http.MethodPost, "/api/admin/semesters", adminToken, map[string]any{
		"code":       "2026-HK1",
		"name":       "Học kỳ 1 năm học 2026-2027",
		"is_current": true,
	})
	if wSem.Code != http.StatusCreated {
		t.Fatalf("create semester = %d %s", wSem.Code, wSem.Body.String())
	}
	semID := getUint(parseJSON(t, wSem), "semester", "id")

	// Update department
	wUpdDept := do(t, eng, http.MethodPut, fmt.Sprintf("/api/admin/departments/%d", deptID), adminToken, map[string]any{
		"code": "CNTT", "name": "Khoa CNTT & ATTT",
	})
	if wUpdDept.Code != http.StatusOK {
		t.Fatalf("update department = %d %s", wUpdDept.Code, wUpdDept.Body.String())
	}

	// Create classroom linked to semester
	wCls := do(t, eng, http.MethodPost, "/api/teacher/classes", adminToken, map[string]any{
		"name":        "An toàn mạng 2026",
		"semester_id": semID,
	})
	if wCls.Code != http.StatusCreated {
		t.Fatalf("create class with semester = %d %s", wCls.Code, wCls.Body.String())
	}
	clsResp := parseJSON(t, wCls)
	clsID := getUint(clsResp, "class", "id")
	clsCode := getString(clsResp, "class", "code")

	// Archive the classroom -> student join must be blocked (403)
	wArch := do(t, eng, http.MethodPatch, fmt.Sprintf("/api/teacher/classes/%d/archive", clsID), adminToken, map[string]any{
		"is_archived": true,
	})
	if wArch.Code != http.StatusOK {
		t.Fatalf("archive class = %d %s", wArch.Code, wArch.Body.String())
	}

	wJoinBlocked := do(t, eng, http.MethodPost, "/api/student/classes/join", studentToken, map[string]string{
		"code": clsCode,
	})
	if wJoinBlocked.Code != http.StatusForbidden {
		t.Fatalf("join archived class = %d, want 403 (%s)", wJoinBlocked.Code, wJoinBlocked.Body.String())
	}

	// Unarchive -> student can join cleanly
	wUnarch := do(t, eng, http.MethodPatch, fmt.Sprintf("/api/teacher/classes/%d/archive", clsID), adminToken, map[string]any{
		"is_archived": false,
	})
	if wUnarch.Code != http.StatusOK {
		t.Fatalf("unarchive class = %d", wUnarch.Code)
	}
	wJoinOK := do(t, eng, http.MethodPost, "/api/student/classes/join", studentToken, map[string]string{
		"code": clsCode,
	})
	if wJoinOK.Code != http.StatusCreated && wJoinOK.Code != http.StatusOK {
		t.Fatalf("join unarchived class = %d %s", wJoinOK.Code, wJoinOK.Body.String())
	}

	// Admin overview reports real-time KPIs & applied SQL migrations
	wOv := do(t, eng, http.MethodGet, "/api/admin/overview", adminToken, nil)
	if wOv.Code != http.StatusOK {
		t.Fatalf("admin overview = %d %s", wOv.Code, wOv.Body.String())
	}
	ov := parseJSON(t, wOv)
	rtMap, _ := ov["runtime"].(map[string]interface{})
	migrations, ok := rtMap["applied_migrations"].([]interface{})
	if !ok || len(migrations) < 2 {
		t.Fatalf("expected >= 2 applied_migrations in runtime overview, got %#v", ov["runtime"])
	}
}

func TestV2_PracticeMultiAttemptShuffleOptionsAndDynamicPool(t *testing.T) {
	_, eng, _ := setupV2TestServer(t)

	teacherToken := getString(parseJSON(t, do(t, eng, http.MethodPost, "/api/auth/login", "", map[string]string{
		"email": "teacher@test.com", "password": "123456",
	})), "token")
	studentToken := getString(parseJSON(t, do(t, eng, http.MethodPost, "/api/auth/login", "", map[string]string{
		"email": "student@test.com", "password": "123456",
	})), "token")

	now := time.Now()
	wExam := do(t, eng, http.MethodPost, "/api/teacher/exams", teacherToken, map[string]any{
		"title":                  "Đề luyện tập Toán rời rạc (Pool 3/5)",
		"description":            "Kiểm tra LaTeX $x^2 + y^2 = r^2$, xáo trộn đáp án & thi nhiều lượt",
		"duration":               30,
		"start_time":             now.Add(-5 * time.Minute).Format(time.RFC3339),
		"end_time":               now.Add(2 * time.Hour).Format(time.RFC3339),
		"exam_mode":              "practice",
		"max_attempts":           2,
		"shuffle_questions":      true,
		"shuffle_options":        true,
		"dynamic_question_count": 3,
	})
	if wExam.Code != http.StatusCreated {
		t.Fatalf("create practice exam = %d %s", wExam.Code, wExam.Body.String())
	}
	examID := getUint(parseJSON(t, wExam), "exam", "id")

	// Add 5 questions (canonical answer = "B" on all of them so we can verify scoring easily)
	qs := make([]map[string]any, 0, 5)
	for i := 1; i <= 5; i++ {
		qs = append(qs, map[string]any{
			"prompt":         fmt.Sprintf("Câu %d: Giá trị của $2^{%d}$ là bao nhiêu?", i, i),
			"option_a":       "Sai 1",
			"option_b":       fmt.Sprintf("%d", 1<<i),
			"option_c":       "Sai 2",
			"option_d":       "Sai 3",
			"correct_option": "B",
			"points":         2.0,
			"explanation":    "Dùng lũy thừa cơ số 2.",
		})
	}
	wAdd := do(t, eng, http.MethodPost, fmt.Sprintf("/api/teacher/exams/%d/questions", examID), teacherToken, map[string]any{
		"questions": qs,
	})
	if wAdd.Code != http.StatusCreated {
		t.Fatalf("add questions = %d %s", wAdd.Code, wAdd.Body.String())
	}

	wPub := do(t, eng, http.MethodPatch, fmt.Sprintf("/api/teacher/exams/%d/publish", examID), teacherToken, nil)
	if wPub.Code != http.StatusOK {
		t.Fatalf("publish exam = %d %s", wPub.Code, wPub.Body.String())
	}

	// Attempt 1: must receive exactly 3 dynamically drawn questions, each with 4-element option_order!
	wStart1 := do(t, eng, http.MethodPost, fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, map[string]any{
		"confirmed": true,
	})
	if wStart1.Code != http.StatusOK {
		t.Fatalf("start attempt 1 = %d %s", wStart1.Code, wStart1.Body.String())
	}
	start1 := parseJSON(t, wStart1)
	if getFloat(start1, "attempt", "attempt_number") != 1 {
		t.Fatalf("attempt 1 number = %v, want 1", getFloat(start1, "attempt", "attempt_number"))
	}
	if start1["shuffle_options"] != true {
		t.Fatalf("expected shuffle_options=true, got %v", start1["shuffle_options"])
	}
	qList1, _ := start1["questions"].([]interface{})
	if len(qList1) != 3 {
		t.Fatalf("dynamic_question_count=3 returned %d questions", len(qList1))
	}
	answers1 := make([]map[string]any, 0, 3)
	for _, rawQ := range qList1 {
		qm := rawQ.(map[string]interface{})
		ord, ok := qm["option_order"].([]interface{})
		if !ok || len(ord) != 4 {
			t.Fatalf("expected 4-element option_order when shuffle_options=true, got %#v", qm["option_order"])
		}
		answers1 = append(answers1, map[string]any{
			"question_id":   uint(qm["id"].(float64)),
			"chosen_option": "B",
		})
	}
	attempt1ID := getUint(start1, "attempt", "id")

	// Submit Attempt 1 -> max score is 3 * 2.0 = 6.0 (normalized to 10.0 on 10-point scale or exact 6.0/6.0)
	wSub1 := do(t, eng, http.MethodPost, fmt.Sprintf("/api/student/attempts/%d/submit", attempt1ID), studentToken, map[string]any{
		"answers": answers1,
	})
	if wSub1.Code != http.StatusOK {
		t.Fatalf("submit attempt 1 = %d %s", wSub1.Code, wSub1.Body.String())
	}
	sub1 := parseJSON(t, wSub1)
	if getFloat(sub1, "attempt", "score") != 6.0 {
		t.Fatalf("attempt 1 score = %v, want 6.0 for 3/3 assigned 2-point questions correct", getFloat(sub1, "attempt", "score"))
	}

	// Practice mode MUST reveal correct answers immediately even while exam is still live!
	wRes1 := do(t, eng, http.MethodGet, fmt.Sprintf("/api/student/attempts/%d/result", attempt1ID), studentToken, nil)
	if wRes1.Code != http.StatusOK {
		t.Fatalf("get attempt 1 result = %d %s", wRes1.Code, wRes1.Body.String())
	}
	res1 := parseJSON(t, wRes1)
	if res1["show_correct_answers"] != true {
		t.Fatalf("practice exam must reveal answers immediately, got show_correct_answers=%v", res1["show_correct_answers"])
	}

	// Attempt 2 (retake): must succeed with attempt_number = 2
	wStart2 := do(t, eng, http.MethodPost, fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, map[string]any{
		"confirmed": true,
	})
	if wStart2.Code != http.StatusOK {
		t.Fatalf("start attempt 2 = %d %s", wStart2.Code, wStart2.Body.String())
	}
	start2 := parseJSON(t, wStart2)
	if getFloat(start2, "attempt", "attempt_number") != 2 {
		t.Fatalf("attempt 2 number = %v, want 2", getFloat(start2, "attempt", "attempt_number"))
	}
	attempt2ID := getUint(start2, "attempt", "id")
	wSub2 := do(t, eng, http.MethodPost, fmt.Sprintf("/api/student/attempts/%d/submit", attempt2ID), studentToken, map[string]any{
		"answers": []map[string]any{},
	})
	if wSub2.Code != http.StatusOK {
		t.Fatalf("submit attempt 2 = %d %s", wSub2.Code, wSub2.Body.String())
	}

	// Attempt 3: max_attempts=2 exceeded -> must return 409 Conflict!
	wStart3 := do(t, eng, http.MethodPost, fmt.Sprintf("/api/student/exams/%d/start", examID), studentToken, map[string]any{
		"confirmed": true,
	})
	if wStart3.Code != http.StatusConflict {
		t.Fatalf("start attempt 3 beyond max_attempts=2 = %d, want 409 (%s)", wStart3.Code, wStart3.Body.String())
	}
}

func TestV2_ExcelTemplatesImportAndFormattedExports(t *testing.T) {
	_, eng, db := setupV2TestServer(t)

	teacherToken := getString(parseJSON(t, do(t, eng, http.MethodPost, "/api/auth/login", "", map[string]string{
		"email": "teacher@test.com", "password": "123456",
	})), "token")

	// 1. Verify all 3 .xlsx templates return valid Excel workbooks
	for _, tplType := range []string{"students", "class_members", "questions"} {
		wTpl := do(t, eng, http.MethodGet, "/api/teacher/templates/"+tplType, teacherToken, nil)
		if wTpl.Code != http.StatusOK {
			t.Fatalf("template %s = %d %s", tplType, wTpl.Code, wTpl.Body.String())
		}
		f, err := excelize.OpenReader(bytes.NewReader(wTpl.Body.Bytes()))
		if err != nil {
			t.Fatalf("template %s invalid xlsx: %v", tplType, err)
		}
		_ = f.Close()
	}

	// 2. Bulk student import: dry_run=1 first, then commit
	studentCSV := "full_name,email,student_code,department,major,cohort\n" +
		"Nguyễn Thị Excel,excel_stu1@cmcu.edu.vn,SV2026901,Khoa CNTT,CNTT,K69\n" +
		"Bad Email Row,not-an-email,SV2026902,Khoa CNTT,CNTT,K69\n"

	wDry := doMultipartUpload(t, eng, "/api/teacher/students/import?dry_run=1", teacherToken, "file", "students.csv", []byte(studentCSV))
	if wDry.Code != http.StatusOK {
		t.Fatalf("dry_run students import = %d %s", wDry.Code, wDry.Body.String())
	}
	dryJSON := parseJSON(t, wDry)
	if getFloat(dryJSON, "summary", "valid") != 1 || getFloat(dryJSON, "summary", "errors") != 1 {
		t.Fatalf("dry_run summary mismatch: %#v", dryJSON["summary"])
	}

	wCommit := doMultipartUpload(t, eng, "/api/teacher/students/import", teacherToken, "file", "students.csv", []byte(studentCSV))
	if wCommit.Code != http.StatusOK && wCommit.Code != http.StatusCreated {
		t.Fatalf("commit students import = %d %s", wCommit.Code, wCommit.Body.String())
	}
	commitJSON := parseJSON(t, wCommit)
	if getFloat(commitJSON, "summary", "created") != 1 {
		t.Fatalf("commit created = %v, want 1", getFloat(commitJSON, "summary", "created"))
	}

	// Verify imported student has must_change_password=true in DB
	var imported models.User
	if err := db.Where("email = ?", "excel_stu1@cmcu.edu.vn").First(&imported).Error; err != nil {
		t.Fatalf("imported student not found in DB: %v", err)
	}
	if !imported.MustChangePassword {
		t.Fatalf("expected imported student to have must_change_password=true")
	}

	// 3. Create class + import class member by email/student_code + export formatted gradebook .xlsx
	wCls := do(t, eng, http.MethodPost, "/api/teacher/classes", teacherToken, map[string]string{
		"name": "Lớp Excel QA",
	})
	clsID := getUint(parseJSON(t, wCls), "class", "id")

	memberCSV := "identifier\nexcel_stu1@cmcu.edu.vn\nstudent@test.com\n"
	wMemImp := doMultipartUpload(t, eng, fmt.Sprintf("/api/teacher/classes/%d/members/import", clsID), teacherToken, "file", "members.csv", []byte(memberCSV))
	if wMemImp.Code != http.StatusOK && wMemImp.Code != http.StatusCreated {
		t.Fatalf("import class members = %d %s", wMemImp.Code, wMemImp.Body.String())
	}

	wGb := do(t, eng, http.MethodGet, fmt.Sprintf("/api/teacher/classes/%d/gradebook/export", clsID), teacherToken, nil)
	if wGb.Code != http.StatusOK {
		t.Fatalf("export gradebook xlsx = %d %s", wGb.Code, wGb.Body.String())
	}
	gbFile, err := excelize.OpenReader(bytes.NewReader(wGb.Body.Bytes()))
	if err != nil {
		t.Fatalf("gradebook xlsx invalid: %v", err)
	}
	_ = gbFile.Close()

	// 4. Import questions into draft exam & question bank + export exam results .xlsx
	now := time.Now()
	wExam := do(t, eng, http.MethodPost, "/api/teacher/exams", teacherToken, map[string]any{
		"title":      "Đề Import Excel",
		"duration":   30,
		"start_time": now.Add(time.Hour).Format(time.RFC3339),
		"end_time":   now.Add(2 * time.Hour).Format(time.RFC3339),
	})
	examID := getUint(parseJSON(t, wExam), "exam", "id")

	qCSV := "prompt,option_a,option_b,option_c,option_d,correct_option,question_type,points,difficulty,subject,explanation\n" +
		"2 + 2 = ?,3,4,5,6,B,single,1,easy,Math,Basic addition\n"
	wQImp := doMultipartUpload(t, eng, fmt.Sprintf("/api/teacher/exams/%d/questions/import", examID), teacherToken, "file", "questions.csv", []byte(qCSV))
	if wQImp.Code != http.StatusOK && wQImp.Code != http.StatusCreated {
		t.Fatalf("import exam questions = %d %s", wQImp.Code, wQImp.Body.String())
	}

	wBankImp := doMultipartUpload(t, eng, "/api/teacher/question-bank/import", teacherToken, "file", "bank.csv", []byte(qCSV))
	if wBankImp.Code != http.StatusOK && wBankImp.Code != http.StatusCreated {
		t.Fatalf("import bank questions = %d %s", wBankImp.Code, wBankImp.Body.String())
	}

	wExp := do(t, eng, http.MethodGet, fmt.Sprintf("/api/teacher/exams/%d/results/export-xlsx", examID), teacherToken, nil)
	if wExp.Code != http.StatusOK {
		t.Fatalf("export exam results xlsx = %d %s", wExp.Code, wExp.Body.String())
	}
	expFile, err := excelize.OpenReader(bytes.NewReader(wExp.Body.Bytes()))
	if err != nil {
		t.Fatalf("exam results xlsx invalid: %v", err)
	}
	_ = expFile.Close()
}

func TestV2_RefreshCookieRotationReuseTheftForgotPasswordLogoutAndSSO(t *testing.T) {
	srv, eng, _ := setupV2TestServer(t)

	// 1. Login -> sets HttpOnly SameSite=Strict refresh cookie
	wLogin := do(t, eng, http.MethodPost, "/api/auth/login", "", map[string]string{
		"email": "student@test.com", "password": "123456",
	})
	if wLogin.Code != http.StatusOK {
		t.Fatalf("login failed: %d %s", wLogin.Code, wLogin.Body.String())
	}
	cookies1 := wLogin.Result().Cookies()
	var refresh1 *http.Cookie
	for _, ck := range cookies1 {
		if ck.Name == handlers.RefreshTokenCookieName {
			refresh1 = ck
		}
	}
	if refresh1 == nil || refresh1.Value == "" || !refresh1.HttpOnly {
		t.Fatalf("expected HttpOnly %s cookie on login, got %#v", handlers.RefreshTokenCookieName, cookies1)
	}

	// 2. Refresh -> rotates cookie to refresh2 and issues valid JWT
	wRef := doWithCookies(t, eng, http.MethodPost, "/api/auth/refresh", "", []*http.Cookie{refresh1}, nil)
	if wRef.Code != http.StatusOK {
		t.Fatalf("refresh failed: %d %s", wRef.Code, wRef.Body.String())
	}
	token2 := getString(parseJSON(t, wRef), "token")
	var refresh2 *http.Cookie
	for _, ck := range wRef.Result().Cookies() {
		if ck.Name == handlers.RefreshTokenCookieName {
			refresh2 = ck
		}
	}
	if refresh2 == nil || refresh2.Value == "" || refresh2.Value == refresh1.Value {
		t.Fatalf("expected rotated refresh cookie distinct from old cookie")
	}

	// Verify token2 works on /api/profile
	wProfOK := do(t, eng, http.MethodGet, "/api/profile", token2, nil)
	if wProfOK.Code != http.StatusOK {
		t.Fatalf("profile with refreshed token = %d", wProfOK.Code)
	}

	// 3. Replaying already-rotated refresh1 triggers reuse theft detection -> 401 AUTH_SESSION_REVOKED
	//    AND immediately invalidates token2!
	wReuse := doWithCookies(t, eng, http.MethodPost, "/api/auth/refresh", "", []*http.Cookie{refresh1}, nil)
	if wReuse.Code != http.StatusUnauthorized {
		t.Fatalf("replayed refresh token = %d, want 401 (%s)", wReuse.Code, wReuse.Body.String())
	}
	if getString(parseJSON(t, wReuse), "code") != "AUTH_SESSION_REVOKED" {
		t.Fatalf("expected AUTH_SESSION_REVOKED on reuse, got %s", wReuse.Body.String())
	}
	wProfRevoked := do(t, eng, http.MethodGet, "/api/profile", token2, nil)
	if wProfRevoked.Code != http.StatusUnauthorized {
		t.Fatalf("expected active JWT to be revoked after refresh theft detection, got %d", wProfRevoked.Code)
	}

	// 4. Forgot Password -> 6-digit OTP captured in dev outbox -> Reset Password -> Login with new password
	wForgot := do(t, eng, http.MethodPost, "/api/auth/forgot-password", "", map[string]string{
		"email": "student@test.com",
	})
	if wForgot.Code != http.StatusOK {
		t.Fatalf("forgot-password = %d %s", wForgot.Code, wForgot.Body.String())
	}
	outbox := srv.Mailer().RecentOutbox("student@test.com")
	if len(outbox) == 0 {
		t.Fatalf("expected OTP email in dev outbox")
	}
	otpMatch := regexp.MustCompile(`\b(\d{6})\b`).FindStringSubmatch(outbox[0].Body)
	if len(otpMatch) < 2 {
		t.Fatalf("failed to extract 6-digit OTP from email body: %q", outbox[0].Body)
	}
	otpCode := otpMatch[1]

	wReset := do(t, eng, http.MethodPost, "/api/auth/reset-password", "", map[string]string{
		"email":        "student@test.com",
		"code":         otpCode,
		"new_password": "NewSecurePassword2026!",
	})
	if wReset.Code != http.StatusOK {
		t.Fatalf("reset-password = %d %s", wReset.Code, wReset.Body.String())
	}

	// Login with new password succeeds, then Logout revokes session
	wNewLogin := do(t, eng, http.MethodPost, "/api/auth/login", "", map[string]string{
		"email": "student@test.com", "password": "NewSecurePassword2026!",
	})
	if wNewLogin.Code != http.StatusOK {
		t.Fatalf("login with new password failed: %d %s", wNewLogin.Code, wNewLogin.Body.String())
	}
	newToken := getString(parseJSON(t, wNewLogin), "token")
	wLogout := doWithCookies(t, eng, http.MethodPost, "/api/auth/logout", newToken, wNewLogin.Result().Cookies(), nil)
	if wLogout.Code != http.StatusOK {
		t.Fatalf("logout failed: %d %s", wLogout.Code, wLogout.Body.String())
	}
	wAfterLogout := do(t, eng, http.MethodGet, "/api/profile", newToken, nil)
	if wAfterLogout.Code != http.StatusUnauthorized {
		t.Fatalf("expected JWT rejected after logout, got %d", wAfterLogout.Code)
	}

	// 5. SSO providers endpoint returns clean status
	wSSO := do(t, eng, http.MethodGet, "/api/auth/sso/providers", "", nil)
	if wSSO.Code != http.StatusOK {
		t.Fatalf("sso providers = %d %s", wSSO.Code, wSSO.Body.String())
	}
}

func TestV2_PrometheusMetricsEndpoint(t *testing.T) {
	_, eng, _ := setupV2TestServer(t)

	// Trigger one API request first so HTTP counters populate
	_ = do(t, eng, http.MethodGet, "/health", "", nil)

	w := do(t, eng, http.MethodGet, "/metrics", "", nil)
	if w.Code != http.StatusOK {
		t.Fatalf("GET /metrics = %d %s", w.Code, w.Body.String())
	}
	body := w.Body.String()
	for _, metric := range []string{
		"cuni_http_requests_total",
		"cuni_db_open_connections",
		"cuni_sse_active_connections",
		"cuni_go_goroutines",
	} {
		if !strings.Contains(body, metric) {
			t.Fatalf("expected metric %q in /metrics output, got:\n%s", metric, body)
		}
	}
}
