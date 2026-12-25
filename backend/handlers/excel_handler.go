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

func classifyScore10Vi(score, maxPoints float64) (float64, string) {
	denom := maxPoints
	if denom <= 0 {
		denom = 10
	}
	s10 := (score / denom) * 10
	if s10 < 0 {
		s10 = 0
	}
	if s10 > 10 {
		s10 = 10
	}
	s10 = float64(int(s10*100+0.5)) / 100
	switch {
	case s10 >= 8.5:
		return s10, "Xuất sắc (A)"
	case s10 >= 7.0:
		return s10, "Giỏi (B)"
	case s10 >= 5.5:
		return s10, "Khá (C)"
	case s10 >= 4.0:
		return s10, "Trung bình (D)"
	default:
		return s10, "Chưa đạt (F)"
	}
}

func questionTypeLabelVi(qType string) string {
	switch models.SafeQuestionType(qType) {
	case models.QuestionTypeMultiple:
		return "Nhiều đáp án"
	case models.QuestionTypeTrueFalse:
		return "Đúng / Sai"
	case models.QuestionTypeShortAnswer:
		return "Trả lời ngắn"
	default:
		return "1 đáp án"
	}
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

	var teacher models.User
	_ = h.db.WithContext(c.Request.Context()).Select("full_name, department").First(&teacher, teacherID).Error

	f := excelize.NewFile()
	defer func() { _ = f.Close() }()
	sheet := "So_Diem_Lop"
	f.SetSheetName("Sheet1", sheet)

	thinBorders := []excelize.Border{
		{Type: "left", Color: "#CBD5E1", Style: 1},
		{Type: "right", Color: "#CBD5E1", Style: 1},
		{Type: "top", Color: "#CBD5E1", Style: 1},
		{Type: "bottom", Color: "#CBD5E1", Style: 1},
	}

	titleStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Size: 14, Color: "#0A2540"},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	subStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Italic: true, Size: 10, Color: "#334155"},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true},
	})
	hdrStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Size: 10, Color: "#FFFFFF"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#0055B8"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true},
		Border:    thinBorders,
	})
	cellLeft, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center", WrapText: true},
	})
	cellLeftAlt, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#F8FAFC"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center", WrapText: true},
	})
	cellCenter, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	cellCenterAlt, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#F8FAFC"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	numStyle, _ := f.NewStyle(&excelize.Style{
		Border:       thinBorders,
		NumFmt:       2, // 0.00
		Alignment:    &excelize.Alignment{Horizontal: "right", Vertical: "center"},
	})
	numStyleAlt, _ := f.NewStyle(&excelize.Style{
		Border:       thinBorders,
		Fill:         excelize.Fill{Type: "pattern", Color: []string{"#F8FAFC"}, Pattern: 1},
		NumFmt:       2, // 0.00
		Alignment:    &excelize.Alignment{Horizontal: "right", Vertical: "center"},
	})
	warnStyle, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Font:      &excelize.Font{Bold: true, Color: "#B91C1C"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#FEF2F2"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	warnNumStyle, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Font:      &excelize.Font{Bold: true, Color: "#B91C1C"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#FEF2F2"}, Pattern: 1},
		NumFmt:    2,
		Alignment: &excelize.Alignment{Horizontal: "right", Vertical: "center"},
	})
	summaryStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Size: 10, Color: "#0F172A"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#EFF6FF"}, Pattern: 1},
		Border:    thinBorders,
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center", WrapText: true},
	})
	sigStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Size: 10, Color: "#0F172A"},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})

	headers := []string{"STT", "Mã SV", "Họ và tên", "Email"}
	for _, ex := range gb.Exams {
		headers = append(headers, fmt.Sprintf("%s\n(Tối đa %.1fđ)", ex.ExamCode, ex.MaxPoints))
	}
	headers = append(headers, "Hoàn thành", "Điểm TB (Hệ 10)", "Xếp loại")
	lastCol, _ := excelize.ColumnNumberToName(len(headers))

	_ = f.MergeCell(sheet, "A1", lastCol+"1")
	_ = f.SetCellValue(sheet, "A1", "TRƯỜNG ĐẠI HỌC CMC — SỔ ĐIỂM TỔNG HỢP LỚP HỌC PHẦN")
	_ = f.SetCellStyle(sheet, "A1", lastCol+"1", titleStyle)
	_ = f.SetRowHeight(sheet, 1, 28)

	_ = f.MergeCell(sheet, "A2", lastCol+"2")
	metaLine := fmt.Sprintf("Lớp học phần: %s (%s)  |  Giảng viên: %s", gb.ClassName, gb.ClassCode, teacher.FullName)
	if strings.TrimSpace(teacher.Department) != "" {
		metaLine += fmt.Sprintf(" (%s)", teacher.Department)
	}
	_ = f.SetCellValue(sheet, "A2", metaLine)
	_ = f.SetCellStyle(sheet, "A2", lastCol+"2", subStyle)
	_ = f.SetRowHeight(sheet, 2, 20)

	_ = f.MergeCell(sheet, "A3", lastCol+"3")
	_ = f.SetCellValue(sheet, "A3", fmt.Sprintf("Sĩ số: %d SV  |  Số bài kiểm tra: %d  |  TB lớp: %.2f  |  Cao nhất: %.2f  |  Thấp nhất: %.2f  |  Cảnh báo (<4.0): %d SV  |  Xuất lúc: %s",
		gb.Summary.TotalStudents, gb.Summary.TotalExams, gb.Summary.ClassAverage, gb.Summary.HighestAverage, gb.Summary.LowestAverage, gb.Summary.AtRiskCount, time.Now().Format("02/01/2006 15:04")))
	_ = f.SetCellStyle(sheet, "A3", lastCol+"3", subStyle)
	_ = f.SetRowHeight(sheet, 3, 20)

	headerRow := 5
	for idx, hName := range headers {
		cell, _ := excelize.CoordinatesToCellName(idx+1, headerRow)
		_ = f.SetCellValue(sheet, cell, hName)
		_ = f.SetCellStyle(sheet, cell, cell, hdrStyle)
		col, _ := excelize.ColumnNumberToName(idx + 1)
		width := 15.0
		switch {
		case idx == 0:
			width = 6
		case idx == 1:
			width = 14
		case idx == 2:
			width = 25
		case idx == 3:
			width = 28
		case idx == len(headers)-3:
			width = 13
		case idx == len(headers)-2:
			width = 16
		case idx == len(headers)-1:
			width = 16
		}
		_ = f.SetColWidth(sheet, col, col, width)
	}
	_ = f.SetRowHeight(sheet, headerRow, 32)
	_ = f.SetPanes(sheet, &excelize.Panes{Freeze: true, Split: false, XSplit: 0, YSplit: headerRow, TopLeftCell: fmt.Sprintf("A%d", headerRow+1), ActivePane: "bottomLeft"})

	for rIdx, st := range gb.Students {
		rowNum := headerRow + 1 + rIdx
		isAlt := rIdx%2 == 1
		isAtRisk := st.CompletedCount > 0 && st.AverageScore < 4.0

		cLeft, cCenter, cNum := cellLeft, cellCenter, numStyle
		if isAlt {
			cLeft, cCenter, cNum = cellLeftAlt, cellCenterAlt, numStyleAlt
		}

		_ = f.SetCellValue(sheet, fmt.Sprintf("A%d", rowNum), rIdx+1)
		_ = f.SetCellStyle(sheet, fmt.Sprintf("A%d", rowNum), fmt.Sprintf("A%d", rowNum), cCenter)

		codeStr := st.StudentCode
		if strings.TrimSpace(codeStr) == "" {
			codeStr = "—"
		}
		_ = f.SetCellValue(sheet, fmt.Sprintf("B%d", rowNum), codeStr)
		_ = f.SetCellStyle(sheet, fmt.Sprintf("B%d", rowNum), fmt.Sprintf("B%d", rowNum), cCenter)

		_ = f.SetCellValue(sheet, fmt.Sprintf("C%d", rowNum), st.FullName)
		_ = f.SetCellStyle(sheet, fmt.Sprintf("C%d", rowNum), fmt.Sprintf("C%d", rowNum), cLeft)

		_ = f.SetCellValue(sheet, fmt.Sprintf("D%d", rowNum), st.Email)
		_ = f.SetCellStyle(sheet, fmt.Sprintf("D%d", rowNum), fmt.Sprintf("D%d", rowNum), cLeft)

		for eIdx, ex := range gb.Exams {
			cell, _ := excelize.CoordinatesToCellName(5+eIdx, rowNum)
			entry, ok := st.ExamScores[ex.ID]
			if ok && entry.Status == "completed" && entry.Score != nil {
				_ = f.SetCellValue(sheet, cell, *entry.Score)
				_ = f.SetCellStyle(sheet, cell, cell, cNum)
			} else if ok && entry.Status == "in_progress" {
				_ = f.SetCellValue(sheet, cell, "Đang thi")
				_ = f.SetCellStyle(sheet, cell, cell, cCenter)
			} else {
				_ = f.SetCellValue(sheet, cell, "Chưa thi")
				_ = f.SetCellStyle(sheet, cell, cell, cCenter)
			}
		}

		doneColIdx := 5 + len(gb.Exams)
		doneCell, _ := excelize.CoordinatesToCellName(doneColIdx, rowNum)
		_ = f.SetCellValue(sheet, doneCell, fmt.Sprintf("%d/%d", st.CompletedCount, len(gb.Exams)))
		_ = f.SetCellStyle(sheet, doneCell, doneCell, cCenter)

		avgCell, _ := excelize.CoordinatesToCellName(doneColIdx+1, rowNum)
		if st.CompletedCount > 0 {
			_ = f.SetCellValue(sheet, avgCell, st.AverageScore)
			if isAtRisk {
				_ = f.SetCellStyle(sheet, avgCell, avgCell, warnNumStyle)
			} else {
				_ = f.SetCellStyle(sheet, avgCell, avgCell, cNum)
			}
		} else {
			_ = f.SetCellValue(sheet, avgCell, "—")
			_ = f.SetCellStyle(sheet, avgCell, avgCell, cCenter)
		}

		rankCell, _ := excelize.CoordinatesToCellName(doneColIdx+2, rowNum)
		rankVal := st.AcademicRank
		if strings.TrimSpace(rankVal) == "" {
			rankVal = "Chưa xếp loại"
		}
		_ = f.SetCellValue(sheet, rankCell, rankVal)
		if isAtRisk {
			_ = f.SetCellStyle(sheet, rankCell, rankCell, warnStyle)
		} else {
			_ = f.SetCellStyle(sheet, rankCell, rankCell, cCenter)
		}
		_ = f.SetRowHeight(sheet, rowNum, 22)
	}

	sigRow := headerRow + len(gb.Students) + 2
	_ = f.MergeCell(sheet, fmt.Sprintf("A%d", sigRow), fmt.Sprintf("%s%d", lastCol, sigRow))
	_ = f.SetCellValue(sheet, fmt.Sprintf("A%d", sigRow), fmt.Sprintf("TỔNG KẾT LỚP %s: Sĩ số %d SV  |  Điểm TB chung = %.2f  |  Cao nhất = %.2f  |  Thấp nhất = %.2f  |  Nguy cơ thi lại (<4.0) = %d SV",
		gb.ClassCode, gb.Summary.TotalStudents, gb.Summary.ClassAverage, gb.Summary.HighestAverage, gb.Summary.LowestAverage, gb.Summary.AtRiskCount))
	_ = f.SetCellStyle(sheet, fmt.Sprintf("A%d", sigRow), fmt.Sprintf("%s%d", lastCol, sigRow), summaryStyle)
	_ = f.SetRowHeight(sheet, sigRow, 24)

	midColIdx := len(headers) / 2
	if midColIdx < 2 {
		midColIdx = 2
	}
	midCol, _ := excelize.ColumnNumberToName(midColIdx)
	nextMidCol, _ := excelize.ColumnNumberToName(midColIdx + 1)

	_ = f.MergeCell(sheet, fmt.Sprintf("A%d", sigRow+2), fmt.Sprintf("%s%d", midCol, sigRow+2))
	_ = f.SetCellValue(sheet, fmt.Sprintf("A%d", sigRow+2), "XÁC NHẬN KHOA / PHÒNG KHẢO THÍ")
	_ = f.SetCellStyle(sheet, fmt.Sprintf("A%d", sigRow+2), fmt.Sprintf("%s%d", midCol, sigRow+2), sigStyle)

	_ = f.MergeCell(sheet, fmt.Sprintf("%s%d", nextMidCol, sigRow+2), fmt.Sprintf("%s%d", lastCol, sigRow+2))
	_ = f.SetCellValue(sheet, fmt.Sprintf("%s%d", nextMidCol, sigRow+2), "GIẢNG VIÊN PHỤ TRÁCH")
	_ = f.SetCellStyle(sheet, fmt.Sprintf("%s%d", nextMidCol, sigRow+2), fmt.Sprintf("%s%d", lastCol, sigRow+2), sigStyle)

	if strings.TrimSpace(teacher.FullName) != "" {
		_ = f.MergeCell(sheet, fmt.Sprintf("%s%d", nextMidCol, sigRow+6), fmt.Sprintf("%s%d", lastCol, sigRow+6))
		_ = f.SetCellValue(sheet, fmt.Sprintf("%s%d", nextMidCol, sigRow+6), teacher.FullName)
		_ = f.SetCellStyle(sheet, fmt.Sprintf("%s%d", nextMidCol, sigRow+6), fmt.Sprintf("%s%d", lastCol, sigRow+6), sigStyle)
	}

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

	var teacher models.User
	_ = h.db.WithContext(c.Request.Context()).Select("full_name, department").First(&teacher, teacherID).Error

	f := excelize.NewFile()
	defer func() { _ = f.Close() }()
	sheet1 := "Bang_Diem"
	sheet2 := "Phan_Tich_Cau_Hoi"
	f.SetSheetName("Sheet1", sheet1)
	_, _ = f.NewSheet(sheet2)

	thinBorders := []excelize.Border{
		{Type: "left", Color: "#CBD5E1", Style: 1},
		{Type: "right", Color: "#CBD5E1", Style: 1},
		{Type: "top", Color: "#CBD5E1", Style: 1},
		{Type: "bottom", Color: "#CBD5E1", Style: 1},
	}

	titleStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Size: 14, Color: "#0A2540"},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	subStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Italic: true, Size: 10, Color: "#334155"},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true},
	})
	hdrStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Size: 10, Color: "#FFFFFF"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#0055B8"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true},
		Border:    thinBorders,
	})
	cellLeft, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center", WrapText: true},
	})
	cellLeftAlt, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#F8FAFC"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center", WrapText: true},
	})
	cellCenter, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true},
	})
	cellCenterAlt, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#F8FAFC"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true},
	})
	numStyle, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		NumFmt:    2,
		Alignment: &excelize.Alignment{Horizontal: "right", Vertical: "center"},
	})
	numStyleAlt, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#F8FAFC"}, Pattern: 1},
		NumFmt:    2,
		Alignment: &excelize.Alignment{Horizontal: "right", Vertical: "center"},
	})
	warnStyle, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Font:      &excelize.Font{Bold: true, Color: "#B91C1C"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#FEF2F2"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})
	summaryStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Size: 10, Color: "#0F172A"},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#EFF6FF"}, Pattern: 1},
		Border:    thinBorders,
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "center", WrapText: true},
	})
	sigStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Size: 10, Color: "#0F172A"},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center"},
	})

	// Count completed & passed for header summary
	completedCnt := 0
	passedCnt := 0
	maxPts := res.TotalPoints
	if maxPts <= 0 {
		maxPts = 10
	}
	for _, r := range res.Results {
		if r.Status == "completed" {
			completedCnt++
			if s10, _ := classifyScore10Vi(r.Score, maxPts); s10 >= 4.0 {
				passedCnt++
			}
		}
	}
	passRate := 0.0
	if completedCnt > 0 {
		passRate = float64(passedCnt) / float64(completedCnt) * 100
	}

	// ---- Sheet 1: Bang_Diem (14 columns: A..N) ----
	_ = f.MergeCell(sheet1, "A1", "N1")
	_ = f.SetCellValue(sheet1, "A1", fmt.Sprintf("TRƯỜNG ĐẠI HỌC CMC — BIÊN BẢN TỔNG HỢP KẾT QUẢ THI (%s)", res.Exam.ExamCode))
	_ = f.SetCellStyle(sheet1, "A1", "N1", titleStyle)
	_ = f.SetRowHeight(sheet1, 1, 28)

	_ = f.MergeCell(sheet1, "A2", "N2")
	_ = f.SetCellValue(sheet1, "A2", fmt.Sprintf("Đề thi: %s  |  Giảng viên: %s  |  Thời lượng: %d phút  |  Thang điểm: %.2fđ",
		res.Exam.Title, teacher.FullName, res.Exam.Duration, maxPts))
	_ = f.SetCellStyle(sheet1, "A2", "N2", subStyle)
	_ = f.SetRowHeight(sheet1, 2, 20)

	_ = f.MergeCell(sheet1, "A3", "N3")
	_ = f.SetCellValue(sheet1, "A3", fmt.Sprintf("Khung giờ: %s → %s  |  Tổng lượt: %d (Đã nộp: %d)  |  TB: %.2f  |  Cao nhất: %.2f  |  Thấp nhất: %.2f  |  Đạt (≥4.0/10): %.1f%%  |  Xuất lúc: %s",
		res.Exam.StartTime.Format("02/01/2006 15:04"), res.Exam.EndTime.Format("02/01/2006 15:04"),
		len(res.Results), completedCnt, res.Statistics.AvgScore, res.Statistics.MaxScore, res.Statistics.MinScore, passRate, time.Now().Format("02/01/2006 15:04")))
	_ = f.SetCellStyle(sheet1, "A3", "N3", subStyle)
	_ = f.SetRowHeight(sheet1, 3, 20)

	h1 := []string{
		"STT", "Mã SV", "Họ và tên", "Email", "Trạng thái",
		"Đúng", "Sai", "Điểm gốc", "Quy đổi (Hệ 10)", "Xếp loại",
		"Vi phạm", "Gia hạn (+p)", "Thời gian nộp", "Ghi chú",
	}
	w1 := []float64{6, 14, 25, 28, 13, 8, 8, 11, 15, 16, 10, 12, 19, 28}
	for i, name := range h1 {
		cell, _ := excelize.CoordinatesToCellName(i+1, 5)
		_ = f.SetCellValue(sheet1, cell, name)
		_ = f.SetCellStyle(sheet1, cell, cell, hdrStyle)
		col, _ := excelize.ColumnNumberToName(i + 1)
		_ = f.SetColWidth(sheet1, col, col, w1[i])
	}
	_ = f.SetRowHeight(sheet1, 5, 30)
	_ = f.SetPanes(sheet1, &excelize.Panes{Freeze: true, Split: false, XSplit: 0, YSplit: 5, TopLeftCell: "A6", ActivePane: "bottomLeft"})

	for rIdx, item := range res.Results {
		row := 6 + rIdx
		isAlt := rIdx%2 == 1
		cLeft, cCenter, cNum := cellLeft, cellCenter, numStyle
		if isAlt {
			cLeft, cCenter, cNum = cellLeftAlt, cellCenterAlt, numStyleAlt
		}

		isDone := item.Status == "completed"
		statusLabel := "Đang làm"
		if isDone {
			statusLabel = "Đã nộp"
		}
		submittedStr := "—"
		if item.SubmittedAt != nil {
			submittedStr = item.SubmittedAt.Format("02/01/2006 15:04:05")
		}
		codeStr := item.StudentCode
		if strings.TrimSpace(codeStr) == "" {
			codeStr = "—"
		}
		s10, rankStr := classifyScore10Vi(item.Score, maxPts)
		if !isDone {
			rankStr = "—"
		}

		_ = f.SetCellValue(sheet1, fmt.Sprintf("A%d", row), rIdx+1)
		_ = f.SetCellStyle(sheet1, fmt.Sprintf("A%d", row), fmt.Sprintf("A%d", row), cCenter)

		_ = f.SetCellValue(sheet1, fmt.Sprintf("B%d", row), codeStr)
		_ = f.SetCellStyle(sheet1, fmt.Sprintf("B%d", row), fmt.Sprintf("B%d", row), cCenter)

		_ = f.SetCellValue(sheet1, fmt.Sprintf("C%d", row), item.FullName)
		_ = f.SetCellStyle(sheet1, fmt.Sprintf("C%d", row), fmt.Sprintf("C%d", row), cLeft)

		_ = f.SetCellValue(sheet1, fmt.Sprintf("D%d", row), item.Email)
		_ = f.SetCellStyle(sheet1, fmt.Sprintf("D%d", row), fmt.Sprintf("D%d", row), cLeft)

		_ = f.SetCellValue(sheet1, fmt.Sprintf("E%d", row), statusLabel)
		_ = f.SetCellStyle(sheet1, fmt.Sprintf("E%d", row), fmt.Sprintf("E%d", row), cCenter)

		_ = f.SetCellValue(sheet1, fmt.Sprintf("F%d", row), item.CorrectCount)
		_ = f.SetCellStyle(sheet1, fmt.Sprintf("F%d", row), fmt.Sprintf("F%d", row), cCenter)

		_ = f.SetCellValue(sheet1, fmt.Sprintf("G%d", row), item.WrongCount)
		_ = f.SetCellStyle(sheet1, fmt.Sprintf("G%d", row), fmt.Sprintf("G%d", row), cCenter)

		if isDone {
			_ = f.SetCellValue(sheet1, fmt.Sprintf("H%d", row), item.Score)
			_ = f.SetCellStyle(sheet1, fmt.Sprintf("H%d", row), fmt.Sprintf("H%d", row), cNum)
			_ = f.SetCellValue(sheet1, fmt.Sprintf("I%d", row), s10)
			_ = f.SetCellStyle(sheet1, fmt.Sprintf("I%d", row), fmt.Sprintf("I%d", row), cNum)
		} else {
			_ = f.SetCellValue(sheet1, fmt.Sprintf("H%d", row), "—")
			_ = f.SetCellStyle(sheet1, fmt.Sprintf("H%d", row), fmt.Sprintf("H%d", row), cCenter)
			_ = f.SetCellValue(sheet1, fmt.Sprintf("I%d", row), "—")
			_ = f.SetCellStyle(sheet1, fmt.Sprintf("I%d", row), fmt.Sprintf("I%d", row), cCenter)
		}

		_ = f.SetCellValue(sheet1, fmt.Sprintf("J%d", row), rankStr)
		if isDone && s10 < 4.0 {
			_ = f.SetCellStyle(sheet1, fmt.Sprintf("J%d", row), fmt.Sprintf("J%d", row), warnStyle)
		} else {
			_ = f.SetCellStyle(sheet1, fmt.Sprintf("J%d", row), fmt.Sprintf("J%d", row), cCenter)
		}

		_ = f.SetCellValue(sheet1, fmt.Sprintf("K%d", row), item.ViolationCount)
		if item.ViolationCount > 0 {
			_ = f.SetCellStyle(sheet1, fmt.Sprintf("K%d", row), fmt.Sprintf("K%d", row), warnStyle)
		} else {
			_ = f.SetCellStyle(sheet1, fmt.Sprintf("K%d", row), fmt.Sprintf("K%d", row), cCenter)
		}

		_ = f.SetCellValue(sheet1, fmt.Sprintf("L%d", row), item.ExtraMinutes)
		_ = f.SetCellStyle(sheet1, fmt.Sprintf("L%d", row), fmt.Sprintf("L%d", row), cCenter)

		_ = f.SetCellValue(sheet1, fmt.Sprintf("M%d", row), submittedStr)
		_ = f.SetCellStyle(sheet1, fmt.Sprintf("M%d", row), fmt.Sprintf("M%d", row), cCenter)

		noteText := strings.TrimSpace(item.TeacherNote)
		if noteText == "" {
			noteText = "—"
		}
		_ = f.SetCellValue(sheet1, fmt.Sprintf("N%d", row), noteText)
		_ = f.SetCellStyle(sheet1, fmt.Sprintf("N%d", row), fmt.Sprintf("N%d", row), cLeft)
		_ = f.SetRowHeight(sheet1, row, 22)
	}

	s1Foot := 6 + len(res.Results) + 1
	_ = f.MergeCell(sheet1, fmt.Sprintf("A%d", s1Foot), fmt.Sprintf("N%d", s1Foot))
	_ = f.SetCellValue(sheet1, fmt.Sprintf("A%d", s1Foot), fmt.Sprintf("TỔNG KẾT CA THI %s: Tổng %d lượt (%d đã nộp)  |  Điểm TB: %.2f / %.2f  |  Cao nhất: %.2f  |  Thấp nhất: %.2f  |  Đạt: %d/%d (%.1f%%)",
		res.Exam.ExamCode, len(res.Results), completedCnt, res.Statistics.AvgScore, maxPts, res.Statistics.MaxScore, res.Statistics.MinScore, passedCnt, completedCnt, passRate))
	_ = f.SetCellStyle(sheet1, fmt.Sprintf("A%d", s1Foot), fmt.Sprintf("N%d", s1Foot), summaryStyle)
	_ = f.SetRowHeight(sheet1, s1Foot, 24)

	_ = f.MergeCell(sheet1, fmt.Sprintf("A%d", s1Foot+2), fmt.Sprintf("G%d", s1Foot+2))
	_ = f.SetCellValue(sheet1, fmt.Sprintf("A%d", s1Foot+2), "CÁN BỘ COI THI / PHÒNG KHẢO THÍ")
	_ = f.SetCellStyle(sheet1, fmt.Sprintf("A%d", s1Foot+2), fmt.Sprintf("G%d", s1Foot+2), sigStyle)

	_ = f.MergeCell(sheet1, fmt.Sprintf("H%d", s1Foot+2), fmt.Sprintf("N%d", s1Foot+2))
	_ = f.SetCellValue(sheet1, fmt.Sprintf("H%d", s1Foot+2), "GIẢNG VIÊN PHỤ TRÁCH")
	_ = f.SetCellStyle(sheet1, fmt.Sprintf("H%d", s1Foot+2), fmt.Sprintf("N%d", s1Foot+2), sigStyle)
	if strings.TrimSpace(teacher.FullName) != "" {
		_ = f.MergeCell(sheet1, fmt.Sprintf("H%d", s1Foot+6), fmt.Sprintf("N%d", s1Foot+6))
		_ = f.SetCellValue(sheet1, fmt.Sprintf("H%d", s1Foot+6), teacher.FullName)
		_ = f.SetCellStyle(sheet1, fmt.Sprintf("H%d", s1Foot+6), fmt.Sprintf("N%d", s1Foot+6), sigStyle)
	}

	// ---- Sheet 2: Phan_Tich_Cau_Hoi (11 columns: A..K) ----
	_ = f.MergeCell(sheet2, "A1", "K1")
	_ = f.SetCellValue(sheet2, "A1", fmt.Sprintf("TRƯỜNG ĐẠI HỌC CMC — PHÂN TÍCH ĐỘ KHÓ TỪNG CÂU HỎI (%s)", res.Exam.ExamCode))
	_ = f.SetCellStyle(sheet2, "A1", "K1", titleStyle)
	_ = f.SetRowHeight(sheet2, 1, 28)

	_ = f.MergeCell(sheet2, "A2", "K2")
	_ = f.SetCellValue(sheet2, "A2", fmt.Sprintf("Đề thi: %s  |  Tổng số câu: %d  |  Tổng điểm: %.2fđ  |  Xuất lúc: %s",
		res.Exam.Title, len(res.QuestionAnalytics), maxPts, time.Now().Format("02/01/2006 15:04")))
	_ = f.SetCellStyle(sheet2, "A2", "K2", subStyle)
	_ = f.SetRowHeight(sheet2, 2, 20)

	h2 := []string{"Câu số", "Loại câu", "Nội dung câu hỏi", "Đáp án đúng", "Điểm", "Lượt trả lời", "Đúng", "Sai", "Bỏ trống", "Tỷ lệ đúng (%)", "Đánh giá độ khó"}
	w2 := []float64{9, 15, 54, 24, 9, 13, 9, 9, 11, 15, 22}
	for i, name := range h2 {
		cell, _ := excelize.CoordinatesToCellName(i+1, 4)
		_ = f.SetCellValue(sheet2, cell, name)
		_ = f.SetCellStyle(sheet2, cell, cell, hdrStyle)
		col, _ := excelize.ColumnNumberToName(i + 1)
		_ = f.SetColWidth(sheet2, col, col, w2[i])
	}
	_ = f.SetRowHeight(sheet2, 4, 28)
	_ = f.SetPanes(sheet2, &excelize.Panes{Freeze: true, Split: false, XSplit: 0, YSplit: 4, TopLeftCell: "A5", ActivePane: "bottomLeft"})

	for rIdx, qa := range res.QuestionAnalytics {
		row := 5 + rIdx
		isAlt := rIdx%2 == 1
		cLeft, cCenter, cNum := cellLeft, cellCenter, numStyle
		if isAlt {
			cLeft, cCenter, cNum = cellLeftAlt, cellCenterAlt, numStyleAlt
		}

		reviewLabel := "Chưa có lượt nộp"
		if qa.TotalAttempts > 0 {
			switch {
			case qa.CorrectRate < 20:
				reviewLabel = "Quá khó / Cần rà soát"
			case qa.CorrectRate < 50:
				reviewLabel = "Khó"
			case qa.CorrectRate <= 90:
				reviewLabel = "Phù hợp"
			default:
				reviewLabel = "Quá dễ (>90%)"
			}
		}

		_ = f.SetCellValue(sheet2, fmt.Sprintf("A%d", row), qa.SortOrder)
		_ = f.SetCellStyle(sheet2, fmt.Sprintf("A%d", row), fmt.Sprintf("A%d", row), cCenter)

		_ = f.SetCellValue(sheet2, fmt.Sprintf("B%d", row), questionTypeLabelVi(qa.QuestionType))
		_ = f.SetCellStyle(sheet2, fmt.Sprintf("B%d", row), fmt.Sprintf("B%d", row), cCenter)

		_ = f.SetCellValue(sheet2, fmt.Sprintf("C%d", row), qa.Prompt)
		_ = f.SetCellStyle(sheet2, fmt.Sprintf("C%d", row), fmt.Sprintf("C%d", row), cLeft)

		_ = f.SetCellValue(sheet2, fmt.Sprintf("D%d", row), qa.CorrectOption)
		_ = f.SetCellStyle(sheet2, fmt.Sprintf("D%d", row), fmt.Sprintf("D%d", row), cCenter)

		_ = f.SetCellValue(sheet2, fmt.Sprintf("E%d", row), qa.Points)
		_ = f.SetCellStyle(sheet2, fmt.Sprintf("E%d", row), fmt.Sprintf("E%d", row), cNum)

		_ = f.SetCellValue(sheet2, fmt.Sprintf("F%d", row), qa.TotalAttempts)
		_ = f.SetCellStyle(sheet2, fmt.Sprintf("F%d", row), fmt.Sprintf("F%d", row), cCenter)

		_ = f.SetCellValue(sheet2, fmt.Sprintf("G%d", row), qa.CorrectCount)
		_ = f.SetCellStyle(sheet2, fmt.Sprintf("G%d", row), fmt.Sprintf("G%d", row), cCenter)

		_ = f.SetCellValue(sheet2, fmt.Sprintf("H%d", row), qa.WrongCount)
		_ = f.SetCellStyle(sheet2, fmt.Sprintf("H%d", row), fmt.Sprintf("H%d", row), cCenter)

		_ = f.SetCellValue(sheet2, fmt.Sprintf("I%d", row), qa.UnansweredCount)
		_ = f.SetCellStyle(sheet2, fmt.Sprintf("I%d", row), fmt.Sprintf("I%d", row), cCenter)

		_ = f.SetCellValue(sheet2, fmt.Sprintf("J%d", row), qa.CorrectRate)
		_ = f.SetCellStyle(sheet2, fmt.Sprintf("J%d", row), fmt.Sprintf("J%d", row), cNum)

		_ = f.SetCellValue(sheet2, fmt.Sprintf("K%d", row), reviewLabel)
		if qa.TotalAttempts > 0 && qa.CorrectRate < 20 {
			_ = f.SetCellStyle(sheet2, fmt.Sprintf("K%d", row), fmt.Sprintf("K%d", row), warnStyle)
		} else {
			_ = f.SetCellStyle(sheet2, fmt.Sprintf("K%d", row), fmt.Sprintf("K%d", row), cCenter)
		}
		_ = f.SetRowHeight(sheet2, row, 28)
	}

	var buf bytes.Buffer
	if err := f.Write(&buf); err != nil {
		response.FromError(c, apperror.ErrInternal.Wrap(err))
		return
	}
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="ket-qua-%s.xlsx"`, res.Exam.ExamCode))
	c.Data(http.StatusOK, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buf.Bytes())
}
