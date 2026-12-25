package handlers

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/response"
	"exam-system-mvp/service"
	"exam-system-mvp/sse"

	"github.com/gin-gonic/gin"
	"github.com/xuri/excelize/v2"
	"gorm.io/gorm"
)

// V22FeaturesHandler powers v2.2.0 productivity & assessment workflows:
//   - Question Bank bulk update, bulk delete, and .xlsx/.json export
//   - Student Mistake Notebook (answer-visibility safe review & practice feed)
//   - Teacher Question-by-Question Grouped Short-Answer Review & Batch Regrade
type V22FeaturesHandler struct {
	db       *gorm.DB
	examSvc  service.ExamService
	notifSvc service.NotificationService
	ssePub   sse.Publisher
}

func NewV22FeaturesHandler(
	db *gorm.DB,
	examSvc service.ExamService,
	notifSvc service.NotificationService,
	ssePub sse.Publisher,
) *V22FeaturesHandler {
	return &V22FeaturesHandler{
		db:       db,
		examSvc:  examSvc,
		notifSvc: notifSvc,
		ssePub:   ssePub,
	}
}

// ---------- 1. Question Bank Bulk Actions & Export ----------

type bulkUpdateBankRequest struct {
	IDs        []uint  `json:"ids" binding:"required,min=1,max=200"`
	Category   *string `json:"category" binding:"omitempty,max=120"`
	Difficulty *string `json:"difficulty" binding:"omitempty,oneof=easy medium hard EASY MEDIUM HARD"`
	IsShared   *bool   `json:"is_shared"`
}

type bulkDeleteBankRequest struct {
	IDs []uint `json:"ids" binding:"required,min=1,max=200"`
}

func dedupePositiveIDs(raw []uint) []uint {
	seen := make(map[uint]struct{}, len(raw))
	out := make([]uint, 0, len(raw))
	for _, id := range raw {
		if id == 0 {
			continue
		}
		if _, ok := seen[id]; ok {
			continue
		}
		seen[id] = struct{}{}
		out = append(out, id)
	}
	return out
}

// TeacherBulkUpdateQuestionBank updates category, difficulty, and/or sharing on owned question bank items.
func (h *V22FeaturesHandler) TeacherBulkUpdateQuestionBank(c *gin.Context) {
	teacherID := c.GetUint("user_id")
	var req bulkUpdateBankRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}
	ids := dedupePositiveIDs(req.IDs)
	if len(ids) == 0 {
		response.FromError(c, apperror.ErrValidationFailed)
		return
	}

	updates := make(map[string]any)
	changeParts := make([]string, 0, 3)
	if req.Category != nil {
		cat := strings.TrimSpace(*req.Category)
		updates["category"] = cat
		changeParts = append(changeParts, fmt.Sprintf("category=%q", cat))
	}
	if req.Difficulty != nil {
		diff := models.NormalizeDifficultyLevel(*req.Difficulty)
		updates["difficulty"] = diff
		changeParts = append(changeParts, fmt.Sprintf("difficulty=%s", diff))
	}
	if req.IsShared != nil {
		updates["is_shared"] = *req.IsShared
		changeParts = append(changeParts, fmt.Sprintf("is_shared=%v", *req.IsShared))
	}
	if len(updates) == 0 {
		response.FromError(c, apperror.ErrValidationFailed)
		return
	}
	updates["updated_at"] = time.Now()

	var updatedCount int64
	err := h.db.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		res := tx.Model(&models.QuestionBankItem{}).
			Where("teacher_id = ? AND id IN ?", teacherID, ids).
			Updates(updates)
		if res.Error != nil {
			return res.Error
		}
		updatedCount = res.RowsAffected
		if updatedCount > 0 {
			_ = tx.Create(&models.AuditLog{
				ActorID:   teacherID,
				Action:    "BANK_BULK_UPDATE",
				TargetID:  ids[0],
				Details:   fmt.Sprintf("Cập nhật hàng loạt %d câu hỏi trong Kho (%s)", updatedCount, strings.Join(changeParts, ", ")),
				CreatedAt: time.Now(),
			}).Error
		}
		return nil
	})
	if err != nil {
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}

	response.OK(c, gin.H{
		"updated_count": updatedCount,
		"skipped_count": int64(len(ids)) - updatedCount,
	})
}

// TeacherBulkDeleteQuestionBank deletes owned question bank items in a single transaction.
func (h *V22FeaturesHandler) TeacherBulkDeleteQuestionBank(c *gin.Context) {
	teacherID := c.GetUint("user_id")
	var req bulkDeleteBankRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}
	ids := dedupePositiveIDs(req.IDs)
	if len(ids) == 0 {
		response.FromError(c, apperror.ErrValidationFailed)
		return
	}

	var deletedCount int64
	err := h.db.WithContext(c.Request.Context()).Transaction(func(tx *gorm.DB) error {
		res := tx.Where("teacher_id = ? AND id IN ?", teacherID, ids).Delete(&models.QuestionBankItem{})
		if res.Error != nil {
			return res.Error
		}
		deletedCount = res.RowsAffected
		if deletedCount > 0 {
			_ = tx.Create(&models.AuditLog{
				ActorID:   teacherID,
				Action:    "BANK_BULK_DELETE",
				TargetID:  ids[0],
				Details:   fmt.Sprintf("Xóa hàng loạt %d câu hỏi khỏi Kho câu hỏi cá nhân", deletedCount),
				CreatedAt: time.Now(),
			}).Error
		}
		return nil
	})
	if err != nil {
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}

	response.OK(c, gin.H{
		"deleted_count": deletedCount,
		"skipped_count": int64(len(ids)) - deletedCount,
	})
}

// TeacherExportQuestionBank streams filtered question bank items as .xlsx (re-import compatible) or .json.
func (h *V22FeaturesHandler) TeacherExportQuestionBank(c *gin.Context) {
	teacherID := c.GetUint("user_id")
	format := strings.ToLower(strings.TrimSpace(c.DefaultQuery("format", "xlsx")))
	if format != "xlsx" && format != "json" {
		response.FromError(c, apperror.ErrInvalidParam.WithArgs("format"))
		return
	}

	query := dto.QuestionBankListQuery{
		Query:      strings.TrimSpace(c.Query("q")),
		Category:   strings.TrimSpace(c.Query("category")),
		Difficulty: strings.TrimSpace(c.Query("difficulty")),
		Scope:      strings.TrimSpace(c.DefaultQuery("scope", "mine")),
	}
	query.Page = 1
	pageSize := 100
	query.PageSize = &pageSize

	allItems := make([]models.QuestionBankItem, 0, 100)
	for page := 1; page <= 20; page++ {
		query.Page = page
		items, total, _, _, err := h.examSvc.ListQuestionBank(c.Request.Context(), teacherID, query)
		if err != nil {
			response.FromError(c, err)
			return
		}
		allItems = append(allItems, items...)
		if int64(len(allItems)) >= total || len(items) == 0 {
			break
		}
	}

	dateStamp := time.Now().Format("2006-01-02")
	if format == "json" {
		payload := gin.H{
			"exported_at": time.Now().Format(time.RFC3339),
			"scope":       query.Scope,
			"count":       len(allItems),
			"items":       allItems,
		}
		raw, err := json.MarshalIndent(payload, "", "  ")
		if err != nil {
			response.FromError(c, apperror.ErrInternal.Wrap(err))
			return
		}
		c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="kho-cau-hoi-%s.json"`, dateStamp))
		c.Data(http.StatusOK, "application/json; charset=utf-8", raw)
		return
	}

	f := excelize.NewFile()
	defer func() { _ = f.Close() }()
	sheet := "QuestionBank"
	f.SetSheetName("Sheet1", sheet)

	thinBorders := []excelize.Border{
		{Type: "left", Color: "#CBD5E1", Style: 1},
		{Type: "right", Color: "#CBD5E1", Style: 1},
		{Type: "top", Color: "#CBD5E1", Style: 1},
		{Type: "bottom", Color: "#CBD5E1", Style: 1},
	}
	hdrStyle, _ := f.NewStyle(&excelize.Style{
		Font:      &excelize.Font{Bold: true, Color: "#FFFFFF", Size: 10},
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#0055B8"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "center", WrapText: true},
		Border:    thinBorders,
	})
	cellWrap, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "top", WrapText: true},
	})
	cellWrapAlt, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#F8FAFC"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "left", Vertical: "top", WrapText: true},
	})
	cellCenter, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "top"},
	})
	cellCenterAlt, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#F8FAFC"}, Pattern: 1},
		Alignment: &excelize.Alignment{Horizontal: "center", Vertical: "top"},
	})
	numStyle, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		NumFmt:    2,
		Alignment: &excelize.Alignment{Horizontal: "right", Vertical: "top"},
	})
	numStyleAlt, _ := f.NewStyle(&excelize.Style{
		Border:    thinBorders,
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#F8FAFC"}, Pattern: 1},
		NumFmt:    2,
		Alignment: &excelize.Alignment{Horizontal: "right", Vertical: "top"},
	})

	headers := []string{
		"question_type", "difficulty", "category", "prompt",
		"option_a", "option_b", "option_c", "option_d",
		"correct_option", "points", "explanation",
		"group_key", "passage_text", "is_shared",
	}
	widths := []float64{16, 12, 22, 48, 24, 24, 24, 24, 22, 10, 36, 16, 40, 12}
	for i, hName := range headers {
		cell, _ := excelize.CoordinatesToCellName(i+1, 1)
		_ = f.SetCellValue(sheet, cell, hName)
		_ = f.SetCellStyle(sheet, cell, cell, hdrStyle)
		col, _ := excelize.ColumnNumberToName(i + 1)
		_ = f.SetColWidth(sheet, col, col, widths[i])
	}
	_ = f.SetRowHeight(sheet, 1, 26)
	_ = f.SetPanes(sheet, &excelize.Panes{Freeze: true, Split: false, XSplit: 0, YSplit: 1, TopLeftCell: "A2", ActivePane: "bottomLeft"})

	for rIdx, item := range allItems {
		row := rIdx + 2
		isAlt := rIdx%2 == 1
		cWrap, cCenter, cNum := cellWrap, cellCenter, numStyle
		if isAlt {
			cWrap, cCenter, cNum = cellWrapAlt, cellCenterAlt, numStyleAlt
		}
		vals := []any{
			models.SafeQuestionType(item.QuestionType),
			models.NormalizeDifficultyLevel(item.Difficulty),
			item.Category,
			item.Prompt,
			item.OptionA,
			item.OptionB,
			item.OptionC,
			item.OptionD,
			item.CorrectOption,
			item.Points,
			item.Explanation,
			item.GroupKey,
			item.PassageText,
			item.IsShared,
		}
		for cIdx, v := range vals {
			cell, _ := excelize.CoordinatesToCellName(cIdx+1, row)
			_ = f.SetCellValue(sheet, cell, v)
			switch cIdx {
			case 0, 1, 8, 11, 13:
				_ = f.SetCellStyle(sheet, cell, cell, cCenter)
			case 9:
				_ = f.SetCellStyle(sheet, cell, cell, cNum)
			default:
				_ = f.SetCellStyle(sheet, cell, cell, cWrap)
			}
		}
		_ = f.SetRowHeight(sheet, row, 28)
	}

	var buf bytes.Buffer
	if err := f.Write(&buf); err != nil {
		response.FromError(c, apperror.ErrInternal.Wrap(err))
		return
	}
	c.Header("Content-Disposition", fmt.Sprintf(`attachment; filename="kho-cau-hoi-%s.xlsx"`, dateStamp))
	c.Data(http.StatusOK, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buf.Bytes())
}

// ---------- 2. Student Mistake Notebook ----------

type studentMistakeItem struct {
	QuestionID    uint       `json:"question_id"`
	ExamID        uint       `json:"exam_id"`
	ExamCode      string     `json:"exam_code"`
	ExamTitle     string     `json:"exam_title"`
	AttemptID     uint       `json:"attempt_id"`
	SubmittedAt   *time.Time `json:"submitted_at,omitempty"`
	WrongCount    int        `json:"wrong_count"`
	QuestionType  string     `json:"question_type"`
	Difficulty    string     `json:"difficulty"`
	GroupKey      string     `json:"group_key,omitempty"`
	PassageText   string     `json:"passage_text,omitempty"`
	Prompt        string     `json:"prompt"`
	OptionA       string     `json:"option_a"`
	OptionB       string     `json:"option_b"`
	OptionC       string     `json:"option_c"`
	OptionD       string     `json:"option_d"`
	ChosenOption  string     `json:"chosen_option"`
	CorrectOption string     `json:"correct_option"`
	Points        float64    `json:"points"`
	PointsAwarded float64    `json:"points_awarded"`
	Explanation   string     `json:"explanation"`
	MediaURL      string     `json:"media_url,omitempty"`
	MediaType     string     `json:"media_type,omitempty"`
}

type mistakeExamOption struct {
	ExamID       uint   `json:"exam_id"`
	ExamCode     string `json:"exam_code"`
	ExamTitle    string `json:"exam_title"`
	MistakeCount int    `json:"mistake_count"`
}

func parseAssignedQuestionIDs(raw string) map[uint]bool {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil
	}
	out := make(map[uint]bool)
	for _, part := range strings.Split(trimmed, ",") {
		if id, err := strconv.ParseUint(strings.TrimSpace(part), 10, 64); err == nil && id > 0 {
			out[uint(id)] = true
		}
	}
	if len(out) == 0 {
		return nil
	}
	return out
}

// StudentGetMistakes compiles missed questions across completed attempts whose answers are legally visible
// (practice exams or ended official exams with no active extended attempts).
func (h *V22FeaturesHandler) StudentGetMistakes(c *gin.Context) {
	ctx := c.Request.Context()
	studentID := c.GetUint("user_id")
	now := time.Now()

	var filterExamID uint
	if rawExamID := strings.TrimSpace(c.Query("exam_id")); rawExamID != "" {
		parsed, err := strconv.ParseUint(rawExamID, 10, 64)
		if err != nil {
			response.FromError(c, apperror.ErrInvalidParam.WithArgs("exam_id"))
			return
		}
		filterExamID = uint(parsed)
	}
	filterType := strings.ToLower(strings.TrimSpace(c.Query("question_type")))
	searchQ := strings.ToLower(strings.TrimSpace(c.Query("q")))

	var attempts []models.ExamAttempt
	if err := h.db.WithContext(ctx).
		Where("user_id = ? AND status = ?", studentID, "completed").
		Order("submitted_at DESC, id DESC").
		Find(&attempts).Error; err != nil {
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}

	if len(attempts) == 0 {
		response.OK(c, gin.H{
			"mistakes": []studentMistakeItem{},
			"exams":    []mistakeExamOption{},
			"summary": gin.H{
				"total_mistakes": 0,
				"unique_exams":   0,
				"by_type":        map[string]int{},
			},
		})
		return
	}

	examIDSet := make(map[uint]struct{}, len(attempts))
	attemptIDs := make([]uint, 0, len(attempts))
	for _, att := range attempts {
		examIDSet[att.ExamID] = struct{}{}
		attemptIDs = append(attemptIDs, att.ID)
	}
	examIDs := make([]uint, 0, len(examIDSet))
	for id := range examIDSet {
		examIDs = append(examIDs, id)
	}

	var exams []models.Exam
	if err := h.db.WithContext(ctx).Where("id IN ?", examIDs).Find(&exams).Error; err != nil {
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}
	examByID := make(map[uint]models.Exam, len(exams))
	for _, ex := range exams {
		examByID[ex.ID] = ex
	}

	// Enforce exact anti-leak rule: check active extended attempts on ended official exams.
	var activeExtended []models.ExamAttempt
	_ = h.db.WithContext(ctx).
		Where("exam_id IN ? AND status = ? AND extra_minutes > 0", examIDs, "in_progress").
		Find(&activeExtended).Error
	hasActiveExtendedByExam := make(map[uint]bool)
	for _, ext := range activeExtended {
		if ex, ok := examByID[ext.ExamID]; ok {
			if models.AttemptDeadlineWithExtra(ext.StartedAt, ex.Duration, ext.ExtraMinutes, ex.EndTime).After(now) {
				hasActiveExtendedByExam[ext.ExamID] = true
			}
		}
	}

	visibleExamIDs := make([]uint, 0, len(exams))
	visibleExamMap := make(map[uint]bool, len(exams))
	for _, ex := range exams {
		isPractice := models.SafeExamMode(ex.ExamMode) == models.ExamModePractice
		if isPractice || (!ex.EndTime.IsZero() && now.After(ex.EndTime) && !hasActiveExtendedByExam[ex.ID]) {
			visibleExamIDs = append(visibleExamIDs, ex.ID)
			visibleExamMap[ex.ID] = true
		}
	}
	if len(visibleExamIDs) == 0 {
		response.OK(c, gin.H{
			"mistakes": []studentMistakeItem{},
			"exams":    []mistakeExamOption{},
			"summary": gin.H{
				"total_mistakes": 0,
				"unique_exams":   0,
				"by_type":        map[string]int{},
			},
		})
		return
	}

	var allQuestions []models.Question
	if err := h.db.WithContext(ctx).
		Where("exam_id IN ?", visibleExamIDs).
		Order("exam_id ASC, sort_order ASC, id ASC").
		Find(&allQuestions).Error; err != nil {
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}
	questionsByExam := make(map[uint][]models.Question, len(visibleExamIDs))
	for _, q := range allQuestions {
		questionsByExam[q.ExamID] = append(questionsByExam[q.ExamID], q)
	}

	var allAnswers []models.AttemptAnswer
	if err := h.db.WithContext(ctx).
		Where("attempt_id IN ?", attemptIDs).
		Find(&allAnswers).Error; err != nil {
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}
	answersByAttempt := make(map[uint]map[uint]models.AttemptAnswer, len(attemptIDs))
	for _, ans := range allAnswers {
		if answersByAttempt[ans.AttemptID] == nil {
			answersByAttempt[ans.AttemptID] = make(map[uint]models.AttemptAnswer)
		}
		answersByAttempt[ans.AttemptID][ans.QuestionID] = ans
	}

	// Track latest status per question_id (attempts are sorted newest-first) and wrong_count across attempts.
	latestResolved := make(map[uint]bool) // true once we have seen the newest completed attempt for question_id
	wrongCounts := make(map[uint]int)
	latestMistake := make(map[uint]studentMistakeItem)
	orderKeys := make([]uint, 0)

	for _, att := range attempts {
		if !visibleExamMap[att.ExamID] {
			continue
		}
		ex := examByID[att.ExamID]
		assignedSet := parseAssignedQuestionIDs(att.AssignedQuestionIDs)
		ansMap := answersByAttempt[att.ID]

		for _, q := range questionsByExam[att.ExamID] {
			if assignedSet != nil && !assignedSet[q.ID] {
				continue
			}
			ans, answered := ansMap[q.ID]
			isWrong := !answered || !ans.IsCorrect
			if isWrong {
				wrongCounts[q.ID]++
			}
			if latestResolved[q.ID] {
				continue
			}
			latestResolved[q.ID] = true
			if !isWrong {
				// Student mastered this question on their latest attempt — keep notebook focused on active gaps!
				continue
			}
			chosen := ""
			pointsAwarded := 0.0
			if answered {
				if ans.ChosenOption != nil {
					chosen = *ans.ChosenOption
				}
				pointsAwarded = ans.PointsAwarded
			}
			orderKeys = append(orderKeys, q.ID)
			latestMistake[q.ID] = studentMistakeItem{
				QuestionID:    q.ID,
				ExamID:        ex.ID,
				ExamCode:      ex.ExamCode,
				ExamTitle:     ex.Title,
				AttemptID:     att.ID,
				SubmittedAt:   att.SubmittedAt,
				QuestionType:  models.SafeQuestionType(q.QuestionType),
				Difficulty:    models.NormalizeDifficultyLevel(q.Difficulty),
				GroupKey:      q.GroupKey,
				PassageText:   q.PassageText,
				Prompt:        q.Prompt,
				OptionA:       q.OptionA,
				OptionB:       q.OptionB,
				OptionC:       q.OptionC,
				OptionD:       q.OptionD,
				ChosenOption:  chosen,
				CorrectOption: q.CorrectOption,
				Points:        q.Points,
				PointsAwarded: pointsAwarded,
				Explanation:   q.Explanation,
				MediaURL:      q.MediaURL,
				MediaType:     q.MediaType,
			}
		}
	}

	examOptionMap := make(map[uint]*mistakeExamOption)
	byType := make(map[string]int)
	filtered := make([]studentMistakeItem, 0, len(orderKeys))

	for _, qID := range orderKeys {
		item := latestMistake[qID]
		item.WrongCount = wrongCounts[qID]

		// Accumulate full exam filter list & summary before view filters.
		opt, exists := examOptionMap[item.ExamID]
		if !exists {
			opt = &mistakeExamOption{
				ExamID:    item.ExamID,
				ExamCode:  item.ExamCode,
				ExamTitle: item.ExamTitle,
			}
			examOptionMap[item.ExamID] = opt
		}
		opt.MistakeCount++
		byType[item.QuestionType]++

		if filterExamID > 0 && item.ExamID != filterExamID {
			continue
		}
		if filterType != "" && item.QuestionType != filterType {
			continue
		}
		if searchQ != "" {
			hay := strings.ToLower(item.Prompt + " " + item.ExamTitle + " " + item.ExamCode + " " + item.Explanation)
			if !strings.Contains(hay, searchQ) {
				continue
			}
		}
		filtered = append(filtered, item)
	}

	examOptions := make([]mistakeExamOption, 0, len(examOptionMap))
	for _, opt := range examOptionMap {
		examOptions = append(examOptions, *opt)
	}
	sort.Slice(examOptions, func(i, j int) bool {
		if examOptions[i].MistakeCount != examOptions[j].MistakeCount {
			return examOptions[i].MistakeCount > examOptions[j].MistakeCount
		}
		return examOptions[i].ExamCode < examOptions[j].ExamCode
	})

	response.OK(c, gin.H{
		"mistakes": filtered,
		"exams":    examOptions,
		"summary": gin.H{
			"total_mistakes": len(orderKeys),
			"unique_exams":   len(examOptions),
			"by_type":        byType,
		},
	})
}

// ---------- 3. Grouped Short-Answer Review & Batch Regrade ----------

type shortAnswerStudentRef struct {
	AttemptID    uint    `json:"attempt_id"`
	UserID       uint    `json:"user_id"`
	FullName     string  `json:"full_name"`
	StudentCode  string  `json:"student_code"`
	Email        string  `json:"email"`
	CurrentScore float64 `json:"current_score"`
}

type shortAnswerGroup struct {
	NormalizedKey  string                  `json:"normalized_key"`
	DisplayText    string                  `json:"display_text"`
	Count          int                     `json:"count"`
	IsCorrect      bool                    `json:"is_correct"`
	PointsAwarded  float64                 `json:"points_awarded"`
	MaxPoints      float64                 `json:"max_points"`
	IsUnanswered   bool                    `json:"is_unanswered"`
	InAcceptedList bool                    `json:"in_accepted_list"`
	Students       []shortAnswerStudentRef `json:"students"`
}

type shortAnswerQuestionSummary struct {
	QuestionID       uint               `json:"question_id"`
	SortOrder        int                `json:"sort_order"`
	Prompt           string             `json:"prompt"`
	PassageText      string             `json:"passage_text,omitempty"`
	CorrectOption    string             `json:"correct_option"`
	AcceptedAnswers  []string           `json:"accepted_answers"`
	Points           float64            `json:"points"`
	TotalSubmissions int                `json:"total_submissions"`
	CorrectCount     int                `json:"correct_count"`
	NeedsReviewCount int                `json:"needs_review_count"`
	Groups           []shortAnswerGroup `json:"groups"`
}

type gradeShortAnswerGroupRequest struct {
	QuestionID       uint     `json:"question_id" binding:"required,gt=0"`
	NormalizedAnswer string   `json:"normalized_answer" binding:"required,max=500"`
	IsCorrect        bool     `json:"is_correct"`
	PointsAwarded    *float64 `json:"points_awarded"`
	AddToAccepted    bool     `json:"add_to_accepted"`
}

// TeacherGetShortAnswerGroups aggregates all submitted short_answer responses for an exam grouped by normalized text.
func (h *V22FeaturesHandler) TeacherGetShortAnswerGroups(c *gin.Context) {
	ctx := c.Request.Context()
	teacherID := c.GetUint("user_id")
	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var exam models.Exam
	if err := h.db.WithContext(ctx).First(&exam, examID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			response.FromError(c, apperror.ErrExamNotFound)
			return
		}
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}
	if exam.TeacherID != teacherID {
		response.FromError(c, apperror.ErrPermissionDenied)
		return
	}

	var shortQs []models.Question
	if err := h.db.WithContext(ctx).
		Where("exam_id = ? AND question_type = ?", examID, models.QuestionTypeShortAnswer).
		Order("sort_order ASC, id ASC").
		Find(&shortQs).Error; err != nil {
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}

	if len(shortQs) == 0 {
		response.OK(c, gin.H{
			"exam_id":   exam.ID,
			"exam_code": exam.ExamCode,
			"questions": []shortAnswerQuestionSummary{},
		})
		return
	}

	var attempts []models.ExamAttempt
	if err := h.db.WithContext(ctx).
		Preload("User").
		Where("exam_id = ? AND status = ?", examID, "completed").
		Order("submitted_at DESC, id DESC").
		Find(&attempts).Error; err != nil {
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}

	attemptIDs := make([]uint, 0, len(attempts))
	for _, a := range attempts {
		attemptIDs = append(attemptIDs, a.ID)
	}
	qIDs := make([]uint, 0, len(shortQs))
	for _, q := range shortQs {
		qIDs = append(qIDs, q.ID)
	}

	ansByAttemptQ := make(map[uint]map[uint]models.AttemptAnswer)
	if len(attemptIDs) > 0 {
		var answers []models.AttemptAnswer
		if err := h.db.WithContext(ctx).
			Where("attempt_id IN ? AND question_id IN ?", attemptIDs, qIDs).
			Find(&answers).Error; err != nil {
			response.FromError(c, apperror.ErrDatabase.Wrap(err))
			return
		}
		for _, a := range answers {
			if ansByAttemptQ[a.AttemptID] == nil {
				ansByAttemptQ[a.AttemptID] = make(map[uint]models.AttemptAnswer)
			}
			ansByAttemptQ[a.AttemptID][a.QuestionID] = a
		}
	}

	summaries := make([]shortAnswerQuestionSummary, 0, len(shortQs))
	for _, q := range shortQs {
		accepted := models.ParseShortAnswerAccepted(q.CorrectOption)
		acceptedSet := make(map[string]bool, len(accepted))
		for _, acc := range accepted {
			acceptedSet[strings.ToLower(acc)] = true
		}

		groupMap := make(map[string]*shortAnswerGroup)
		totalSubs := 0
		correctSubs := 0
		needsReview := 0

		for _, att := range attempts {
			assignedSet := parseAssignedQuestionIDs(att.AssignedQuestionIDs)
			if assignedSet != nil && !assignedSet[q.ID] {
				continue
			}
			totalSubs++
			ans, hasAns := ansByAttemptQ[att.ID][q.ID]
			rawText := ""
			if hasAns && ans.ChosenOption != nil {
				rawText = models.NormalizeShortAnswer(*ans.ChosenOption)
			}
			normKey := strings.ToLower(rawText)
			isUnanswered := normKey == ""
			isCorrect := hasAns && ans.IsCorrect
			ptsAwarded := 0.0
			if hasAns {
				ptsAwarded = ans.PointsAwarded
			}
			if isCorrect {
				correctSubs++
			} else if !isUnanswered {
				needsReview++
			}

			grp, exists := groupMap[normKey]
			if !exists {
				grp = &shortAnswerGroup{
					NormalizedKey:  normKey,
					DisplayText:    rawText,
					IsCorrect:      isCorrect,
					PointsAwarded:  ptsAwarded,
					MaxPoints:      q.Points,
					IsUnanswered:   isUnanswered,
					InAcceptedList: !isUnanswered && acceptedSet[normKey],
					Students:       make([]shortAnswerStudentRef, 0, 4),
				}
				groupMap[normKey] = grp
			} else if ptsAwarded > grp.PointsAwarded {
				grp.PointsAwarded = ptsAwarded
				grp.IsCorrect = grp.IsCorrect || isCorrect
			}
			grp.Count++
			grp.Students = append(grp.Students, shortAnswerStudentRef{
				AttemptID:    att.ID,
				UserID:       att.UserID,
				FullName:     att.User.FullName,
				StudentCode:  att.User.StudentCode,
				Email:        att.User.Email,
				CurrentScore: att.Score,
			})
		}

		groups := make([]shortAnswerGroup, 0, len(groupMap))
		for _, g := range groupMap {
			groups = append(groups, *g)
		}
		sort.Slice(groups, func(i, j int) bool {
			// Order: Needs review (answered & !isCorrect) first -> Accepted/Correct -> Unanswered last.
			rank := func(g shortAnswerGroup) int {
				if g.IsUnanswered {
					return 2
				}
				if !g.IsCorrect {
					return 0
				}
				return 1
			}
			ri, rj := rank(groups[i]), rank(groups[j])
			if ri != rj {
				return ri < rj
			}
			if groups[i].Count != groups[j].Count {
				return groups[i].Count > groups[j].Count
			}
			return groups[i].NormalizedKey < groups[j].NormalizedKey
		})

		summaries = append(summaries, shortAnswerQuestionSummary{
			QuestionID:       q.ID,
			SortOrder:        q.SortOrder,
			Prompt:           q.Prompt,
			PassageText:      q.PassageText,
			CorrectOption:    q.CorrectOption,
			AcceptedAnswers:  accepted,
			Points:           q.Points,
			TotalSubmissions: totalSubs,
			CorrectCount:     correctSubs,
			NeedsReviewCount: needsReview,
			Groups:           groups,
		})
	}

	response.OK(c, gin.H{
		"exam_id":   exam.ID,
		"exam_code": exam.ExamCode,
		"questions": summaries,
	})
}

// TeacherGradeShortAnswerGroup batch-grades every completed student submission matching a normalized short-answer
// text, recomputes each affected attempt's total score atomically, and optionally appends the answer to the accepted list.
func (h *V22FeaturesHandler) TeacherGradeShortAnswerGroup(c *gin.Context) {
	ctx := c.Request.Context()
	teacherID := c.GetUint("user_id")
	examID, ok := parseUintParam(c, "id")
	if !ok {
		return
	}

	var req gradeShortAnswerGroupRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.ValidationError(c, err)
		return
	}

	canonicalText := models.NormalizeShortAnswer(req.NormalizedAnswer)
	targetLower := strings.ToLower(canonicalText)
	if targetLower == "" {
		response.FromError(c, apperror.ErrValidationFailed)
		return
	}

	type studentNotify struct {
		UserID    uint
		AttemptID uint
		OldScore  float64
		NewScore  float64
	}
	var (
		exam                  models.Exam
		updatedCorrectOption  string
		notifies              []studentNotify
		updatedAttemptsCount  int
	)

	err := h.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.First(&exam, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}

		var q models.Question
		if err := tx.Where("id = ? AND exam_id = ?", req.QuestionID, examID).First(&q).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrNotFound
			}
			return err
		}
		if models.SafeQuestionType(q.QuestionType) != models.QuestionTypeShortAnswer {
			return apperror.ErrInvalidQuestionType
		}

		awardPts := 0.0
		if req.PointsAwarded != nil {
			awardPts = math.Round(*req.PointsAwarded*100) / 100
		} else if req.IsCorrect {
			awardPts = q.Points
		}
		if awardPts < 0 || awardPts > q.Points {
			return apperror.ErrInvalidScore
		}

		updatedCorrectOption = q.CorrectOption
		if req.AddToAccepted && req.IsCorrect {
			existing := models.ParseShortAnswerAccepted(q.CorrectOption)
			found := false
			for _, exAns := range existing {
				if strings.EqualFold(exAns, canonicalText) {
					found = true
					break
				}
			}
			if !found {
				existing = append(existing, canonicalText)
				updatedCorrectOption = strings.Join(existing, " | ")
				if err := tx.Model(&q).Update("correct_option", updatedCorrectOption).Error; err != nil {
					return err
				}
			}
		}

		// Load all completed attempts for this exam and their answers for this question.
		var attempts []models.ExamAttempt
		if err := tx.Where("exam_id = ? AND status = ?", examID, "completed").Find(&attempts).Error; err != nil {
			return err
		}
		if len(attempts) == 0 {
			return nil
		}

		attemptByID := make(map[uint]models.ExamAttempt, len(attempts))
		attemptIDs := make([]uint, 0, len(attempts))
		for _, a := range attempts {
			attemptByID[a.ID] = a
			attemptIDs = append(attemptIDs, a.ID)
		}

		var totalExamQuestions int64
		tx.Model(&models.Question{}).Where("exam_id = ?", examID).Count(&totalExamQuestions)

		var targetAnswers []models.AttemptAnswer
		if err := tx.Where("attempt_id IN ? AND question_id = ?", attemptIDs, q.ID).Find(&targetAnswers).Error; err != nil {
			return err
		}

		affectedAttemptIDs := make([]uint, 0)
		for _, ans := range targetAnswers {
			if ans.ChosenOption == nil {
				continue
			}
			if strings.ToLower(models.NormalizeShortAnswer(*ans.ChosenOption)) != targetLower {
				continue
			}
			if err := tx.Model(&models.AttemptAnswer{}).
				Where("id = ?", ans.ID).
				Updates(map[string]any{
					"is_correct":     req.IsCorrect,
					"points_awarded": awardPts,
					"updated_at":     time.Now(),
				}).Error; err != nil {
				return err
			}
			affectedAttemptIDs = append(affectedAttemptIDs, ans.AttemptID)
		}

		if len(affectedAttemptIDs) == 0 {
			return nil
		}

		// Recompute attempt scores accurately from all attempt_answers for each affected attempt.
		for _, attID := range affectedAttemptIDs {
			att := attemptByID[attID]
			var allAns []models.AttemptAnswer
			if err := tx.Where("attempt_id = ?", attID).Find(&allAns).Error; err != nil {
				return err
			}
			var newScore float64
			correctCount := 0
			for _, a := range allAns {
				newScore += a.PointsAwarded
				if a.IsCorrect {
					correctCount++
				}
			}
			newScore = math.Round(newScore*100) / 100

			assignedSet := parseAssignedQuestionIDs(att.AssignedQuestionIDs)
			totalQs := int(totalExamQuestions)
			if assignedSet != nil {
				totalQs = len(assignedSet)
			}
			wrongCount := totalQs - correctCount
			if wrongCount < 0 {
				wrongCount = 0
			}

			if err := tx.Model(&models.ExamAttempt{}).
				Where("id = ?", attID).
				Updates(map[string]any{
					"score":         newScore,
					"correct_count": correctCount,
					"wrong_count":   wrongCount,
				}).Error; err != nil {
				return err
			}
			updatedAttemptsCount++
			if math.Abs(newScore-att.Score) >= 0.005 {
				notifies = append(notifies, studentNotify{
					UserID:    att.UserID,
					AttemptID: attID,
					OldScore:  att.Score,
					NewScore:  newScore,
				})
			}
		}

		verdict := "không chấp nhận (0đ)"
		if req.IsCorrect {
			verdict = fmt.Sprintf("chấp nhận (+%.2fđ)", awardPts)
		}
		_ = tx.Create(&models.AuditLog{
			ActorID:   teacherID,
			Action:    "SHORT_ANSWER_BATCH_GRADE",
			TargetID:  examID,
			Details:   fmt.Sprintf("Chấm nhóm câu điền ngắn #%d (%q) → %s cho %d lượt thi (đề %s)", q.SortOrder, canonicalText, verdict, updatedAttemptsCount, exam.ExamCode),
			CreatedAt: time.Now(),
		}).Error
		return nil
	})
	if err != nil {
		if _, isApp := apperror.As(err); isApp {
			response.FromError(c, err)
			return
		}
		response.FromError(c, apperror.ErrDatabase.Wrap(err))
		return
	}

	if h.notifSvc != nil {
		for _, n := range notifies {
			h.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
				UserID:    n.UserID,
				Title:     fmt.Sprintf("Cập nhật điểm chấm câu điền ngắn: %s", exam.ExamCode),
				Message:   fmt.Sprintf("Giảng viên vừa duyệt đáp án %q trong bài thi %s. Điểm của bạn cập nhật từ %.2f → %.2f.", canonicalText, exam.Title, n.OldScore, n.NewScore),
				TargetURL: fmt.Sprintf("/student/attempts/%d/result", n.AttemptID),
			})
		}
	}
	if h.ssePub != nil && updatedAttemptsCount > 0 {
		h.ssePub.PublishToUser(teacherID, "exam.results.updated", gin.H{
			"exam_id":          examID,
			"updated_attempts": updatedAttemptsCount,
		})
	}

	response.OK(c, gin.H{
		"updated_attempts":        updatedAttemptsCount,
		"question_correct_option": updatedCorrectOption,
		"notified_students":       len(notifies),
	})
}
