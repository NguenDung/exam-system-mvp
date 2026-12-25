package handlers

import (
	"bytes"
	"crypto/rand"
	"encoding/csv"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/response"
	"exam-system-mvp/service"
	"exam-system-mvp/validator"

	"github.com/gin-gonic/gin"
	"github.com/xuri/excelize/v2"
	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

const (
	maxSpreadsheetBytes = 5 * 1024 * 1024 // 5 MB
	maxSpreadsheetRows  = 1000
)

// ExcelHandler powers bulk Excel/CSV import (with ?dry_run=1 validation preview),
// downloadable .xlsx templates, and formatted university .xlsx gradebook/results reports.
type ExcelHandler struct {
	db        *gorm.DB
	examSvc   service.ExamService
	classSvc  service.ClassroomService
}

func NewExcelHandler(db *gorm.DB, examSvc service.ExamService, classSvc service.ClassroomService) *ExcelHandler {
	return &ExcelHandler{
		db:       db,
		examSvc:  examSvc,
		classSvc: classSvc,
	}
}

type importRowReport struct {
	Row      int    `json:"row"`
	Status   string `json:"status"` // "created" | "valid" | "enrolled" | "skipped" | "error"
	Detail   string `json:"detail"`
	Email    string `json:"email,omitempty"`
	FullName string `json:"full_name,omitempty"`
	TempPass string `json:"temporary_password,omitempty"`
}

func readSpreadsheetRows(c *gin.Context) ([][]string, error) {
	fileHeader, err := c.FormFile("file")
	if err != nil {
		return nil, apperror.ErrInvalidPayload
	}
	if fileHeader.Size <= 0 || fileHeader.Size > maxSpreadsheetBytes {
		return nil, apperror.ErrPayloadTooLarge
	}
	ext := strings.ToLower(filepath.Ext(fileHeader.Filename))
	f, err := fileHeader.Open()
	if err != nil {
		return nil, apperror.ErrInvalidPayload
	}
	defer func() { _ = f.Close() }()

	rawBytes, err := io.ReadAll(io.LimitReader(f, maxSpreadsheetBytes+1))
	if err != nil || int64(len(rawBytes)) > maxSpreadsheetBytes {
		return nil, apperror.ErrPayloadTooLarge
	}

	switch ext {
	case ".xlsx":
		xl, err := excelize.OpenReader(bytes.NewReader(rawBytes))
		if err != nil {
			return nil, apperror.ErrInvalidPayload
		}
		defer func() { _ = xl.Close() }()
		sheets := xl.GetSheetList()
		if len(sheets) == 0 {
			return nil, apperror.ErrInvalidPayload
		}
		rows, err := xl.GetRows(sheets[0])
		if err != nil {
			return nil, apperror.ErrInvalidPayload
		}
		return rows, nil
	case ".csv", ".txt":
		// Strip UTF-8 BOM if present (common in Excel-saved CSVs).
		rawBytes = bytes.TrimPrefix(rawBytes, []byte{0xEF, 0xBB, 0xBF})
		r := csv.NewReader(bytes.NewReader(rawBytes))
		r.FieldsPerRecord = -1
		rows, err := r.ReadAll()
		if err != nil {
			return nil, apperror.ErrInvalidPayload
		}
		return rows, nil
	default:
		return nil, apperror.ErrInvalidParam.WithArgs("file (.xlsx or .csv)")
	}
}

func indexHeaders(headerRow []string) map[string]int {
	idx := make(map[string]int, len(headerRow))
	for i, h := range headerRow {
		key := strings.ToLower(strings.TrimSpace(strings.TrimPrefix(h, "\uFEFF")))
		key = strings.ReplaceAll(key, " ", "_")
		idx[key] = i
	}
	return idx
}

func cellValue(row []string, headerIdx map[string]int, aliases ...string) string {
	for _, a := range aliases {
		if pos, ok := headerIdx[a]; ok && pos < len(row) {
			if val := strings.TrimSpace(row[pos]); val != "" {
				return val
			}
		}
	}
	return ""
}

func generateSecureTempPass() string {
	const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"
	b := make([]byte, 10)
	b[0] = 'C'
	b[1] = 'u'
	b[2] = '9'
	for i := 3; i < len(b); i++ {
		n, err := rand.Int(rand.Reader, big.NewInt(int64(len(chars))))
		if err != nil {
			b[i] = chars[i%len(chars)]
		} else {
			b[i] = chars[n.Int64()]
		}
	}
	return string(b)
}

// DownloadTemplate streams a ready-to-fill styled .xlsx template for students, class_members, or questions.
func (h *ExcelHandler) DownloadTemplate(c *gin.Context) {
	tplType := strings.ToLower(strings.TrimSpace(c.Param("type")))
	f := excelize.NewFile()
	defer func() { _ = f.Close() }()

	sheet := "Template"
	f.SetSheetName("Sheet1", sheet)

	headerStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "#FFFFFF", Size: 11},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#0055B8"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})

	var headers []string
	var samples [][]any
	var filename string

	switch tplType {
	case "students":
		filename = "mau-import-sinh-vien.xlsx"
		headers = []string{"full_name", "email", "student_code", "department", "major", "cohort", "password"}
		samples = [][]any{
			{"Nguyễn Văn An", "an.nv.k68@st.cmcu.edu.vn", "SV2026101", "Khoa Công nghệ thông tin", "Công nghệ thông tin (ICT)", "K68", ""},
			{"Trần Thị Bình", "binh.tt.k68@st.cmcu.edu.vn", "SV2026102", "Khoa Trí tuệ nhân tạo & Khoa học dữ liệu", "Khoa học dữ liệu", "K68", "Cmc@2026"},
		}
	case "class_members":
		filename = "mau-import-thanh-vien-lop.xlsx"
		headers = []string{"email", "student_code", "full_name"}
		samples = [][]any{
			{"student@test.com", "SV2026001", "Nguyễn Văn An"},
			{"student2@test.com", "SV2026002", "Lê Văn Minh"},
		}
	case "questions":
		filename = "mau-import-cau-hoi.xlsx"
		headers = []string{"question_type", "prompt", "option_a", "option_b", "option_c", "option_d", "correct_option", "points", "explanation", "category", "difficulty", "group_key", "passage_text"}
		samples = [][]any{
			{"single", "Độ phức tạp tìm kiếm nhị phân trên mảng đã sắp xếp là $O(\\log n)$?", "O(log n)", "O(n)", "O(n^2)", "O(1)", "A", 1.5, "Mỗi bước chia đôi không gian tìm kiếm nên mất O(log n).", "Thuật toán", "easy", "", ""},
			{"multiple", "Chọn TẤT CẢ phương thức HTTP có tính lũy đẳng:", "GET", "PUT", "DELETE", "POST", "A,B,C", 2.0, "GET, PUT, DELETE đều lũy đẳng theo RFC 9110.", "Lập trình Web", "medium", "", ""},
			{"true_false", "PostgreSQL hỗ trợ chỉ mục B-Tree cho phân trang Keyset.", "Đúng", "Sai", "", "", "A", 1.0, "Composite B-Tree index tối ưu trực tiếp cho Keyset pagination.", "Cơ sở dữ liệu", "easy", "", ""},
			{"short_answer", "Cổng TCP mặc định của giao thức HTTPS là bao nhiêu?", "", "", "", "", "443 | TCP 443", 1.0, "HTTPS chạy trên TCP cổng 443.", "Mạng máy tính", "easy", "", ""},
			{"single", "Theo đoạn văn trên, tầng nào phụ trách định tuyến gói tin liên mạng?", "Transport (L4)", "Network (L3)", "Data Link (L2)", "Physical (L1)", "B", 1.5, "Tầng Network (IP) thực hiện định tuyến giữa các mạng.", "Mạng máy tính", "medium", "PASSAGE-OSI-1", "Đoạn văn đọc hiểu mẫu: Mô hình OSI chia truyền thông mạng thành 7 tầng độc lập. Tầng 3 (Network) định địa chỉ logic IP và chọn đường đi; Tầng 4 (Transport) đảm bảo truyền tin đầu-cuối qua TCP/UDP."},
		}
	default:
		response.FromError(c, apperror.ErrInvalidParam.WithArgs("type (students | class_members | questions)"))
		return
	}

	for colIdx, hName := range headers {
		cell, _ := excelize.CoordinatesToCellName(colIdx+1, 1)
		_ = f.SetCellValue(sheet, cell, hName)
		_ = f.SetCellStyle(sheet, cell, cell, headerStyle)
		colLetter, _ := excelize.ColumnNumberToName(colIdx + 1)
		_ = f.SetColWidth(sheet, colLetter, colLetter, 24)
	}
	for rIdx, row := range samples {
		for cIdx, val := range row {
			cell, _ := excelize.CoordinatesToCellName(cIdx+1, rIdx+2)
			_ = f.SetCellValue(sheet, cell, val)
		}
	}

	var buf bytes.Buffer
	if err := f.Write(&buf); err != nil {
		response.FromError(c, apperror.ErrInternal.Wrap(err))
		return
	}
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, filename))
	c.Data(http.StatusOK, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buf.Bytes())
}

// ImportStudents bulk-imports student accounts from .xlsx/.csv with optional ?dry_run=1 preview.
func (h *ExcelHandler) ImportStudents(c *gin.Context) {
	teacherID := c.GetUint("user_id")
	dryRun := c.Query("dry_run") == "1" || strings.EqualFold(c.Query("dry_run"), "true")

	rows, err := readSpreadsheetRows(c)
	if err != nil {
		response.FromError(c, err)
		return
	}
	if len(rows) < 2 {
		response.FromError(c, apperror.ErrInvalidPayload)
		return
	}
	if len(rows)-1 > maxSpreadsheetRows {
		response.FromError(c, apperror.ErrInvalidParam.WithArgs("file (max 1000 rows)"))
		return
	}

	hIdx := indexHeaders(rows[0])
	reports := make([]importRowReport, 0, len(rows)-1)
	seenEmails := make(map[string]struct{}, len(rows))
	var createdCount, skippedCount, errorCount, validCount int

	ctx := c.Request.Context()
	for i := 1; i < len(rows); i++ {
		row := rows[i]
		rowNum := i + 1
		fullName := cellValue(row, hIdx, "full_name", "ho_ten", "name")
		email := validator.NormalizeEmail(cellValue(row, hIdx, "email"))
		studentCode := cellValue(row, hIdx, "student_code", "ma_sv", "mssv")
		dept := cellValue(row, hIdx, "department", "khoa")
		major := cellValue(row, hIdx, "major", "nganh")
		cohort := cellValue(row, hIdx, "cohort", "khoa_hoc", "nien_khoa")
		pwd := cellValue(row, hIdx, "password", "mat_khau")

		if fullName == "" && email == "" && studentCode == "" {
			continue
		}
		if len([]rune(fullName)) < 2 || !validator.IsValidEmail(email) {
			errorCount++
			reports = append(reports, importRowReport{Row: rowNum, Status: "error", Email: email, FullName: fullName, Detail: "Thiếu họ tên (>=2 ký tự) hoặc email không hợp lệ"})
			continue
		}
		if _, dup := seenEmails[email]; dup {
			skippedCount++
			reports = append(reports, importRowReport{Row: rowNum, Status: "skipped", Email: email, FullName: fullName, Detail: "Trùng email trong cùng tệp import"})
			continue
		}
		seenEmails[email] = struct{}{}

		var existingCount int64
		_ = h.db.WithContext(ctx).Unscoped().Model(&models.User{}).Where("email = ?", email).Count(&existingCount).Error
		if existingCount > 0 {
			skippedCount++
			reports = append(reports, importRowReport{Row: rowNum, Status: "skipped", Email: email, FullName: fullName, Detail: "Email đã tồn tại trong hệ thống"})
			continue
		}
		if studentCode != "" {
			var codeCount int64
			_ = h.db.WithContext(ctx).Unscoped().Model(&models.User{}).Where("LOWER(student_code) = LOWER(?)", studentCode).Count(&codeCount).Error
			if codeCount > 0 {
				errorCount++
				reports = append(reports, importRowReport{Row: rowNum, Status: "error", Email: email, FullName: fullName, Detail: "Mã sinh viên đã được sử dụng"})
				continue
			}
		}

		if pwd == "" {
			pwd = generateSecureTempPass()
		} else if !validator.IsValidPassword(pwd) {
			errorCount++
			reports = append(reports, importRowReport{Row: rowNum, Status: "error", Email: email, FullName: fullName, Detail: "Mật khẩu phải có tối thiểu 6 ký tự"})
			continue
		}

		if dryRun {
			validCount++
			reports = append(reports, importRowReport{Row: rowNum, Status: "valid", Email: email, FullName: fullName, Detail: "Hợp lệ, sẵn sàng tạo tài khoản"})
			continue
		}

		hash, hErr := bcrypt.GenerateFromPassword([]byte(pwd), bcrypt.DefaultCost)
		if hErr != nil {
			errorCount++
			reports = append(reports, importRowReport{Row: rowNum, Status: "error", Email: email, FullName: fullName, Detail: "Lỗi mã hóa mật khẩu"})
			continue
		}
		tID := teacherID
		u := models.User{
			Email:              email,
			PasswordHash:       string(hash),
			FullName:           fullName,
			Role:               models.RoleStudent,
			StudentCode:        studentCode,
			Department:         dept,
			Major:              major,
			Cohort:             cohort,
			MustChangePassword: true,
			AuthProvider:       "local",
			TokenVersion:       1,
			CreatedByTeacherID: &tID,
		}
		if err := h.db.WithContext(ctx).Create(&u).Error; err != nil {
			errorCount++
			reports = append(reports, importRowReport{Row: rowNum, Status: "error", Email: email, FullName: fullName, Detail: "Không thể lưu tài khoản vào cơ sở dữ liệu"})
			continue
		}
		createdCount++
		reports = append(reports, importRowReport{
			Row:      rowNum,
			Status:   "created",
			Email:    email,
			FullName: fullName,
			TempPass: pwd,
			Detail:   "Tạo tài khoản thành công (yêu cầu đổi mật khẩu lần đầu)",
		})
	}

	response.OK(c, gin.H{
		"dry_run": dryRun,
		"summary": gin.H{
			"total_rows": len(reports),
			"valid":      validCount,
			"created":    createdCount,
			"skipped":    skippedCount,
			"errors":     errorCount,
		},
		"rows": reports,
	})
}

// ImportClassMembers bulk-enrolls students into a teacher-owned classroom from .xlsx/.csv.
func (h *ExcelHandler) ImportClassMembers(c *gin.Context) {
	teacherID := c.GetUint("user_id")
	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}
	dryRun := c.Query("dry_run") == "1" || strings.EqualFold(c.Query("dry_run"), "true")

	var cls models.Classroom
	if err := h.db.WithContext(c.Request.Context()).First(&cls, classID).Error; err != nil || cls.TeacherID != teacherID {
		response.FromError(c, apperror.ErrClassroomNotFound)
		return
	}

	rows, err := readSpreadsheetRows(c)
	if err != nil {
		response.FromError(c, err)
		return
	}
	if len(rows) < 2 {
		response.FromError(c, apperror.ErrInvalidPayload)
		return
	}
	if len(rows)-1 > maxSpreadsheetRows {
		response.FromError(c, apperror.ErrInvalidParam.WithArgs("file (max 1000 rows)"))
		return
	}

	hIdx := indexHeaders(rows[0])
	reports := make([]importRowReport, 0, len(rows)-1)
	var enrolledCount, skippedCount, errorCount, validCount int
	ctx := c.Request.Context()

	for i := 1; i < len(rows); i++ {
		row := rows[i]
		rowNum := i + 1
		email := validator.NormalizeEmail(cellValue(row, hIdx, "email"))
		studentCode := cellValue(row, hIdx, "student_code", "ma_sv", "mssv")
		if email == "" && studentCode == "" {
			continue
		}

		var student models.User
		var lookupErr error
		if email != "" {
			lookupErr = h.db.WithContext(ctx).Where("email = ? AND role = ?", email, models.RoleStudent).First(&student).Error
		} else {
			lookupErr = h.db.WithContext(ctx).Where("LOWER(student_code) = LOWER(?) AND role = ?", studentCode, models.RoleStudent).First(&student).Error
		}
		if lookupErr != nil {
			errorCount++
			reports = append(reports, importRowReport{Row: rowNum, Status: "error", Email: email, Detail: "Không tìm thấy tài khoản sinh viên tương ứng"})
			continue
		}

		var existing models.ClassroomMember
		mErr := h.db.WithContext(ctx).Where("classroom_id = ? AND student_id = ?", classID, student.ID).First(&existing).Error
		if mErr == nil && existing.Status == models.MemberStatusApproved {
			skippedCount++
			reports = append(reports, importRowReport{Row: rowNum, Status: "skipped", Email: student.Email, FullName: student.FullName, Detail: "Sinh viên đã thuộc lớp học phần này"})
			continue
		}

		if dryRun {
			validCount++
			reports = append(reports, importRowReport{Row: rowNum, Status: "valid", Email: student.Email, FullName: student.FullName, Detail: "Hợp lệ, sẵn sàng thêm vào lớp"})
			continue
		}

		now := time.Now()
		if mErr == nil && existing.Status == models.MemberStatusPending {
			_ = h.db.WithContext(ctx).Model(&existing).Updates(map[string]any{"status": models.MemberStatusApproved, "joined_at": now}).Error
		} else {
			_ = h.db.WithContext(ctx).Create(&models.ClassroomMember{
				ClassroomID: classID,
				StudentID:   student.ID,
				Status:      models.MemberStatusApproved,
				JoinedAt:    now,
			}).Error
		}
		enrolledCount++
		reports = append(reports, importRowReport{Row: rowNum, Status: "enrolled", Email: student.Email, FullName: student.FullName, Detail: "Đã ghi danh vào lớp"})
	}

	response.OK(c, gin.H{
		"dry_run": dryRun,
		"summary": gin.H{
			"total_rows": len(reports),
			"valid":      validCount,
			"enrolled":   enrolledCount,
			"skipped":    skippedCount,
			"errors":     errorCount,
		},
		"rows": reports,
	})
}

func parseSpreadsheetQuestions(rows [][]string) ([]dto.QuestionDTO, []dto.QuestionBankItemDTO, []importRowReport) {
	hIdx := indexHeaders(rows[0])
	examQs := make([]dto.QuestionDTO, 0, len(rows)-1)
	bankQs := make([]dto.QuestionBankItemDTO, 0, len(rows)-1)
	reports := make([]importRowReport, 0, len(rows)-1)

	for i := 1; i < len(rows); i++ {
		row := rows[i]
		rowNum := i + 1
		prompt := cellValue(row, hIdx, "prompt", "cau_hoi", "question")
		optA := cellValue(row, hIdx, "option_a", "a")
		optB := cellValue(row, hIdx, "option_b", "b")
		optC := cellValue(row, hIdx, "option_c", "c")
		optD := cellValue(row, hIdx, "option_d", "d")
		correctRaw := cellValue(row, hIdx, "correct_option", "dap_an", "answer")
		qTypeRaw := cellValue(row, hIdx, "question_type", "loai")
		pointsRaw := cellValue(row, hIdx, "points", "diem")
		explanation := cellValue(row, hIdx, "explanation", "giai_thich")
		category := cellValue(row, hIdx, "category", "chu_de")
		diffRaw := strings.ToLower(cellValue(row, hIdx, "difficulty", "do_kho"))
		groupKey := cellValue(row, hIdx, "group_key", "ma_nhom")
		passageText := cellValue(row, hIdx, "passage_text", "doan_van", "passage")

		if prompt == "" && optA == "" && correctRaw == "" {
			continue
		}
		qType, okType := models.NormalizeQuestionType(qTypeRaw)
		if !okType {
			reports = append(reports, importRowReport{Row: rowNum, Status: "error", Detail: "Loại câu hỏi không hợp lệ (single | multiple | true_false | short_answer)"})
			continue
		}
		switch qType {
		case models.QuestionTypeTrueFalse:
			if optA == "" {
				optA = "Đúng"
			}
			if optB == "" {
				optB = "Sai"
			}
			optC, optD = "", ""
		case models.QuestionTypeShortAnswer:
			optA, optB, optC, optD = "", "", "", ""
		default:
			if optA == "" || optB == "" || optC == "" || optD == "" {
				reports = append(reports, importRowReport{Row: rowNum, Status: "error", Detail: "Thiếu nội dung đáp án A/B/C/D"})
				continue
			}
		}
		canonCorrect, okCorrect := models.NormalizeAnswerInput(qType, correctRaw)
		if !okCorrect {
			reports = append(reports, importRowReport{Row: rowNum, Status: "error", Detail: "Đáp án đúng không hợp lệ theo loại câu hỏi"})
			continue
		}
		pts := 1.0
		if pointsRaw != "" {
			if parsed, err := strconv.ParseFloat(strings.ReplaceAll(pointsRaw, ",", "."), 64); err == nil && parsed > 0 && parsed <= 100 {
				pts = parsed
			}
		}
		if diffRaw != models.DifficultyEasy && diffRaw != models.DifficultyHard {
			diffRaw = models.DifficultyMedium
		}

		examQs = append(examQs, dto.QuestionDTO{
			Difficulty:    diffRaw,
			QuestionType:  qType,
			GroupKey:      groupKey,
			PassageText:   passageText,
			Prompt:        prompt,
			OptionA:       optA,
			OptionB:       optB,
			OptionC:       optC,
			OptionD:       optD,
			CorrectOption: canonCorrect,
			Points:        pts,
			Explanation:   explanation,
		})
		bankQs = append(bankQs, dto.QuestionBankItemDTO{
			Category:      category,
			Difficulty:    diffRaw,
			QuestionType:  qType,
			GroupKey:      groupKey,
			PassageText:   passageText,
			Prompt:        prompt,
			OptionA:       optA,
			OptionB:       optB,
			OptionC:       optC,
			OptionD:       optD,
			CorrectOption: canonCorrect,
			Points:        pts,
			Explanation:   explanation,
		})
		reports = append(reports, importRowReport{Row: rowNum, Status: "valid", Detail: "Câu hỏi hợp lệ"})
	}
	return examQs, bankQs, reports
}

// ImportExamQuestions imports questions from .xlsx/.csv into a draft exam (supports ?dry_run=1).
func (h *ExcelHandler) ImportExamQuestions(c *gin.Context) {
	teacherID := c.GetUint("user_id")
	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}
	dryRun := c.Query("dry_run") == "1" || strings.EqualFold(c.Query("dry_run"), "true")

	rows, err := readSpreadsheetRows(c)
	if err != nil {
		response.FromError(c, err)
		return
	}
	if len(rows) < 2 {
		response.FromError(c, apperror.ErrInvalidPayload)
		return
	}

	examQs, _, reports := parseSpreadsheetQuestions(rows)
	errCount := 0
	for _, r := range reports {
		if r.Status == "error" {
			errCount++
		}
	}

	if dryRun || len(examQs) == 0 {
		response.OK(c, gin.H{
			"dry_run": dryRun,
			"summary": gin.H{
				"total_rows": len(reports),
				"valid":      len(examQs),
				"created":    0,
				"errors":     errCount,
			},
			"rows": reports,
		})
		return
	}

	created, err := h.examSvc.AddQuestions(c.Request.Context(), teacherID, examID, examQs)
	if err != nil {
		response.FromError(c, err)
		return
	}
	response.Created(c, gin.H{
		"dry_run": false,
		"summary": gin.H{
			"total_rows": len(reports),
			"valid":      len(examQs),
			"created":    len(created),
			"errors":     errCount,
		},
		"questions": created,
		"rows":      reports,
	})
}

// ImportQuestionBank imports questions from .xlsx/.csv directly into the teacher's Question Bank.
func (h *ExcelHandler) ImportQuestionBank(c *gin.Context) {
	teacherID := c.GetUint("user_id")
	dryRun := c.Query("dry_run") == "1" || strings.EqualFold(c.Query("dry_run"), "true")

	rows, err := readSpreadsheetRows(c)
	if err != nil {
		response.FromError(c, err)
		return
	}
	if len(rows) < 2 {
		response.FromError(c, apperror.ErrInvalidPayload)
		return
	}

	_, bankQs, reports := parseSpreadsheetQuestions(rows)
	errCount := 0
	for _, r := range reports {
		if r.Status == "error" {
			errCount++
		}
	}

	if dryRun || len(bankQs) == 0 {
		response.OK(c, gin.H{
			"dry_run": dryRun,
			"summary": gin.H{
				"total_rows": len(reports),
				"valid":      len(bankQs),
				"created":    0,
				"errors":     errCount,
			},
			"rows": reports,
		})
		return
	}

	created, err := h.examSvc.BulkCreateQuestionBankItems(c.Request.Context(), teacherID, bankQs)
	if err != nil {
		response.FromError(c, err)
		return
	}
	response.Created(c, gin.H{
		"dry_run": false,
		"summary": gin.H{
			"total_rows": len(reports),
			"valid":      len(bankQs),
			"created":    len(created),
			"errors":     errCount,
		},
		"items": created,
		"rows":  reports,
	})
}

// ExportClassGradebookXLSX generates a styled university-formatted Excel (.xlsx) class gradebook report.
func (h *ExcelHandler) ExportClassGradebookXLSX(c *gin.Context) {
	teacherID := c.GetUint("user_id")
	classID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}
	gb, err := h.classSvc.GetClassGradebook(c.Request.Context(), teacherID, classID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	f := excelize.NewFile()
	defer func() { _ = f.Close() }()
	sheet := "So_Diem_Lop"
	f.SetSheetName("Sheet1", sheet)

	titleStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Size: 14, Color: "#0A2540"},
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center"},
	})
	subStyle, _ := f.NewStyle(&excelize.Style{
		Font: &excelize.Font{Size: 10, Color: "#475569"},
	})
	hdrStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Size: 10, Color: "#FFFFFF"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#0055B8"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true},
		Border: []excelize.Border{
			{Type: "left", Color: "#CBD5E1", Style: 1},
			{Type: "right", Color: "#CBD5E1", Style: 1},
			{Type: "top", Color: "#CBD5E1", Style: 1},
			{Type: "bottom", Color: "#CBD5E1", Style: 1},
		},
	})
	cellStyle, _ := f.NewStyle(&excelize.Style{
		Border: []excelize.Border{
			{Type: "left", Color: "#E2E8F0", Style: 1},
			{Type: "right", Color: "#E2E8F0", Style: 1},
			{Type: "top", Color: "#E2E8F0", Style: 1},
			{Type: "bottom", Color: "#E2E8F0", Style: 1},
		},
		Alignment: &excelize.Alignment{Vertical: "center"},
	})

	_ = f.SetCellValue(sheet, "A1", "TRƯỜNG ĐẠI HỌC CMC — SỔ ĐIỂM TỔNG HỢP LỚP HỌC PHẦN")
	_ = f.SetCellStyle(sheet, "A1", "A1", titleStyle)
	_ = f.SetCellValue(sheet, "A2", fmt.Sprintf("Lớp: %s (%s) | Tổng SV: %d | Số bài thi: %d | Ngày xuất: %s",
		gb.ClassName, gb.ClassCode, gb.Summary.TotalStudents, gb.Summary.TotalExams, time.Now().Format("02/01/2006 15:04")))
	_ = f.SetCellStyle(sheet, "A2", "A2", subStyle)

	headers := []string{"STT", "Mã SV", "Họ và tên", "Email"}
	for _, ex := range gb.Exams {
		headers = append(headers, fmt.Sprintf("%s\n(%.1fđ)", ex.ExamCode, ex.MaxPoints))
	}
	headers = append(headers, "Điểm TB (Hệ 10)", "Xếp loại")

	headerRow := 4
	for idx, hName := range headers {
		cell, _ := excelize.CoordinatesToCellName(idx+1, headerRow)
		_ = f.SetCellValue(sheet, cell, hName)
		_ = f.SetCellStyle(sheet, cell, cell, hdrStyle)
		col, _ := excelize.ColumnNumberToName(idx + 1)
		width := 16.0
		if idx == 0 {
			width = 6
		} else if idx == 2 || idx == 3 {
			width = 26
		}
		_ = f.SetColWidth(sheet, col, col, width)
	}
	_ = f.SetRowHeight(sheet, headerRow, 30)

	for rIdx, st := range gb.Students {
		rowNum := headerRow + 1 + rIdx
		vals := []any{rIdx + 1, st.StudentCode, st.FullName, st.Email}
		for _, ex := range gb.Exams {
			entry, ok := st.ExamScores[ex.ID]
			if ok && entry.Score != nil {
				vals = append(vals, *entry.Score)
			} else {
				vals = append(vals, "-")
			}
		}
		vals = append(vals, st.AverageScore, st.AcademicRank)
		for cIdx, v := range vals {
			cell, _ := excelize.CoordinatesToCellName(cIdx+1, rowNum)
			_ = f.SetCellValue(sheet, cell, v)
			_ = f.SetCellStyle(sheet, cell, cell, cellStyle)
		}
	}

	sigRow := headerRow + len(gb.Students) + 3
	_ = f.SetCellValue(sheet, fmt.Sprintf("A%d", sigRow), fmt.Sprintf("Thống kê lớp: Trung bình = %.2f | Cao nhất = %.2f | Thấp nhất = %.2f | Cảnh báo (<4.0) = %d SV",
		gb.Summary.ClassAverage, gb.Summary.HighestAverage, gb.Summary.LowestAverage, gb.Summary.AtRiskCount))
	_ = f.SetCellValue(sheet, fmt.Sprintf("B%d", sigRow+2), "GIẢNG VIÊN PHỤ TRÁCH")
	_ = f.SetCellValue(sheet, fmt.Sprintf("D%d", sigRow+2), "PHÒNG KHẢO THÍ & ĐẢM BẢO CHẤT LƯỢNG")

	var buf bytes.Buffer
	if err := f.Write(&buf); err != nil {
		response.FromError(c, apperror.ErrInternal.Wrap(err))
		return
	}
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="so-diem-%s.xlsx"`, gb.ClassCode))
	c.Data(http.StatusOK, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buf.Bytes())
}

// ExportExamResultsXLSX generates a 2-sheet styled university Excel report (Scoreboard + Item Analysis).
func (h *ExcelHandler) ExportExamResultsXLSX(c *gin.Context) {
	teacherID := c.GetUint("user_id")
	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}
	res, err := h.examSvc.GetResults(c.Request.Context(), teacherID, examID)
	if err != nil {
		response.FromError(c, err)
		return
	}

	f := excelize.NewFile()
	defer func() { _ = f.Close() }()
	sheet1 := "Bang_Diem"
	sheet2 := "Phan_Tich_Cau_Hoi"
	f.SetSheetName("Sheet1", sheet1)
	_, _ = f.NewSheet(sheet2)

	hdrStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Size: 10, Color: "#FFFFFF"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#0A2540"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})

	_ = f.SetCellValue(sheet1, "A1", fmt.Sprintf("TRƯỜNG ĐẠI HỌC CMC — BẢNG ĐIỂM ĐỀ THI %s", res.Exam.ExamCode))
	_ = f.SetCellValue(sheet1, "A2", fmt.Sprintf("Tên đề: %s | Tổng điểm: %.2f | TB: %.2f | Cao nhất: %.2f | Thấp nhất: %.2f",
		res.Exam.Title, res.TotalPoints, res.Statistics.AvgScore, res.Statistics.MaxScore, res.Statistics.MinScore))

	h1 := []string{"STT", "Mã SV", "Họ và tên", "Email", "Trạng thái", "Điểm", "Số câu đúng", "Số câu sai", "Vi phạm", "Ghi chú"}
	for i, name := range h1 {
		cell, _ := excelize.CoordinatesToCellName(i+1, 4)
		_ = f.SetCellValue(sheet1, cell, name)
		_ = f.SetCellStyle(sheet1, cell, cell, hdrStyle)
		col, _ := excelize.ColumnNumberToName(i + 1)
		_ = f.SetColWidth(sheet1, col, col, 18)
	}
	for rIdx, item := range res.Results {
		row := 5 + rIdx
		vals := []any{rIdx + 1, item.StudentCode, item.FullName, item.Email, item.Status, item.Score, item.CorrectCount, item.WrongCount, item.ViolationCount, item.TeacherNote}
		for cIdx, v := range vals {
			cell, _ := excelize.CoordinatesToCellName(cIdx+1, row)
			_ = f.SetCellValue(sheet1, cell, v)
		}
	}

	h2 := []string{"Câu số", "Loại câu", "Nội dung câu hỏi", "Đáp án đúng", "Điểm", "Lượt trả lời", "Đúng", "Sai", "Bỏ trống", "Tỷ lệ đúng (%)"}
	for i, name := range h2 {
		cell, _ := excelize.CoordinatesToCellName(i+1, 1)
		_ = f.SetCellValue(sheet2, cell, name)
		_ = f.SetCellStyle(sheet2, cell, cell, hdrStyle)
		col, _ := excelize.ColumnNumberToName(i + 1)
		_ = f.SetColWidth(sheet2, col, col, 20)
	}
	for rIdx, qa := range res.QuestionAnalytics {
		row := 2 + rIdx
		vals := []any{qa.SortOrder, qa.QuestionType, qa.Prompt, qa.CorrectOption, qa.Points, qa.TotalAttempts, qa.CorrectCount, qa.WrongCount, qa.UnansweredCount, qa.CorrectRate}
		for cIdx, v := range vals {
			cell, _ := excelize.CoordinatesToCellName(cIdx+1, row)
			_ = f.SetCellValue(sheet2, cell, v)
		}
	}

	var buf bytes.Buffer
	if err := f.Write(&buf); err != nil {
		response.FromError(c, apperror.ErrInternal.Wrap(err))
		return
	}
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="ket-qua-%s.xlsx"`, res.Exam.ExamCode))
	c.Data(http.StatusOK, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buf.Bytes())
}
