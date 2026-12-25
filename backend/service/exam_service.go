package service

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/csv"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"math/big"
	"sort"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"
	"exam-system-mvp/sse"
	"exam-system-mvp/utils"
	"exam-system-mvp/validator"

	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

var (
	ErrExamNotFound       = apperror.ErrExamNotFound
	ErrAttemptNotFound    = apperror.ErrAttemptNotFound
	ErrPermissionDenied   = apperror.ErrPermissionDenied
	ErrEmailAlreadyInUse  = apperror.ErrEmailAlreadyInUse
	ErrInvalidTimeRange   = apperror.ErrInvalidTimeRange
	ErrInvalidDuration    = apperror.ErrInvalidDuration
	ErrInvalidClassroom   = apperror.ErrInvalidClassroom
	ErrInvalidExamStatus  = apperror.ErrInvalidExamStatus
	ErrInvalidTitle       = apperror.ErrInvalidTitle
	ErrEmptyQuestions     = apperror.ErrEmptyQuestions
	ErrInvalidQuestion    = apperror.ErrInvalidQuestion
	ErrInvalidCorrectOpt  = apperror.ErrInvalidCorrectOpt
	ErrInvalidDifficulty  = apperror.ErrInvalidDifficulty
	ErrInvalidScore       = apperror.ErrInvalidScore
	ErrInvalidStudentName = apperror.ErrInvalidStudentName
	ErrInvalidPasswordLen = apperror.ErrInvalidPassword
)

const maxCodeGenerateAttempts = 12

func isUniqueConstraintError(err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, gorm.ErrDuplicatedKey) {
		return true
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "unique constraint failed") ||
		strings.Contains(msg, "duplicate key value violates unique constraint") ||
		strings.Contains(msg, "sqlstate 23505")
}

type normalizedQuestionPayload struct {
	Difficulty    string
	QuestionType  string
	GroupKey      string
	PassageText   string
	Prompt        string
	OptionA       string
	OptionB       string
	OptionC       string
	OptionD       string
	CorrectOption string
	Points        float64
	Explanation   string
	MediaURL      string
	MediaType     string
}

func normalizeQuestionFields(
	diffRaw, qTypeRaw, groupKeyRaw, passageRaw, promptRaw, optARaw, optBRaw, optCRaw, optDRaw, correctRaw, explanationRaw, mediaURLRaw, mediaTypeRaw string,
	points float64,
) (normalizedQuestionPayload, error) {
	qType, ok := models.NormalizeQuestionType(qTypeRaw)
	if !ok {
		return normalizedQuestionPayload{}, apperror.ErrInvalidQuestionType
	}
	diff, dErr := normalizeDifficulty(diffRaw)
	if dErr != nil {
		return normalizedQuestionPayload{}, dErr
	}
	prompt := strings.TrimSpace(promptRaw)
	optA := strings.TrimSpace(optARaw)
	optB := strings.TrimSpace(optBRaw)
	optC := strings.TrimSpace(optCRaw)
	optD := strings.TrimSpace(optDRaw)

	if prompt == "" {
		return normalizedQuestionPayload{}, ErrInvalidQuestion
	}
	switch qType {
	case models.QuestionTypeTrueFalse:
		if optA == "" {
			optA = "Đúng"
		}
		if optB == "" {
			optB = "Sai"
		}
		optC = ""
		optD = ""
	case models.QuestionTypeShortAnswer:
		optA, optB, optC, optD = "", "", "", ""
	default:
		if optA == "" || optB == "" || optC == "" || optD == "" {
			return normalizedQuestionPayload{}, ErrInvalidQuestion
		}
	}

	correctOpt, ok := models.NormalizeAnswerInput(qType, correctRaw)
	if !ok {
		return normalizedQuestionPayload{}, ErrInvalidCorrectOpt
	}

	mediaURL, mediaType, ok := models.ValidateMediaFields(mediaURLRaw, mediaTypeRaw)
	if !ok {
		return normalizedQuestionPayload{}, apperror.ErrInvalidMediaURL
	}

	explanation := utils.TruncateRunes(explanationRaw, 2000)
	groupKey := utils.TruncateRunes(strings.TrimSpace(groupKeyRaw), 64)
	passageText := utils.TruncateRunes(strings.TrimSpace(passageRaw), 8000)

	pts := points
	if pts <= 0 {
		pts = 1.0
	}

	return normalizedQuestionPayload{
		Difficulty:    diff,
		QuestionType:  qType,
		GroupKey:      groupKey,
		PassageText:   passageText,
		Prompt:        prompt,
		OptionA:       optA,
		OptionB:       optB,
		OptionC:       optC,
		OptionD:       optD,
		CorrectOption: correctOpt,
		Points:        pts,
		Explanation:   explanation,
		MediaURL:      mediaURL,
		MediaType:     mediaType,
	}, nil
}

func normalizeDifficulty(raw string) (string, error) {
	d := strings.ToLower(strings.TrimSpace(raw))
	if d == "" {
		return models.DifficultyMedium, nil
	}
	if d != models.DifficultyEasy && d != models.DifficultyMedium && d != models.DifficultyHard {
		return "", ErrInvalidDifficulty
	}
	return d, nil
}

type ExamService interface {
	CreateExam(ctx context.Context, teacherID uint, req dto.CreateExamRequest) (*models.Exam, error)
	CloneExam(ctx context.Context, teacherID, sourceExamID uint, req dto.CloneExamRequest) (*models.Exam, error)
	GetExam(ctx context.Context, teacherID, examID uint) (*models.Exam, error)
	ListExams(ctx context.Context, teacherID uint, query dto.TeacherExamsListQuery) ([]models.Exam, int64, string, error)
	UpdateExam(ctx context.Context, teacherID, examID uint, req dto.UpdateExamRequest) (*models.Exam, error)
	SetExamShared(ctx context.Context, teacherID, examID uint, isShared bool) (*models.Exam, error)
	DeleteExam(ctx context.Context, teacherID, examID uint) error
	PublishExam(ctx context.Context, teacherID, examID uint) (*models.Exam, error)

	AddQuestions(ctx context.Context, teacherID, examID uint, questions []dto.QuestionDTO) ([]models.Question, error)
	UpdateQuestion(ctx context.Context, teacherID, questionID uint, q dto.QuestionDTO) (*models.Question, error)
	DeleteQuestion(ctx context.Context, teacherID, questionID uint) error
	ListReusableQuestions(ctx context.Context, teacherID uint, query dto.TeacherQuestionsListQuery) ([]dto.TeacherReusableQuestionItem, int64, error)
	CopyQuestionsToExam(ctx context.Context, teacherID, targetExamID uint, req dto.CopyQuestionsRequest) ([]models.Question, error)
	RandomDrawQuestions(ctx context.Context, teacherID, examID uint, req dto.RandomDrawQuestionsRequest) (*dto.RandomDrawQuestionsResponse, error)

	ListQuestionBank(ctx context.Context, teacherID uint, query dto.QuestionBankListQuery) ([]models.QuestionBankItem, int64, []string, string, error)
	CreateQuestionBankItem(ctx context.Context, teacherID uint, req dto.QuestionBankItemDTO) (*models.QuestionBankItem, error)
	BulkCreateQuestionBankItems(ctx context.Context, teacherID uint, items []dto.QuestionBankItemDTO) ([]models.QuestionBankItem, error)
	UpdateQuestionBankItem(ctx context.Context, teacherID, itemID uint, req dto.QuestionBankItemDTO) (*models.QuestionBankItem, error)
	SetQuestionBankItemShared(ctx context.Context, teacherID, itemID uint, isShared bool) (*models.QuestionBankItem, error)
	DeleteQuestionBankItem(ctx context.Context, teacherID, itemID uint) error
	SaveExamQuestionsToBank(ctx context.Context, teacherID, examID uint, req dto.SaveExamQuestionsToBankRequest) ([]models.QuestionBankItem, error)

	GetResults(ctx context.Context, teacherID, examID uint) (*dto.ExamResultsResponse, error)
	GetLiveMonitor(ctx context.Context, teacherID, examID uint) (*dto.ExamLiveMonitorResponse, error)
	GetAttemptDetail(ctx context.Context, teacherID, attemptID uint) (*dto.TeacherAttemptDetailResponse, error)
	ExportResultsCSV(ctx context.Context, teacherID, examID uint) ([]byte, string, error)

	UpdateAttemptScore(ctx context.Context, teacherID, attemptID uint, req dto.UpdateScoreRequest) (*models.ExamAttempt, error)
	ExtendAttemptTime(ctx context.Context, teacherID, attemptID uint, req dto.ExtendAttemptTimeRequest) (*dto.ExtendAttemptTimeResponse, error)
	ForceSubmitAttempt(ctx context.Context, teacherID, attemptID uint, req dto.ForceSubmitAttemptRequest) (*models.ExamAttempt, error)
	ResetAttempt(ctx context.Context, teacherID, attemptID uint) error

	ListStudents(ctx context.Context, teacherID uint, query dto.StudentListQuery) ([]dto.StudentListItem, int64, error)
	CreateStudent(ctx context.Context, teacherID uint, req dto.CreateStudentRequest) (*models.User, error)
	UpdateStudent(ctx context.Context, teacherID uint, isAdmin bool, studentID uint, req dto.UpdateStudentRequest) (*models.User, error)
	ResetStudentPassword(ctx context.Context, teacherID uint, isAdmin bool, studentID uint) (*dto.ResetStudentPasswordResponse, error)
	DeleteStudent(ctx context.Context, teacherID uint, isAdmin bool, studentID uint) error

	GetAuditLogs(ctx context.Context, teacherID uint, query dto.PaginationQuery) (*dto.AuditLogsResponse, error)
	SetEventPublisher(pub sse.Publisher)
	SetSessionDisconnector(d sse.Disconnector)
}

type examService struct {
	examRepo repository.ExamRepository
	userRepo repository.UserRepository
	notifSvc NotificationService
	ssePub   sse.Publisher
	sseDisc  sse.Disconnector
}

func (s *examService) SetEventPublisher(pub sse.Publisher) {
	s.ssePub = pub
}

func (s *examService) SetSessionDisconnector(d sse.Disconnector) {
	s.sseDisc = d
}

func NewExamService(
	examRepo repository.ExamRepository,
	userRepo repository.UserRepository,
	notifSvc NotificationService,
) ExamService {
	return &examService{
		examRepo: examRepo,
		userRepo: userRepo,
		notifSvc: notifSvc,
	}
}

func (s *examService) CreateExam(ctx context.Context, teacherID uint, req dto.CreateExamRequest) (*models.Exam, error) {
	title := strings.TrimSpace(req.Title)
	if title == "" {
		return nil, ErrInvalidTitle
	}
	if !req.EndTime.After(req.StartTime) {
		return nil, ErrInvalidTimeRange
	}

	duration := req.Duration
	if duration <= 0 && req.DurationMinutes > 0 {
		duration = req.DurationMinutes
	}
	if duration <= 0 {
		return nil, ErrInvalidDuration
	}

	var classroomID *uint
	if req.ClassroomID != nil && *req.ClassroomID > 0 {
		cls, err := s.examRepo.FindClassroomByID(ctx, *req.ClassroomID)
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, ErrInvalidClassroom
			}
			return nil, fmt.Errorf("failed to find classroom: %w", err)
		}
		if cls.TeacherID != teacherID {
			return nil, ErrInvalidClassroom
		}
		classroomID = req.ClassroomID
	}

	desc := strings.TrimSpace(req.Description)
	accessPwd := strings.TrimSpace(req.AccessPassword)
	examMode := models.SafeExamMode(req.ExamMode)
	maxAttempts := 1
	if examMode == models.ExamModePractice {
		if req.MaxAttempts != nil {
			maxAttempts = *req.MaxAttempts
		} else {
			maxAttempts = 0 // unlimited by default for practice exams
		}
	}
	shuffleQuestions := true
	if req.ShuffleQuestions != nil {
		shuffleQuestions = *req.ShuffleQuestions
	}
	shuffleOptions := false
	if req.ShuffleOptions != nil {
		shuffleOptions = *req.ShuffleOptions
	}
	partialCredit := false
	if req.PartialCredit != nil {
		partialCredit = *req.PartialCredit
	}
	dynamicCount := 0
	if req.DynamicQuestionCount != nil && *req.DynamicQuestionCount > 0 {
		dynamicCount = *req.DynamicQuestionCount
	}
	dynEasy, dynMed, dynHard := 0, 0, 0
	if req.DynamicEasyCount != nil && *req.DynamicEasyCount > 0 {
		dynEasy = *req.DynamicEasyCount
	}
	if req.DynamicMediumCount != nil && *req.DynamicMediumCount > 0 {
		dynMed = *req.DynamicMediumCount
	}
	if req.DynamicHardCount != nil && *req.DynamicHardCount > 0 {
		dynHard = *req.DynamicHardCount
	}
	isShared := false
	if req.IsShared != nil {
		isShared = *req.IsShared
	}
	for attempt := 0; attempt < maxCodeGenerateAttempts; attempt++ {
		exam := models.Exam{
			TeacherID:            teacherID,
			ExamCode:             utils.GenerateExamCode(),
			Title:                title,
			Description:          desc,
			Duration:             duration,
			StartTime:            req.StartTime,
			EndTime:              req.EndTime,
			Status:               "draft",
			ExamMode:             examMode,
			MaxAttempts:          maxAttempts,
			AccessPassword:       accessPwd,
			ShuffleQuestions:     shuffleQuestions,
			ShuffleOptions:       shuffleOptions,
			PartialCredit:        partialCredit,
			DynamicQuestionCount: dynamicCount,
			DynamicEasyCount:     dynEasy,
			DynamicMediumCount:   dynMed,
			DynamicHardCount:     dynHard,
			IsShared:             isShared,
			ClassroomID:          classroomID,
		}
		if err := s.examRepo.CreateExam(ctx, &exam); err != nil {
			if isUniqueConstraintError(err) {
				continue
			}
			return nil, err
		}
		exam.ExposePasswordForTeacher()
		return &exam, nil
	}
	return nil, apperror.ErrCodeGenerationFailed
}

func (s *examService) CloneExam(ctx context.Context, teacherID, sourceExamID uint, req dto.CloneExamRequest) (*models.Exam, error) {
	src, err := s.examRepo.FindExamByID(ctx, sourceExamID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find source exam: %w", err)
	}
	if src.TeacherID != teacherID {
		if !src.IsShared {
			return nil, ErrExamNotFound
		}
		viewer, vErr := s.userRepo.FindByID(ctx, teacherID)
		if vErr != nil || viewer == nil {
			return nil, ErrExamNotFound
		}
		owner, oErr := s.userRepo.FindByID(ctx, src.TeacherID)
		if oErr != nil || owner == nil || !utils.SameDepartment(viewer.Department, owner.Department) {
			return nil, ErrExamNotFound
		}
	}

	title := utils.TruncateRunes("[Bản sao] "+strings.TrimSpace(src.Title), 200)
	if req.Title != nil {
		trimmed := strings.TrimSpace(*req.Title)
		if trimmed == "" {
			return nil, ErrInvalidTitle
		}
		title = trimmed
	}

	description := src.Description
	if req.Description != nil {
		description = strings.TrimSpace(*req.Description)
	}

	duration := src.Duration
	if req.Duration != nil {
		if *req.Duration <= 0 {
			return nil, ErrInvalidDuration
		}
		duration = *req.Duration
	} else if req.DurationMinutes != nil {
		if *req.DurationMinutes <= 0 {
			return nil, ErrInvalidDuration
		}
		duration = *req.DurationMinutes
	}
	if duration <= 0 {
		return nil, ErrInvalidDuration
	}

	startTime := src.StartTime
	endTime := src.EndTime
	if req.StartTime != nil {
		startTime = *req.StartTime
	}
	if req.EndTime != nil {
		endTime = *req.EndTime
	}
	if req.StartTime == nil && req.EndTime == nil {
		now := time.Now()
		if !startTime.After(now) || !endTime.After(now) {
			window := src.EndTime.Sub(src.StartTime)
			minWindow := time.Duration(duration) * time.Minute
			if window < minWindow {
				window = minWindow
			}
			if window < time.Hour {
				window = 7 * 24 * time.Hour
			}
			startTime = now.Add(10 * time.Minute)
			endTime = startTime.Add(window)
		}
	}
	if !endTime.After(startTime) {
		return nil, ErrInvalidTimeRange
	}

	var classroomID *uint
	if req.ClassroomID != nil {
		if *req.ClassroomID > 0 {
			cls, err := s.examRepo.FindClassroomByID(ctx, *req.ClassroomID)
			if err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return nil, ErrInvalidClassroom
				}
				return nil, fmt.Errorf("failed to find classroom: %w", err)
			}
			if cls.TeacherID != teacherID {
				return nil, ErrInvalidClassroom
			}
			v := *req.ClassroomID
			classroomID = &v
		}
	} else if src.ClassroomID != nil {
		if cls, err := s.examRepo.FindClassroomByID(ctx, *src.ClassroomID); err == nil && cls != nil && cls.TeacherID == teacherID {
			v := *src.ClassroomID
			classroomID = &v
		}
	}

	clonePwd := ""
	if req.AccessPassword != nil {
		clonePwd = strings.TrimSpace(*req.AccessPassword)
	}
	examMode := models.SafeExamMode(src.ExamMode)
	if req.ExamMode != nil {
		examMode = models.SafeExamMode(*req.ExamMode)
	}
	maxAttempts := src.MaxAttempts
	if examMode == models.ExamModeOfficial {
		maxAttempts = 1
	} else if req.MaxAttempts != nil {
		maxAttempts = *req.MaxAttempts
	}
	shuffleQuestions := src.ShuffleQuestions
	if req.ShuffleQuestions != nil {
		shuffleQuestions = *req.ShuffleQuestions
	}
	shuffleOptions := src.ShuffleOptions
	if req.ShuffleOptions != nil {
		shuffleOptions = *req.ShuffleOptions
	}
	partialCredit := src.PartialCredit
	if req.PartialCredit != nil {
		partialCredit = *req.PartialCredit
	}
	dynamicCount := src.DynamicQuestionCount
	if req.DynamicQuestionCount != nil && *req.DynamicQuestionCount >= 0 {
		dynamicCount = *req.DynamicQuestionCount
	}
	dynEasy := src.DynamicEasyCount
	if req.DynamicEasyCount != nil && *req.DynamicEasyCount >= 0 {
		dynEasy = *req.DynamicEasyCount
	}
	dynMed := src.DynamicMediumCount
	if req.DynamicMediumCount != nil && *req.DynamicMediumCount >= 0 {
		dynMed = *req.DynamicMediumCount
	}
	dynHard := src.DynamicHardCount
	if req.DynamicHardCount != nil && *req.DynamicHardCount >= 0 {
		dynHard = *req.DynamicHardCount
	}
	isShared := false
	if req.IsShared != nil {
		isShared = *req.IsShared
	}

	for attempt := 0; attempt < maxCodeGenerateAttempts; attempt++ {
		clone := &models.Exam{
			TeacherID:            teacherID,
			ExamCode:             utils.GenerateExamCode(),
			Title:                title,
			Description:          description,
			Duration:             duration,
			StartTime:            startTime,
			EndTime:              endTime,
			Status:               "draft",
			ExamMode:             examMode,
			MaxAttempts:          maxAttempts,
			AccessPassword:       clonePwd,
			ShuffleQuestions:     shuffleQuestions,
			ShuffleOptions:       shuffleOptions,
			PartialCredit:        partialCredit,
			DynamicQuestionCount: dynamicCount,
			DynamicEasyCount:     dynEasy,
			DynamicMediumCount:   dynMed,
			DynamicHardCount:     dynHard,
			IsShared:             isShared,
			ClassroomID:          classroomID,
		}
		created, err := s.examRepo.CloneExamAtomic(ctx, teacherID, sourceExamID, clone)
		if err != nil {
			if isUniqueConstraintError(err) {
				continue
			}
			return nil, err
		}
		created.ExposePasswordForTeacher()
		return created, nil
	}
	return nil, apperror.ErrCodeGenerationFailed
}

func (s *examService) GetExam(ctx context.Context, teacherID, examID uint) (*models.Exam, error) {
	exam, err := s.examRepo.FindExamByIDWithQuestions(ctx, examID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, ErrExamNotFound
	}
	if count, err := s.examRepo.CountAttemptsByExamID(ctx, exam.ID); err == nil {
		exam.AttemptCount = count
	}
	exam.ExposePasswordForTeacher()
	return exam, nil
}

func (s *examService) ListExams(ctx context.Context, teacherID uint, query dto.TeacherExamsListQuery) ([]models.Exam, int64, string, error) {
	query.Normalize(20)
	scope := strings.ToLower(strings.TrimSpace(query.Scope))
	if scope == "department" {
		return s.examRepo.ListSharedDepartmentExamsPaginated(ctx, teacherID, query.Page, query.EffectivePageSize())
	}

	exams, total, err := s.examRepo.ListExamsByTeacherPaginated(ctx, teacherID, query.Page, query.EffectivePageSize())
	if err != nil {
		return nil, 0, "", err
	}
	dept := ""
	if me, uErr := s.userRepo.FindByID(ctx, teacherID); uErr == nil && me != nil {
		dept = strings.TrimSpace(me.Department)
	}
	if len(exams) > 0 {
		ids := make([]uint, len(exams))
		for i := range exams {
			ids[i] = exams[i].ID
			exams[i].ExposePasswordForTeacher()
		}
		if counts, cErr := s.examRepo.CountAttemptsByExamIDs(ctx, ids); cErr == nil {
			for i := range exams {
				exams[i].AttemptCount = counts[exams[i].ID]
			}
		}
		if qStats, qErr := s.examRepo.GetQuestionStatsByExamIDs(ctx, ids); qErr == nil {
			for i := range exams {
				exams[i].QuestionCount = qStats[exams[i].ID].Count
			}
		}
	}
	return exams, total, dept, nil
}

func (s *examService) UpdateExam(ctx context.Context, teacherID, examID uint, req dto.UpdateExamRequest) (*models.Exam, error) {
	exam, err := s.examRepo.FindExamByID(ctx, examID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, ErrExamNotFound
	}
	if exam.Status == "published" && time.Now().After(exam.EndTime) {
		return nil, apperror.ErrExamEndedLocked
	}

	updates := map[string]interface{}{}
	if req.Title != nil {
		title := strings.TrimSpace(*req.Title)
		if title == "" {
			return nil, ErrInvalidTitle
		}
		updates["title"] = title
	}
	if req.Description != nil {
		updates["description"] = strings.TrimSpace(*req.Description)
	}
	if req.Duration != nil {
		if *req.Duration <= 0 {
			return nil, ErrInvalidDuration
		}
		updates["duration"] = *req.Duration
	} else if req.DurationMinutes != nil {
		if *req.DurationMinutes <= 0 {
			return nil, ErrInvalidDuration
		}
		updates["duration"] = *req.DurationMinutes
	}

	effectiveStart := exam.StartTime
	effectiveEnd := exam.EndTime
	if req.StartTime != nil {
		effectiveStart = *req.StartTime
		updates["start_time"] = *req.StartTime
	}
	if req.EndTime != nil {
		effectiveEnd = *req.EndTime
		updates["end_time"] = *req.EndTime
	}
	if !effectiveEnd.After(effectiveStart) {
		return nil, ErrInvalidTimeRange
	}

	var checkPublish bool
	if req.Status != nil {
		status := strings.ToLower(strings.TrimSpace(*req.Status))
		if status != "draft" && status != "published" {
			return nil, ErrInvalidExamStatus
		}
		if status == "published" {
			checkPublish = true
		}
		updates["status"] = status
	}
	if req.ClassroomID != nil {
		if *req.ClassroomID == 0 {
			updates["classroom_id"] = nil
		} else {
			cls, err := s.examRepo.FindClassroomByID(ctx, *req.ClassroomID)
			if err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return nil, ErrInvalidClassroom
				}
				return nil, fmt.Errorf("failed to find classroom: %w", err)
			}
			if cls.TeacherID != teacherID {
				return nil, ErrInvalidClassroom
			}
			updates["classroom_id"] = *req.ClassroomID
		}
	}

	if req.AccessPassword != nil {
		updates["access_password"] = strings.TrimSpace(*req.AccessPassword)
	}
	if req.ExamMode != nil {
		mode := models.SafeExamMode(*req.ExamMode)
		updates["exam_mode"] = mode
		if mode == models.ExamModeOfficial {
			updates["max_attempts"] = 1
		}
	}
	if req.MaxAttempts != nil {
		effMode := models.SafeExamMode(exam.ExamMode)
		if req.ExamMode != nil {
			effMode = models.SafeExamMode(*req.ExamMode)
		}
		if effMode == models.ExamModePractice {
			updates["max_attempts"] = *req.MaxAttempts
		} else {
			updates["max_attempts"] = 1
		}
	}
	if req.ShuffleQuestions != nil {
		updates["shuffle_questions"] = *req.ShuffleQuestions
	}
	if req.ShuffleOptions != nil {
		updates["shuffle_options"] = *req.ShuffleOptions
	}
	if req.PartialCredit != nil {
		updates["partial_credit"] = *req.PartialCredit
	}
	if req.DynamicQuestionCount != nil {
		updates["dynamic_question_count"] = *req.DynamicQuestionCount
	}
	if req.DynamicEasyCount != nil {
		updates["dynamic_easy_count"] = *req.DynamicEasyCount
	}
	if req.DynamicMediumCount != nil {
		updates["dynamic_medium_count"] = *req.DynamicMediumCount
	}
	if req.DynamicHardCount != nil {
		updates["dynamic_hard_count"] = *req.DynamicHardCount
	}
	if req.IsShared != nil {
		updates["is_shared"] = *req.IsShared
	}

	if len(updates) == 0 && exam.Status == "draft" {
		exam.ExposePasswordForTeacher()
		return exam, nil
	}
	updated, err := s.examRepo.UpdateExamAtomic(ctx, teacherID, examID, updates, checkPublish)
	if err != nil {
		return nil, err
	}
	updated.ExposePasswordForTeacher()
	return updated, nil
}

func (s *examService) SetExamShared(ctx context.Context, teacherID, examID uint, isShared bool) (*models.Exam, error) {
	updated, err := s.examRepo.SetExamShared(ctx, teacherID, examID, isShared)
	if err != nil {
		return nil, err
	}
	updated.ExposePasswordForTeacher()
	return updated, nil
}

func (s *examService) DeleteExam(ctx context.Context, teacherID, examID uint) error {
	return s.examRepo.DeleteExamAtomic(ctx, teacherID, examID)
}

func (s *examService) PublishExam(ctx context.Context, teacherID, examID uint) (*models.Exam, error) {
	published, err := s.examRepo.PublishExamAtomic(ctx, teacherID, examID)
	if err != nil {
		return nil, err
	}
	published.ExposePasswordForTeacher()
	return published, nil
}

func (s *examService) AddQuestions(ctx context.Context, teacherID, examID uint, questionsDTO []dto.QuestionDTO) ([]models.Question, error) {
	if len(questionsDTO) == 0 {
		return nil, ErrEmptyQuestions
	}

	questions := make([]models.Question, 0, len(questionsDTO))
	for _, q := range questionsDTO {
		norm, err := normalizeQuestionFields(
			q.Difficulty, q.QuestionType, q.GroupKey, q.PassageText, q.Prompt, q.OptionA, q.OptionB, q.OptionC, q.OptionD,
			q.CorrectOption, q.Explanation, q.MediaURL, q.MediaType, q.Points,
		)
		if err != nil {
			return nil, err
		}
		questions = append(questions, models.Question{
			ExamID:        examID,
			Difficulty:    norm.Difficulty,
			QuestionType:  norm.QuestionType,
			GroupKey:      norm.GroupKey,
			PassageText:   norm.PassageText,
			Prompt:        norm.Prompt,
			OptionA:       norm.OptionA,
			OptionB:       norm.OptionB,
			OptionC:       norm.OptionC,
			OptionD:       norm.OptionD,
			CorrectOption: norm.CorrectOption,
			Points:        norm.Points,
			Explanation:   norm.Explanation,
			MediaURL:      norm.MediaURL,
			MediaType:     norm.MediaType,
		})
	}

	return s.examRepo.AddQuestionsIfDraft(ctx, teacherID, examID, questions)
}

func (s *examService) UpdateQuestion(ctx context.Context, teacherID, questionID uint, qDTO dto.QuestionDTO) (*models.Question, error) {
	norm, err := normalizeQuestionFields(
		qDTO.Difficulty, qDTO.QuestionType, qDTO.GroupKey, qDTO.PassageText, qDTO.Prompt, qDTO.OptionA, qDTO.OptionB, qDTO.OptionC, qDTO.OptionD,
		qDTO.CorrectOption, qDTO.Explanation, qDTO.MediaURL, qDTO.MediaType, qDTO.Points,
	)
	if err != nil {
		return nil, err
	}

	return s.examRepo.UpdateQuestionIfDraft(ctx, teacherID, questionID, func(q *models.Question) {
		if strings.TrimSpace(qDTO.Difficulty) != "" || q.Difficulty == "" {
			q.Difficulty = norm.Difficulty
		}
		q.QuestionType = norm.QuestionType
		q.GroupKey = norm.GroupKey
		q.PassageText = norm.PassageText
		q.Prompt = norm.Prompt
		q.OptionA = norm.OptionA
		q.OptionB = norm.OptionB
		q.OptionC = norm.OptionC
		q.OptionD = norm.OptionD
		q.CorrectOption = norm.CorrectOption
		q.Explanation = norm.Explanation
		q.MediaURL = norm.MediaURL
		q.MediaType = norm.MediaType
		if qDTO.Points > 0 {
			q.Points = norm.Points
		}
	})
}

func (s *examService) DeleteQuestion(ctx context.Context, teacherID, questionID uint) error {
	return s.examRepo.DeleteQuestionIfDraft(ctx, teacherID, questionID)
}

func (s *examService) ListReusableQuestions(ctx context.Context, teacherID uint, query dto.TeacherQuestionsListQuery) ([]dto.TeacherReusableQuestionItem, int64, error) {
	query.Normalize(20)
	rows, total, err := s.examRepo.ListReusableExamQuestions(ctx, teacherID, repository.ReusableQuestionFilter{
		Query:         query.Query,
		ExamID:        query.ExamID,
		ExcludeExamID: query.ExcludeExamID,
		Page:          query.Page,
		PageSize:      query.EffectivePageSize(),
	})
	if err != nil {
		return nil, 0, err
	}
	items := make([]dto.TeacherReusableQuestionItem, len(rows))
	for i, r := range rows {
		items[i] = dto.TeacherReusableQuestionItem{
			ID:            r.ID,
			ExamID:        r.ExamID,
			ExamCode:      r.ExamCode,
			ExamTitle:     r.ExamTitle,
			ExamStatus:    r.ExamStatus,
			SortOrder:     r.SortOrder,
			Difficulty:    models.NormalizeDifficultyLevel(r.Difficulty),
			QuestionType:  models.SafeQuestionType(r.QuestionType),
			GroupKey:      r.GroupKey,
			PassageText:   r.PassageText,
			Prompt:        r.Prompt,
			OptionA:       r.OptionA,
			OptionB:       r.OptionB,
			OptionC:       r.OptionC,
			OptionD:       r.OptionD,
			CorrectOption: r.CorrectOption,
			Points:        r.Points,
			Explanation:   r.Explanation,
			MediaURL:      r.MediaURL,
			MediaType:     r.MediaType,
			CreatedAt:     r.CreatedAt,
		}
	}
	return items, total, nil
}

func (s *examService) CopyQuestionsToExam(ctx context.Context, teacherID, targetExamID uint, req dto.CopyQuestionsRequest) ([]models.Question, error) {
	if len(req.QuestionIDs) == 0 && len(req.BankItemIDs) == 0 {
		return nil, ErrEmptyQuestions
	}
	return s.examRepo.CopyQuestionsToExamIfDraft(ctx, teacherID, targetExamID, req.QuestionIDs, req.BankItemIDs)
}

func (s *examService) RandomDrawQuestions(ctx context.Context, teacherID, examID uint, req dto.RandomDrawQuestionsRequest) (*dto.RandomDrawQuestionsResponse, error) {
	if req.EasyCount < 0 || req.MediumCount < 0 || req.HardCount < 0 || (req.EasyCount+req.MediumCount+req.HardCount) == 0 {
		return nil, apperror.ErrInvalidRandomDraw
	}
	res, err := s.examRepo.RandomDrawFromBankIfDraft(ctx, teacherID, examID, req.Category, req.EasyCount, req.MediumCount, req.HardCount, req.IncludeDepartmentShared)
	if err != nil {
		return nil, err
	}
	return &dto.RandomDrawQuestionsResponse{
		Questions:  res.Questions,
		AddedCount: len(res.Questions),
		Shortages: dto.RandomDrawShortages{
			Easy:   res.EasyShortage,
			Medium: res.MediumShortage,
			Hard:   res.HardShortage,
		},
	}, nil
}

func (s *examService) validateQuestionBankItemDTO(teacherID uint, q dto.QuestionBankItemDTO) (models.QuestionBankItem, error) {
	norm, err := normalizeQuestionFields(
		q.Difficulty, q.QuestionType, q.GroupKey, q.PassageText, q.Prompt, q.OptionA, q.OptionB, q.OptionC, q.OptionD,
		q.CorrectOption, q.Explanation, q.MediaURL, q.MediaType, q.Points,
	)
	if err != nil {
		return models.QuestionBankItem{}, err
	}
	cat := utils.TruncateRunes(q.Category, 120)
	isShared := false
	if q.IsShared != nil {
		isShared = *q.IsShared
	}
	return models.QuestionBankItem{
		TeacherID:     teacherID,
		Category:      cat,
		Difficulty:    norm.Difficulty,
		QuestionType:  norm.QuestionType,
		GroupKey:      norm.GroupKey,
		PassageText:   norm.PassageText,
		Prompt:        norm.Prompt,
		OptionA:       norm.OptionA,
		OptionB:       norm.OptionB,
		OptionC:       norm.OptionC,
		OptionD:       norm.OptionD,
		CorrectOption: norm.CorrectOption,
		Points:        norm.Points,
		Explanation:   norm.Explanation,
		MediaURL:      norm.MediaURL,
		MediaType:     norm.MediaType,
		IsShared:      isShared,
	}, nil
}

func (s *examService) ListQuestionBank(ctx context.Context, teacherID uint, query dto.QuestionBankListQuery) ([]models.QuestionBankItem, int64, []string, string, error) {
	query.Normalize(20)
	diff := ""
	if strings.TrimSpace(query.Difficulty) != "" {
		var err error
		diff, err = normalizeDifficulty(query.Difficulty)
		if err != nil {
			return nil, 0, nil, "", err
		}
	}
	return s.examRepo.ListQuestionBankItems(ctx, teacherID, repository.QuestionBankFilter{
		Query:      query.Query,
		Category:   query.Category,
		Difficulty: diff,
		Scope:      query.Scope,
		Page:       query.Page,
		PageSize:   query.EffectivePageSize(),
	})
}

func (s *examService) CreateQuestionBankItem(ctx context.Context, teacherID uint, req dto.QuestionBankItemDTO) (*models.QuestionBankItem, error) {
	item, err := s.validateQuestionBankItemDTO(teacherID, req)
	if err != nil {
		return nil, err
	}
	if err := s.examRepo.CreateQuestionBankItem(ctx, &item); err != nil {
		return nil, err
	}
	return &item, nil
}

func (s *examService) BulkCreateQuestionBankItems(ctx context.Context, teacherID uint, reqItems []dto.QuestionBankItemDTO) ([]models.QuestionBankItem, error) {
	if len(reqItems) == 0 {
		return nil, ErrEmptyQuestions
	}
	items := make([]models.QuestionBankItem, 0, len(reqItems))
	for _, q := range reqItems {
		item, err := s.validateQuestionBankItemDTO(teacherID, q)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return s.examRepo.BulkCreateQuestionBankItems(ctx, items)
}

func (s *examService) UpdateQuestionBankItem(ctx context.Context, teacherID, itemID uint, req dto.QuestionBankItemDTO) (*models.QuestionBankItem, error) {
	validated, err := s.validateQuestionBankItemDTO(teacherID, req)
	if err != nil {
		return nil, err
	}
	return s.examRepo.UpdateQuestionBankItem(ctx, teacherID, itemID, func(item *models.QuestionBankItem) {
		item.Category = validated.Category
		item.Difficulty = validated.Difficulty
		item.QuestionType = validated.QuestionType
		item.GroupKey = validated.GroupKey
		item.PassageText = validated.PassageText
		item.Prompt = validated.Prompt
		item.OptionA = validated.OptionA
		item.OptionB = validated.OptionB
		item.OptionC = validated.OptionC
		item.OptionD = validated.OptionD
		item.CorrectOption = validated.CorrectOption
		item.Explanation = validated.Explanation
		item.MediaURL = validated.MediaURL
		item.MediaType = validated.MediaType
		if req.Points > 0 {
			item.Points = validated.Points
		}
		if req.IsShared != nil {
			item.IsShared = *req.IsShared
		}
	})
}

func (s *examService) SetQuestionBankItemShared(ctx context.Context, teacherID, itemID uint, isShared bool) (*models.QuestionBankItem, error) {
	return s.examRepo.SetQuestionBankItemShared(ctx, teacherID, itemID, isShared)
}

func (s *examService) DeleteQuestionBankItem(ctx context.Context, teacherID, itemID uint) error {
	return s.examRepo.DeleteQuestionBankItem(ctx, teacherID, itemID)
}

func (s *examService) SaveExamQuestionsToBank(ctx context.Context, teacherID, examID uint, req dto.SaveExamQuestionsToBankRequest) ([]models.QuestionBankItem, error) {
	diff, err := normalizeDifficulty(req.Difficulty)
	if err != nil {
		return nil, err
	}
	return s.examRepo.SaveExamQuestionsToBankAtomic(ctx, teacherID, examID, req.QuestionIDs, req.Category, diff)
}

func (s *examService) GetResults(ctx context.Context, teacherID, examID uint) (*dto.ExamResultsResponse, error) {
	exam, err := s.examRepo.FindExamByID(ctx, examID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, ErrExamNotFound
	}

	attempts, err := s.examRepo.ListAttemptsByExamID(ctx, examID)
	if err != nil {
		return nil, err
	}

	questions, err := s.examRepo.GetQuestionsByExamID(ctx, examID)
	if err != nil {
		return nil, fmt.Errorf("failed to load exam questions: %w", err)
	}
	var totalPoints float64
	for _, q := range questions {
		totalPoints += q.Points
	}

	stats := dto.ExamResultsStatistics{TotalStudents: len(attempts)}
	resultsList := make([]dto.ExamResultItem, 0, len(attempts))
	var completed []models.ExamAttempt
	for _, a := range attempts {
		if a.Status == "completed" {
			completed = append(completed, a)
		}

		resultsList = append(resultsList, dto.ExamResultItem{
			AttemptID:      a.ID,
			UserID:         a.UserID,
			StudentID:      a.UserID,
			FullName:       a.User.FullName,
			StudentName:    a.User.FullName,
			StudentCode:    a.User.StudentCode,
			Email:          a.User.Email,
			StudentEmail:   a.User.Email,
			Status:         a.Status,
			Score:          a.Score,
			TeacherNote:    a.TeacherNote,
			ViolationCount: a.ViolationCount,
			ExtraMinutes:   a.ExtraMinutes,
			CorrectCount:   a.CorrectCount,
			WrongCount:     a.WrongCount,
			StartedAt:      a.StartedAt,
			SubmittedAt:    a.SubmittedAt,
		})
	}

	if len(completed) > 0 {
		sum := 0.0
		stats.MaxScore = completed[0].Score
		stats.MinScore = completed[0].Score
		for _, r := range completed {
			sum += r.Score
			if r.Score > stats.MaxScore {
				stats.MaxScore = r.Score
			}
			if r.Score < stats.MinScore {
				stats.MinScore = r.Score
			}
		}
		stats.AvgScore = sum / float64(len(completed))
	}

	// Build Item Analysis (per-question difficulty / accuracy metrics across completed attempts).
	completedAnswers, err := s.examRepo.GetCompletedAttemptAnswersByExamID(ctx, examID)
	if err != nil {
		return nil, fmt.Errorf("failed to load completed attempt answers: %w", err)
	}

	answersByQ := make(map[uint][]models.AttemptAnswer, len(questions))
	for _, a := range completedAnswers {
		answersByQ[a.QuestionID] = append(answersByQ[a.QuestionID], a)
	}

	totalCompleted := len(completed)
	// Track exact denominator per question for dynamic pool / difficulty matrix exams.
	assignedCountByQ := make(map[uint]int, len(questions))
	for _, att := range completed {
		assigned := models.ParseAssignedQuestionIDs(att.AssignedQuestionIDs)
		if len(assigned) == 0 {
			for _, q := range questions {
				assignedCountByQ[q.ID]++
			}
		} else {
			for _, qid := range assigned {
				assignedCountByQ[qid]++
			}
		}
	}

	analytics := make([]dto.QuestionAnalyticsItem, 0, len(questions))
	for _, q := range questions {
		qType := models.SafeQuestionType(q.QuestionType)
		var optCounts map[string]int
		if qType != models.QuestionTypeShortAnswer {
			optCounts = map[string]int{"A": 0, "B": 0}
			if qType != models.QuestionTypeTrueFalse {
				optCounts["C"] = 0
				optCounts["D"] = 0
			}
		} else {
			optCounts = map[string]int{}
		}

		shortCountsByLower := make(map[string]int)
		shortDisplayByLower := make(map[string]string)

		qAnswers := answersByQ[q.ID]
		correctCnt := 0
		answeredCnt := 0
		for _, a := range qAnswers {
			if a.IsCorrect {
				correctCnt++
			}
			if a.ChosenOption != nil && strings.TrimSpace(*a.ChosenOption) != "" {
				answeredCnt++
				if qType == models.QuestionTypeShortAnswer {
					ansText := models.NormalizeShortAnswer(*a.ChosenOption)
					if ansText != "" {
						low := strings.ToLower(ansText)
						if _, exists := shortDisplayByLower[low]; !exists {
							shortDisplayByLower[low] = ansText
						}
						shortCountsByLower[low]++
					}
				} else if canon, ok := models.CanonicalizeChoiceInput(*a.ChosenOption); ok && canon != "" {
					for _, tok := range strings.Split(canon, ",") {
						if _, exists := optCounts[tok]; exists {
							optCounts[tok]++
						}
					}
				}
			}
		}

		if qType == models.QuestionTypeShortAnswer && len(shortCountsByLower) > 0 {
			type shortEntry struct {
				label string
				count int
			}
			entries := make([]shortEntry, 0, len(shortCountsByLower))
			for low, cnt := range shortCountsByLower {
				entries = append(entries, shortEntry{label: shortDisplayByLower[low], count: cnt})
			}
			sort.Slice(entries, func(i, j int) bool {
				if entries[i].count != entries[j].count {
					return entries[i].count > entries[j].count
				}
				return entries[i].label < entries[j].label
			})
			limit := len(entries)
			if limit > 6 {
				limit = 6
			}
			for i := 0; i < limit; i++ {
				optCounts[entries[i].label] = entries[i].count
			}
		}

		denom := assignedCountByQ[q.ID]
		if denom == 0 && len(qAnswers) > 0 {
			denom = len(qAnswers)
		}
		if denom == 0 && totalCompleted == 0 {
			denom = 0
		}
		unansweredCnt := denom - answeredCnt
		if unansweredCnt < 0 {
			unansweredCnt = 0
		}
		wrongCnt := answeredCnt - correctCnt
		if wrongCnt < 0 {
			wrongCnt = 0
		}
		correctRate := 0.0
		if denom > 0 {
			correctRate = math.Round((float64(correctCnt)/float64(denom))*1000) / 10
		}

		analytics = append(analytics, dto.QuestionAnalyticsItem{
			QuestionID:      q.ID,
			SortOrder:       q.SortOrder,
			QuestionType:    qType,
			Prompt:          q.Prompt,
			CorrectOption:   q.CorrectOption,
			Points:          q.Points,
			TotalAttempts:   denom,
			CorrectCount:    correctCnt,
			WrongCount:      wrongCnt,
			UnansweredCount: unansweredCnt,
			CorrectRate:     correctRate,
			OptionCounts:    optCounts,
			NeedsReview:     denom > 0 && correctRate < 30.0,
		})
	}

	return &dto.ExamResultsResponse{
		Exam:        exam,
		TotalPoints: totalPoints,
		Statistics:  stats,
		Stats: dto.ExamResultsStatsSummary{
			TotalAttempts: len(attempts),
			Completed:     len(completed),
			AverageScore:  stats.AvgScore,
			HighestScore:  stats.MaxScore,
			LowestScore:   stats.MinScore,
		},
		Results:           resultsList,
		QuestionAnalytics: analytics,
	}, nil
}

func (s *examService) GetAttemptDetail(ctx context.Context, teacherID, attemptID uint) (*dto.TeacherAttemptDetailResponse, error) {
	attempt, err := s.examRepo.FindAttemptByID(ctx, attemptID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrAttemptNotFound
		}
		return nil, fmt.Errorf("failed to find attempt: %w", err)
	}

	exam, err := s.examRepo.FindExamByID(ctx, attempt.ExamID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrPermissionDenied
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, ErrPermissionDenied
	}

	studentSummary := dto.TeacherAttemptStudentSummary{ID: attempt.UserID}
	if student, err := s.userRepo.FindByIDUnscoped(ctx, attempt.UserID); err == nil && student != nil {
		studentSummary.FullName = student.FullName
		studentSummary.Email = student.Email
		studentSummary.StudentCode = student.StudentCode
	}

	questions, err := s.examRepo.GetQuestionsByExamID(ctx, attempt.ExamID)
	if err != nil {
		return nil, err
	}
	if assignedIDs := models.ParseAssignedQuestionIDs(attempt.AssignedQuestionIDs); len(assignedIDs) > 0 {
		byID := make(map[uint]models.Question, len(questions))
		for _, q := range questions {
			byID[q.ID] = q
		}
		subset := make([]models.Question, 0, len(assignedIDs))
		for _, qid := range assignedIDs {
			if q, ok := byID[qid]; ok {
				subset = append(subset, q)
			}
		}
		if len(subset) > 0 {
			questions = subset
		}
	}

	savedAnswers, err := s.examRepo.GetAttemptAnswers(ctx, attemptID)
	if err != nil {
		return nil, err
	}
	ansMap := make(map[uint]models.AttemptAnswer, len(savedAnswers))
	for _, a := range savedAnswers {
		ansMap[a.QuestionID] = a
	}

	isCompleted := attempt.Status == "completed"
	var totalPoints float64
	answers := make([]dto.ExamResultAnswerDetail, 0, len(questions))
	for _, q := range questions {
		totalPoints += q.Points
		cOpt := q.CorrectOption
		var expPtr *string
		if trimmedExp := strings.TrimSpace(q.Explanation); trimmedExp != "" {
			expVal := trimmedExp
			expPtr = &expVal
		}
		detail := dto.ExamResultAnswerDetail{
			QuestionID:    q.ID,
			Difficulty:    models.NormalizeDifficultyLevel(q.Difficulty),
			QuestionType:  models.SafeQuestionType(q.QuestionType),
			GroupKey:      q.GroupKey,
			PassageText:   q.PassageText,
			Prompt:        q.Prompt,
			OptionA:       q.OptionA,
			OptionB:       q.OptionB,
			OptionC:       q.OptionC,
			OptionD:       q.OptionD,
			CorrectOption: &cOpt,
			Points:        q.Points,
			Explanation:   expPtr,
			MediaURL:      q.MediaURL,
			MediaType:     q.MediaType,
		}
		ans, has := ansMap[q.ID]
		if has {
			detail.ChosenOption = ans.ChosenOption
		}
		if isCompleted {
			isCorrect := false
			var ptsAwarded float64
			if has {
				isCorrect = ans.IsCorrect
				ptsAwarded = ans.PointsAwarded
			}
			detail.IsCorrect = &isCorrect
			detail.PointsAwarded = &ptsAwarded
		}
		answers = append(answers, detail)
	}

	return &dto.TeacherAttemptDetailResponse{
		Attempt:     attempt,
		Student:     studentSummary,
		Exam:        exam,
		TotalPoints: totalPoints,
		Answers:     answers,
	}, nil
}

// sanitizeCSVCell neutralizes spreadsheet formula injection (OWASP CSV Injection)
// by prefixing cells starting with formula trigger characters (=, +, -, @, tab, CR) with a single quote.
func sanitizeCSVCell(val string) string {
	if val == "" {
		return val
	}
	first := val[0]
	if first == '=' || first == '+' || first == '-' || first == '@' || first == '\t' || first == '\r' {
		return "'" + val
	}
	trimmed := strings.TrimLeft(val, " \t\r\n")
	if len(trimmed) > 0 {
		switch trimmed[0] {
		case '=', '+', '-', '@':
			return "'" + val
		}
	}
	return val
}

func (s *examService) ExportResultsCSV(ctx context.Context, teacherID, examID uint) ([]byte, string, error) {
	exam, err := s.examRepo.FindExamByID(ctx, examID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, "", ErrExamNotFound
		}
		return nil, "", fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, "", ErrExamNotFound
	}

	attempts, err := s.examRepo.ListAttemptsByExamID(ctx, examID)
	if err != nil {
		return nil, "", err
	}
	_, maxPts, err := s.examRepo.GetQuestionStats(ctx, examID)
	if err != nil || maxPts <= 0 {
		maxPts = 10
	}

	var buf bytes.Buffer
	buf.Write([]byte{0xEF, 0xBB, 0xBF}) // UTF-8 BOM
	writer := csv.NewWriter(&buf)
	_ = writer.Write([]string{
		"Họ tên", "Mã SV", "Email", "Điểm số", "Thang điểm", "Quy đổi (Hệ 10)",
		"Xếp loại", "Trạng thái", "Số câu đúng", "Số câu sai", "Số lần vi phạm",
		"Gia hạn (+phút)", "Thời gian nộp", "Ghi chú",
	})

	for _, a := range attempts {
		isDone := a.Status == "completed"
		statusStr := "Đang làm"
		scoreStr := ""
		scaledStr := ""
		rankStr := ""
		if isDone {
			statusStr = "Đã nộp"
			scoreStr = fmt.Sprintf("%.2f", a.Score)
			s10 := math.Round(((a.Score/maxPts)*10)*100) / 100
			if s10 > 10 {
				s10 = 10
			}
			if s10 < 0 {
				s10 = 0
			}
			scaledStr = fmt.Sprintf("%.2f", s10)
			switch {
			case s10 >= 8.5:
				rankStr = "Xuất sắc (A)"
			case s10 >= 7.0:
				rankStr = "Giỏi (B)"
			case s10 >= 5.5:
				rankStr = "Khá (C)"
			case s10 >= 4.0:
				rankStr = "Trung bình (D)"
			default:
				rankStr = "Chưa đạt (F)"
			}
		}
		submittedAtStr := ""
		if a.SubmittedAt != nil {
			submittedAtStr = a.SubmittedAt.Format("02/01/2006 15:04:05")
		}
		_ = writer.Write([]string{
			sanitizeCSVCell(a.User.FullName),
			sanitizeCSVCell(a.User.StudentCode),
			sanitizeCSVCell(a.User.Email),
			scoreStr,
			fmt.Sprintf("%.2f", maxPts),
			scaledStr,
			sanitizeCSVCell(rankStr),
			sanitizeCSVCell(statusStr),
			fmt.Sprintf("%d", a.CorrectCount),
			fmt.Sprintf("%d", a.WrongCount),
			fmt.Sprintf("%d", a.ViolationCount),
			fmt.Sprintf("%d", a.ExtraMinutes),
			sanitizeCSVCell(submittedAtStr),
			sanitizeCSVCell(a.TeacherNote),
		})
	}
	writer.Flush()

	fileName := fmt.Sprintf("bang-diem-%s-%s.csv", exam.ExamCode, time.Now().Format("20060102-150405"))
	return buf.Bytes(), fileName, nil
}

func (s *examService) UpdateAttemptScore(ctx context.Context, teacherID, attemptID uint, req dto.UpdateScoreRequest) (*models.ExamAttempt, error) {
	if req.Score == nil || *req.Score < 0 {
		return nil, ErrInvalidScore
	}

	newScore := *req.Score
	note := strings.TrimSpace(req.TeacherNote)
	if note == "" {
		note = strings.TrimSpace(req.Note)
	}

	updated, examTitle, err := s.examRepo.UpdateAttemptScoreAtomic(ctx, teacherID, attemptID, newScore, note)
	if err != nil {
		return nil, err
	}

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
			UserID:    updated.UserID,
			Title:     "Cập nhật điểm thi",
			Message:   fmt.Sprintf("Giảng viên đã hiệu chỉnh điểm thi của bạn trên đề thi \"%s\" thành %.2f điểm.", examTitle, newScore),
			TargetURL: fmt.Sprintf("/student/history/%d", updated.ID),
		})
	}

	return updated, nil
}

func (s *examService) GetLiveMonitor(ctx context.Context, teacherID, examID uint) (*dto.ExamLiveMonitorResponse, error) {
	exam, err := s.examRepo.FindExamByID(ctx, examID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.TeacherID != teacherID {
		return nil, ErrExamNotFound
	}

	qCount, _, err := s.examRepo.GetQuestionStats(ctx, examID)
	if err != nil {
		return nil, fmt.Errorf("failed to count exam questions: %w", err)
	}

	attempts, err := s.examRepo.ListAttemptsByExamID(ctx, examID)
	if err != nil {
		return nil, err
	}

	attemptIDs := make([]uint, 0, len(attempts))
	for _, a := range attempts {
		attemptIDs = append(attemptIDs, a.ID)
	}
	answeredMap, err := s.examRepo.CountAnsweredByAttemptIDs(ctx, attemptIDs)
	if err != nil {
		return nil, fmt.Errorf("failed to count answered questions: %w", err)
	}

	now := time.Now()
	summary := dto.LiveMonitorSummary{TotalAttempts: len(attempts)}
	items := make([]dto.LiveMonitorAttemptItem, 0, len(attempts))
	for _, a := range attempts {
		deadline := models.AttemptDeadlineWithExtra(a.StartedAt, exam.Duration, a.ExtraMinutes, exam.EndTime)
		remaining := int64(0)
		if a.Status == "in_progress" {
			summary.InProgress++
			remaining = int64(deadline.Sub(now).Seconds())
			if remaining < 0 {
				remaining = 0
			}
		} else if a.Status == "completed" {
			summary.Completed++
		}
		if a.ViolationCount > 0 {
			summary.FlaggedViolations++
		}

		items = append(items, dto.LiveMonitorAttemptItem{
			AttemptID:        a.ID,
			StudentID:        a.UserID,
			FullName:         a.User.FullName,
			Email:            a.User.Email,
			StudentCode:      a.User.StudentCode,
			AvatarURL:        a.User.AvatarURL,
			Status:           a.Status,
			AnsweredCount:    answeredMap[a.ID],
			TotalQuestions:   int(qCount),
			ViolationCount:   a.ViolationCount,
			ExtraMinutes:     a.ExtraMinutes,
			RemainingSeconds: remaining,
			Deadline:         deadline,
			StartedAt:        a.StartedAt,
			LastSavedAt:      a.LastSavedAt,
			SubmittedAt:      a.SubmittedAt,
			Score:            a.Score,
			TeacherNote:      a.TeacherNote,
		})
	}

	return &dto.ExamLiveMonitorResponse{
		ServerTime:     now,
		ExamID:         exam.ID,
		ExamCode:       exam.ExamCode,
		ExamTitle:      exam.Title,
		Duration:       exam.Duration,
		StartTime:      exam.StartTime,
		EndTime:        exam.EndTime,
		TotalQuestions: int(qCount),
		Summary:        summary,
		Attempts:       items,
	}, nil
}

func (s *examService) ExtendAttemptTime(ctx context.Context, teacherID, attemptID uint, req dto.ExtendAttemptTimeRequest) (*dto.ExtendAttemptTimeResponse, error) {
	if req.ExtraMinutes < 1 || req.ExtraMinutes > 120 {
		return nil, apperror.ErrInvalidExtraMinutes
	}
	attempt, exam, err := s.examRepo.ExtendAttemptTimeAtomic(ctx, teacherID, attemptID, req.ExtraMinutes, req.Reason)
	if err != nil {
		return nil, err
	}

	now := time.Now()
	deadline := models.AttemptDeadlineWithExtra(attempt.StartedAt, exam.Duration, attempt.ExtraMinutes, exam.EndTime)
	remaining := int64(deadline.Sub(now).Seconds())
	if remaining < 0 {
		remaining = 0
	}

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
			UserID:    attempt.UserID,
			Title:     "Được gia hạn thời gian làm bài",
			Message:   fmt.Sprintf("Giảng viên đã gia hạn thêm +%d phút (tổng +%d phút) cho bài thi \"%s\".", req.ExtraMinutes, attempt.ExtraMinutes, exam.Title),
			TargetURL: fmt.Sprintf("/student/exam/%d/take", exam.ID),
		})
	}

	resp := &dto.ExtendAttemptTimeResponse{
		AttemptID:        attempt.ID,
		ExtraMinutes:     attempt.ExtraMinutes,
		Deadline:         deadline,
		RemainingSeconds: remaining,
	}
	if s.ssePub != nil {
		s.ssePub.PublishToUser(attempt.UserID, "attempt_extended", resp)
		s.ssePub.PublishToUser(teacherID, "proctoring_update", map[string]any{
			"exam_id":    exam.ID,
			"attempt_id": attempt.ID,
			"action":     "extended",
		})
	}
	return resp, nil
}

func (s *examService) ForceSubmitAttempt(ctx context.Context, teacherID, attemptID uint, req dto.ForceSubmitAttemptRequest) (*models.ExamAttempt, error) {
	attempt, exam, err := s.examRepo.ForceSubmitAttemptAtomic(ctx, teacherID, attemptID, req.Reason)
	if err != nil {
		return nil, err
	}

	if s.notifSvc != nil {
		msg := fmt.Sprintf("Giảng viên đã kết thúc và thu bài thi \"%s\" của bạn (Điểm: %.2f).", exam.Title, attempt.Score)
		if reason := strings.TrimSpace(req.Reason); reason != "" {
			msg += " Ghi chú: " + reason
		}
		s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
			UserID:    attempt.UserID,
			Title:     "Bài thi đã được giảng viên thu bài",
			Message:   msg,
			TargetURL: fmt.Sprintf("/student/attempts/%d/result", attempt.ID),
		})
	}

	if s.ssePub != nil {
		s.ssePub.PublishToUser(attempt.UserID, "attempt_force_submitted", map[string]any{
			"attempt_id":   attempt.ID,
			"exam_id":      exam.ID,
			"score":        attempt.Score,
			"teacher_note": attempt.TeacherNote,
		})
		s.ssePub.PublishToUser(teacherID, "proctoring_update", map[string]any{
			"exam_id":    exam.ID,
			"attempt_id": attempt.ID,
			"action":     "force_submitted",
		})
	}

	return attempt, nil
}

func (s *examService) ResetAttempt(ctx context.Context, teacherID, attemptID uint) error {
	studentID, examCode, examTitle, err := s.examRepo.ResetAttemptAtomic(ctx, teacherID, attemptID)
	if err != nil {
		return err
	}

	if s.notifSvc != nil {
		targetURL := "/student"
		if strings.TrimSpace(examCode) != "" {
			targetURL = fmt.Sprintf("/student?retake=%s", strings.TrimSpace(examCode))
		}
		s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
			UserID:    studentID,
			Title:     "Được phép thi lại",
			Message:   fmt.Sprintf("Lượt thi của bạn trên đề thi \"%s\" (Mã: %s) đã được giảng viên thiết lập lại. Bấm vào đây để bắt đầu thi lại ngay.", examTitle, examCode),
			TargetURL: targetURL,
		})
	}

	return nil
}

func (s *examService) ListStudents(ctx context.Context, teacherID uint, query dto.StudentListQuery) ([]dto.StudentListItem, int64, error) {
	query.Normalize(20)
	users, total, err := s.userRepo.FindStudentsForTeacher(
		ctx,
		teacherID,
		strings.ToLower(strings.TrimSpace(query.Query)),
		query.Page,
		query.EffectivePageSize(),
	)
	if err != nil {
		return nil, 0, err
	}

	userIDs := make([]uint, 0, len(users))
	for _, u := range users {
		userIDs = append(userIDs, u.ID)
	}
	examsTakenMap, err := s.examRepo.CountAttemptsByUserIDsForTeacher(ctx, userIDs, teacherID)
	if err != nil {
		return nil, 0, fmt.Errorf("failed to count student attempts: %w", err)
	}

	res := make([]dto.StudentListItem, 0, len(users))
	for _, u := range users {
		res = append(res, dto.StudentListItem{
			ID:          u.ID,
			FullName:    u.FullName,
			Email:       u.Email,
			StudentCode: u.StudentCode,
			Department:  u.Department,
			Major:       u.Major,
			Cohort:      u.Cohort,
			AvatarURL:   u.AvatarURL,
			ExamsTaken:  examsTakenMap[u.ID],
			CreatedAt:   u.CreatedAt,
		})
	}
	return res, total, nil
}

func (s *examService) CreateStudent(ctx context.Context, teacherID uint, req dto.CreateStudentRequest) (*models.User, error) {
	fullName := strings.TrimSpace(req.FullName)
	if fullName == "" {
		return nil, ErrInvalidStudentName
	}
	email := validator.NormalizeEmail(req.Email)
	if !validator.IsValidEmail(email) {
		return nil, ErrInvalidEmail
	}
	if !validator.IsValidPassword(req.Password) {
		return nil, ErrInvalidPasswordLen
	}

	existing, err := s.userRepo.FindByEmailUnscoped(ctx, email)
	if err == nil && existing != nil {
		return nil, ErrEmailAlreadyExists
	}
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, fmt.Errorf("failed to check email uniqueness: %w", err)
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		return nil, fmt.Errorf("failed to hash password: %w", err)
	}

	studentCode := strings.TrimSpace(req.StudentCode)
	if studentCode != "" {
		exists, err := s.userRepo.ExistsStudentCode(ctx, studentCode, 0)
		if err != nil {
			return nil, fmt.Errorf("failed to check student code uniqueness: %w", err)
		}
		if exists {
			return nil, apperror.ErrStudentCodeAlreadyExists
		}
	}

	tid := teacherID
	user := models.User{
		FullName:           fullName,
		Email:              email,
		PasswordHash:       string(hash),
		Role:               models.RoleStudent,
		StudentCode:        studentCode,
		Department:         strings.TrimSpace(req.Department),
		Major:              strings.TrimSpace(req.Major),
		Cohort:             strings.TrimSpace(req.Cohort),
		TokenVersion:       1,
		CreatedByTeacherID: &tid,
	}

	if err := s.userRepo.Create(ctx, &user); err != nil {
		return nil, err
	}
	return &user, nil
}

func (s *examService) UpdateStudent(ctx context.Context, teacherID uint, isAdmin bool, studentID uint, req dto.UpdateStudentRequest) (*models.User, error) {
	student, err := s.userRepo.FindByID(ctx, studentID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrStudentNotFound
		}
		return nil, fmt.Errorf("failed to find student: %w", err)
	}
	if student.Role != models.RoleStudent {
		return nil, ErrStudentNotFound
	}
	// Rule 4B (P0-1): only admin or the creating teacher may edit a student's global account.
	if !isAdmin && (student.CreatedByTeacherID == nil || *student.CreatedByTeacherID != teacherID) {
		return nil, ErrPermissionDenied
	}

	updates := map[string]interface{}{}
	if req.FullName != "" {
		fullName := strings.TrimSpace(req.FullName)
		if fullName == "" {
			return nil, ErrInvalidStudentName
		}
		updates["full_name"] = fullName
	}
	if req.Email != "" {
		email := validator.NormalizeEmail(req.Email)
		if !validator.IsValidEmail(email) {
			return nil, ErrInvalidEmail
		}
		if email != student.Email {
			ex, err := s.userRepo.FindByEmailUnscoped(ctx, email)
			if err == nil && ex != nil {
				return nil, ErrEmailAlreadyInUse
			}
			if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, fmt.Errorf("failed to check email uniqueness: %w", err)
			}
			updates["email"] = email
		}
	}
	passwordReset := false
	if req.Password != nil && strings.TrimSpace(*req.Password) != "" {
		pass := *req.Password
		if !validator.IsValidPassword(pass) {
			return nil, ErrInvalidPasswordLen
		}
		hash, err := bcrypt.GenerateFromPassword([]byte(pass), bcrypt.DefaultCost)
		if err != nil {
			return nil, fmt.Errorf("failed to hash password: %w", err)
		}
		updates["password_hash"] = string(hash)
		// Revoke all active sessions when student password is reset (2A).
		updates["token_version"] = gorm.Expr("token_version + 1")
		updates["active_session_id"] = ""
		passwordReset = true
	}
	if req.StudentCode != nil {
		nextCode := strings.TrimSpace(*req.StudentCode)
		if nextCode != "" && !strings.EqualFold(nextCode, strings.TrimSpace(student.StudentCode)) {
			exists, err := s.userRepo.ExistsStudentCode(ctx, nextCode, studentID)
			if err != nil {
				return nil, fmt.Errorf("failed to check student code uniqueness: %w", err)
			}
			if exists {
				return nil, apperror.ErrStudentCodeAlreadyExists
			}
		}
		updates["student_code"] = nextCode
	}
	if req.Department != nil {
		updates["department"] = strings.TrimSpace(*req.Department)
	}
	if req.Major != nil {
		updates["major"] = strings.TrimSpace(*req.Major)
	}
	if req.Cohort != nil {
		updates["cohort"] = strings.TrimSpace(*req.Cohort)
	}

	if len(updates) > 0 {
		if err := s.userRepo.UpdateFields(ctx, student, updates); err != nil {
			return nil, err
		}
		if passwordReset && s.sseDisc != nil {
			s.sseDisc.DisconnectUser(studentID)
		}
	}

	return s.userRepo.FindByID(ctx, studentID)
}

func generateTemporaryPassword() (string, error) {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	const suffixLen = 6
	var b strings.Builder
	b.Grow(4 + suffixLen)
	b.WriteString("CMC-")
	max := big.NewInt(int64(len(alphabet)))
	for i := 0; i < suffixLen; i++ {
		n, err := rand.Int(rand.Reader, max)
		if err != nil {
			return "", err
		}
		b.WriteByte(alphabet[n.Int64()])
	}
	return b.String(), nil
}

func (s *examService) ResetStudentPassword(ctx context.Context, teacherID uint, isAdmin bool, studentID uint) (*dto.ResetStudentPasswordResponse, error) {
	student, err := s.userRepo.FindByID(ctx, studentID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrStudentNotFound
		}
		return nil, fmt.Errorf("failed to find student: %w", err)
	}
	if student.Role != models.RoleStudent {
		return nil, ErrStudentNotFound
	}
	if !isAdmin && (student.CreatedByTeacherID == nil || *student.CreatedByTeacherID != teacherID) {
		return nil, ErrPermissionDenied
	}

	tempPass, err := generateTemporaryPassword()
	if err != nil {
		return nil, apperror.ErrInternal.Wrap(err)
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(tempPass), bcrypt.DefaultCost)
	if err != nil {
		return nil, fmt.Errorf("failed to hash temporary password: %w", err)
	}

	updates := map[string]interface{}{
		"password_hash":        string(hash),
		"must_change_password": true,
		"token_version":        gorm.Expr("COALESCE(token_version, 1) + 1"),
		"active_session_id":    "",
	}
	if err := s.userRepo.UpdateFields(ctx, student, updates); err != nil {
		return nil, err
	}
	if s.sseDisc != nil {
		s.sseDisc.DisconnectUser(student.ID)
	}

	if err := s.examRepo.CreateAuditLog(ctx, &models.AuditLog{
		ActorID:   teacherID,
		Action:    "RESET_STUDENT_PASSWORD",
		TargetID:  student.ID,
		Details:   fmt.Sprintf("Đặt lại mật khẩu tạm thời và thu hồi phiên đăng nhập cho sinh viên %s (%s)", student.FullName, student.Email),
		CreatedAt: time.Now(),
	}); err != nil {
		slog.WarnContext(ctx, "Failed to write RESET_STUDENT_PASSWORD audit log", slog.Uint64("student_id", uint64(student.ID)), slog.Any("error", err))
	}

	if s.notifSvc != nil {
		s.notifSvc.CreateNotification(ctx, dto.CreateNotificationInput{
			UserID:    student.ID,
			Title:     "Mật khẩu tài khoản đã được đặt lại",
			Message:   "Giảng viên đã cấp mật khẩu tạm thời mới cho tài khoản của bạn và đăng xuất các phiên trước đó. Vui lòng đổi lại mật khẩu cá nhân sau khi đăng nhập.",
			TargetURL: "/profile",
		})
	}

	return &dto.ResetStudentPasswordResponse{
		StudentID:         student.ID,
		FullName:          student.FullName,
		Email:             student.Email,
		TemporaryPassword: tempPass,
	}, nil
}

func (s *examService) DeleteStudent(ctx context.Context, teacherID uint, isAdmin bool, studentID uint) error {
	student, err := s.userRepo.FindByID(ctx, studentID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrStudentNotFound
		}
		return fmt.Errorf("failed to find student: %w", err)
	}
	if student.Role != models.RoleStudent {
		return ErrStudentNotFound
	}
	// Rule 4B (P0-1): only admin or the creating teacher may delete a student's global account.
	if !isAdmin && (student.CreatedByTeacherID == nil || *student.CreatedByTeacherID != teacherID) {
		return ErrPermissionDenied
	}
	if err := s.userRepo.SoftDeleteStudentAtomic(ctx, teacherID, isAdmin, studentID); err != nil {
		return err
	}
	if s.sseDisc != nil {
		s.sseDisc.DisconnectUser(studentID)
	}
	return nil
}

func (s *examService) GetAuditLogs(ctx context.Context, teacherID uint, query dto.PaginationQuery) (*dto.AuditLogsResponse, error) {
	query.Normalize(20)
	pageSize := query.EffectivePageSize()

	if cursorRaw := strings.TrimSpace(query.Cursor); cursorRaw != "" {
		cursorTime, cursorID, ok := dto.DecodeCursor(cursorRaw)
		if !ok {
			return nil, apperror.ErrInvalidParam.WithArgs("cursor")
		}
		logs, hasMore, total, err := s.examRepo.ListAuditLogsByTeacherCursor(ctx, teacherID, &cursorTime, cursorID, pageSize)
		if err != nil {
			return nil, err
		}
		nextCursor := ""
		if hasMore && len(logs) > 0 {
			last := logs[len(logs)-1]
			nextCursor = dto.EncodeCursor(last.CreatedAt, last.ID)
		}
		return &dto.AuditLogsResponse{
			Data:       logs,
			Logs:       logs,
			Pagination: dto.NewCursorPaginationMeta(pageSize, total, nextCursor, hasMore),
		}, nil
	}

	logs, total, err := s.examRepo.ListAuditLogsByTeacher(ctx, teacherID, query.Page, pageSize)
	if err != nil {
		return nil, err
	}
	meta := dto.NewPaginationMeta(query.Page, pageSize, total)
	if meta.HasMore && len(logs) > 0 {
		last := logs[len(logs)-1]
		meta.NextCursor = dto.EncodeCursor(last.CreatedAt, last.ID)
	}
	return &dto.AuditLogsResponse{
		Data:       logs,
		Logs:       logs,
		Pagination: meta,
	}, nil
}
