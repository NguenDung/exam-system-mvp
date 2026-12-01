package service

import (
	"errors"
	"fmt"
	"math/rand"
	"strings"
	"time"

	"exam-system-mvp/dto"
	"exam-system-mvp/models"
	"exam-system-mvp/repository"

	"gorm.io/gorm"
)

var (
	ErrParticipationNotConfirmed = errors.New("Confirm participation before starting the exam")
	ErrExamCodeRequired          = errors.New("Query parameter 'code' is required")
	ErrExamNotFoundOrUnpublished = errors.New("Exam not found or not published")
	ErrExamNotPublished          = errors.New("Exam is not published")
	ErrExamNotStarted            = errors.New("Exam has not started yet")
	ErrExamEnded                 = errors.New("Exam has already ended")
	ErrExamNotEnrolled           = errors.New("You are not enrolled in the classroom for this exam")
	ErrExamAlreadySubmitted      = errors.New("You have already submitted this exam")
	ErrAttemptAlreadySubmitted   = errors.New("Attempt is already submitted")
	ErrExamAlreadySubmittedShort = errors.New("Exam already submitted")
	ErrExamNotSubmitted          = errors.New("Exam not yet submitted")
	ErrSubmissionWindowClosed    = errors.New("Submission window closed")
	ErrNoAnswersProvided         = errors.New("No answers provided")
	ErrQuestionNotInExam         = errors.New("Question does not belong to this exam")
	ErrInvalidChosenOption       = errors.New("Invalid chosen option: must be A, B, C, or D")
)

const saveGracePeriod = 5 * time.Second

type ExamTakingService interface {
	GetAvailableExams(studentID uint, query dto.PaginationQuery) ([]map[string]interface{}, int64, error)
	LookupExam(studentID uint, query dto.LookupExamQuery) (map[string]interface{}, error)
	StartExam(studentID, examID uint, req dto.StartExamRequest) (*dto.StartExamResponse, error)
	SaveAnswers(studentID, attemptID uint, req dto.SaveAnswersRequest) error
	RecordViolation(studentID, attemptID uint, req dto.ViolationRequest) (map[string]interface{}, error)
	SubmitExam(studentID, attemptID uint, req dto.SubmitExamRequest) (*models.ExamAttempt, error)
	GetResult(studentID, attemptID uint) (map[string]interface{}, error)
	ListAttempts(studentID uint, query dto.PaginationQuery) ([]map[string]interface{}, int64, error)
	AutoSubmitExpiredAttempts() error
	GetExamSchedule(userID uint, role string) (map[string]interface{}, error)
}

type examTakingService struct {
	examRepo  repository.ExamRepository
	classRepo repository.ClassroomRepository
	userRepo  repository.UserRepository
}

func NewExamTakingService(
	examRepo repository.ExamRepository,
	classRepo repository.ClassroomRepository,
	userRepo repository.UserRepository,
) ExamTakingService {
	return &examTakingService{
		examRepo:  examRepo,
		classRepo: classRepo,
		userRepo:  userRepo,
	}
}

func attemptDeadline(startedAt time.Time, exam models.Exam) time.Time {
	durationDeadline := startedAt.Add(time.Duration(exam.Duration) * time.Minute)
	if durationDeadline.Before(exam.EndTime) {
		return durationDeadline
	}
	return exam.EndTime
}

func (s *examTakingService) gradeAttemptInTransaction(attemptID uint) error {
	attempt, err := s.examRepo.FindAttemptByID(attemptID)
	if err != nil {
		return err
	}
	if attempt.Status == "completed" {
		return nil
	}

	questions, err := s.examRepo.GetQuestionsByExamID(attempt.ExamID)
	if err != nil {
		return err
	}

	answers, err := s.examRepo.GetAttemptAnswers(attemptID)
	if err != nil {
		return err
	}

	ansMap := make(map[uint]models.AttemptAnswer, len(answers))
	for _, a := range answers {
		ansMap[a.QuestionID] = a
	}

	var totalScore float64
	var correctCount, wrongCount int

	var updatedAnswers []models.AttemptAnswer
	now := time.Now()

	for _, q := range questions {
		userAns, hasAns := ansMap[q.ID]
		isCorrect := false
		var pts float64 = 0

		if hasAns && userAns.ChosenOption != nil {
			if strings.EqualFold(strings.TrimSpace(*userAns.ChosenOption), strings.TrimSpace(q.CorrectOption)) {
				isCorrect = true
				pts = q.Points
				correctCount++
			} else {
				wrongCount++
			}
			userAns.IsCorrect = isCorrect
			userAns.PointsAwarded = pts
			userAns.UpdatedAt = now
			updatedAnswers = append(updatedAnswers, userAns)
		} else {
			wrongCount++
			updatedAnswers = append(updatedAnswers, models.AttemptAnswer{
				AttemptID:     attemptID,
				QuestionID:    q.ID,
				ChosenOption:  nil,
				IsCorrect:     false,
				PointsAwarded: 0,
				UpdatedAt:     now,
			})
		}
		totalScore += pts
	}

	attempt.Score = totalScore
	attempt.CorrectCount = correctCount
	attempt.WrongCount = wrongCount
	attempt.Status = "completed"
	attempt.SubmittedAt = &now

	return s.examRepo.GradeAttemptAtomic(attemptID, updatedAnswers, attempt)
}

func (s *examTakingService) GetAvailableExams(studentID uint, query dto.PaginationQuery) ([]map[string]interface{}, int64, error) {
	query.Normalize(20)

	// Auto submit expired attempts for student
	inProgress, _ := s.examRepo.FindAllInProgressAttempts()
	for _, a := range inProgress {
		if a.UserID == studentID {
			exam, err := s.examRepo.FindExamByID(a.ExamID)
			if err == nil {
				if !time.Now().Before(attemptDeadline(a.StartedAt, *exam)) {
					_ = s.gradeAttemptInTransaction(a.ID)
				}
			}
		}
	}

	enrolledClasses, _ := s.classRepo.FindEnrolledByStudentID(studentID)
	var classIDs []uint
	for _, c := range enrolledClasses {
		classIDs = append(classIDs, c.ID)
	}

	exams, total, err := s.examRepo.GetPublishedExamsPaginated(classIDs, query.Page, query.PageSize)
	if err != nil {
		return nil, 0, err
	}

	now := time.Now()
	items := make([]map[string]interface{}, 0, len(exams))

	for _, exam := range exams {
		var examTimeStatus string
		switch {
		case now.Before(exam.StartTime):
			examTimeStatus = "not_started_yet"
		case now.After(exam.EndTime):
			examTimeStatus = "expired"
		default:
			examTimeStatus = "open"
		}

		attempt, err := s.examRepo.FindAttemptByExamAndUser(exam.ID, studentID)
		hasAttempt := (err == nil && attempt != nil)

		var attemptStatus string
		if hasAttempt {
			if attempt.Status == "completed" {
				attemptStatus = "submitted"
			} else {
				deadline := attemptDeadline(attempt.StartedAt, exam)
				if !now.Before(deadline) {
					attemptStatus = "time_up"
				} else {
					attemptStatus = "in_progress"
				}
			}
		} else {
			attemptStatus = "not_attempted"
		}

		qCount, qPoints, _ := s.examRepo.GetQuestionStats(exam.ID)

		item := map[string]interface{}{
			"id":             exam.ID,
			"exam_code":      exam.ExamCode,
			"title":          exam.Title,
			"description":    exam.Description,
			"duration":       exam.Duration,
			"start_time":     exam.StartTime,
			"end_time":       exam.EndTime,
			"question_count": qCount,
			"total_points":   qPoints,
			"exam_status":    examTimeStatus,
			"attempt_status": attemptStatus,
		}
		if hasAttempt {
			item["attempt"] = attempt
		}
		items = append(items, item)
	}

	return items, total, nil
}

func (s *examTakingService) LookupExam(studentID uint, query dto.LookupExamQuery) (map[string]interface{}, error) {
	code := strings.ToUpper(strings.TrimSpace(query.Code))
	if code == "" {
		return nil, ErrExamCodeRequired
	}
	exam, err := s.examRepo.FindExamByCode(code)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFoundOrUnpublished
		}
		return nil, fmt.Errorf("failed to lookup exam: %w", err)
	}
	if exam.Status != "published" {
		return nil, ErrExamNotFoundOrUnpublished
	}

	if exam.ClassroomID != nil {
		member, err := s.classRepo.FindMember(*exam.ClassroomID, studentID)
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, ErrExamNotEnrolled
			}
			return nil, fmt.Errorf("failed to verify classroom enrollment: %w", err)
		}
		if member == nil {
			return nil, ErrExamNotEnrolled
		}
	}

	now := time.Now()
	var examTimeStatus string
	switch {
	case now.Before(exam.StartTime):
		examTimeStatus = "not_started_yet"
	case now.After(exam.EndTime):
		examTimeStatus = "expired"
	default:
		examTimeStatus = "open"
	}

	attempt, err := s.examRepo.FindAttemptByExamAndUser(exam.ID, studentID)
	hasAttempt := (err == nil && attempt != nil)

	var attemptStatus string
	if hasAttempt {
		if attempt.Status != "completed" && !now.Before(attemptDeadline(attempt.StartedAt, *exam)) {
			if err := s.gradeAttemptInTransaction(attempt.ID); err == nil {
				if reloaded, rErr := s.examRepo.FindAttemptByID(attempt.ID); rErr == nil {
					attempt = reloaded
				}
			}
		}
		if attempt.Status == "completed" {
			attemptStatus = "submitted"
		} else {
			deadline := attemptDeadline(attempt.StartedAt, *exam)
			if !now.Before(deadline) {
				attemptStatus = "time_up"
			} else {
				attemptStatus = "in_progress"
			}
		}
	} else {
		attemptStatus = "not_attempted"
	}

	qCount, qPoints, _ := s.examRepo.GetQuestionStats(exam.ID)

	res := map[string]interface{}{
		"exam":           exam,
		"question_count": qCount,
		"total_points":   qPoints,
		"exam_status":    examTimeStatus,
		"attempt_status": attemptStatus,
	}
	if hasAttempt {
		res["attempt"] = attempt
	}
	return res, nil
}

func (s *examTakingService) StartExam(studentID, examID uint, req dto.StartExamRequest) (*dto.StartExamResponse, error) {
	exam, err := s.examRepo.FindExamByID(examID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}
	if exam.Status != "published" {
		return nil, ErrExamNotPublished
	}

	now := time.Now()
	if now.Before(exam.StartTime) {
		return nil, ErrExamNotStarted
	}
	if now.After(exam.EndTime) {
		return nil, ErrExamEnded
	}

	// Verify classroom enrollment if restricted
	if exam.ClassroomID != nil {
		member, err := s.classRepo.FindMember(*exam.ClassroomID, studentID)
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil, ErrExamNotEnrolled
			}
			return nil, fmt.Errorf("failed to verify classroom enrollment: %w", err)
		}
		if member == nil {
			return nil, ErrExamNotEnrolled
		}
	}

	attempt, err := s.examRepo.FindAttemptByExamAndUser(examID, studentID)
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, fmt.Errorf("failed to find existing attempt: %w", err)
	}
	hasAttempt := (err == nil && attempt != nil)
	if hasAttempt {
		deadline := attemptDeadline(attempt.StartedAt, *exam)
		if !now.Before(deadline) {
			if attempt.Status != "completed" {
				if err := s.gradeAttemptInTransaction(attempt.ID); err != nil {
					return nil, fmt.Errorf("failed to automatically submit exam: %w", err)
				}
				attempt, _ = s.examRepo.FindAttemptByID(attempt.ID)
			}
			return &dto.StartExamResponse{
				Attempt:          *attempt,
				RemainingSeconds: 0,
				AutoSubmitted:    true,
				Message:          "Time is up. Your exam has been automatically submitted.",
			}, nil
		}
		if attempt.Status == "completed" {
			return nil, ErrExamAlreadySubmitted
		}
	} else {
		if !req.Confirmed {
			return nil, ErrParticipationNotConfirmed
		}
		newAttempt := models.ExamAttempt{
			ExamID:         examID,
			UserID:         studentID,
			Status:         "in_progress",
			StartedAt:      now,
			ViolationCount: 0,
		}
		if err := s.examRepo.CreateAttempt(&newAttempt); err != nil {
			return nil, fmt.Errorf("failed to start exam: %w", err)
		}
		attempt = &newAttempt
	}

	deadline := attemptDeadline(attempt.StartedAt, *exam)
	if !now.Before(deadline) {
		if err := s.gradeAttemptInTransaction(attempt.ID); err != nil {
			return nil, fmt.Errorf("failed to automatically submit exam: %w", err)
		}
		updatedAttempt, _ := s.examRepo.FindAttemptByID(attempt.ID)
		return &dto.StartExamResponse{
			Attempt:          *updatedAttempt,
			RemainingSeconds: 0,
			AutoSubmitted:    true,
			Message:          "Time is up. Your exam has been automatically submitted.",
		}, nil
	}

	remainingSeconds := int64(deadline.Sub(now).Seconds())
	if remainingSeconds < 0 {
		remainingSeconds = 0
	}

	questions, err := s.examRepo.GetQuestionsByExamID(examID)
	if err != nil {
		return nil, err
	}

	// Deterministic shuffling with attempt.ID as random seed
	r := rand.New(rand.NewSource(int64(attempt.ID)))
	r.Shuffle(len(questions), func(i, j int) {
		questions[i], questions[j] = questions[j], questions[i]
	})

	safeQuestions := make([]models.QuestionSafe, 0, len(questions))
	for _, q := range questions {
		safeQuestions = append(safeQuestions, models.ToQuestionSafe(q))
	}

	savedAnswers, _ := s.examRepo.GetAttemptAnswers(attempt.ID)

	return &dto.StartExamResponse{
		Attempt:          *attempt,
		Questions:        safeQuestions,
		Duration:         exam.Duration,
		StartTime:        exam.StartTime,
		EndTime:          exam.EndTime,
		RemainingSeconds: remainingSeconds,
		SavedAnswers:     savedAnswers,
	}, nil
}

func (s *examTakingService) SaveAnswers(studentID, attemptID uint, req dto.SaveAnswersRequest) error {
	attempt, err := s.examRepo.FindAttemptByID(attemptID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrAttemptNotFound
		}
		return fmt.Errorf("failed to find attempt: %w", err)
	}
	if attempt.UserID != studentID {
		return ErrAttemptNotFound
	}
	if attempt.Status != "in_progress" {
		return ErrAttemptAlreadySubmitted
	}

	exam, err := s.examRepo.FindExamByID(attempt.ExamID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrExamNotFound
		}
		return fmt.Errorf("failed to find exam: %w", err)
	}

	now := time.Now()
	deadline := attemptDeadline(attempt.StartedAt, *exam)
	if now.After(deadline.Add(saveGracePeriod)) {
		_ = s.gradeAttemptInTransaction(attemptID)
		return ErrSubmissionWindowClosed
	}

	answersInput := req.Answers
	if len(answersInput) == 0 && req.QuestionID != 0 {
		answersInput = []dto.AnswerInputDTO{{
			QuestionID:   req.QuestionID,
			ChosenOption: req.ChosenOption,
		}}
	}
	if len(answersInput) == 0 {
		return ErrNoAnswersProvided
	}

	// Verify all question IDs belong to this exam
	questions, err := s.examRepo.GetQuestionsByExamID(attempt.ExamID)
	if err != nil {
		return err
	}
	validMap := make(map[uint]bool, len(questions))
	for _, q := range questions {
		validMap[q.ID] = true
	}
	for _, a := range answersInput {
		if !validMap[a.QuestionID] {
			return ErrQuestionNotInExam
		}
		if a.ChosenOption != nil && *a.ChosenOption != "" {
			opt := strings.ToUpper(strings.TrimSpace(*a.ChosenOption))
			if opt != "A" && opt != "B" && opt != "C" && opt != "D" {
				return ErrInvalidChosenOption
			}
		}
	}

	answers := make([]models.AttemptAnswer, 0, len(answersInput))
	for _, a := range answersInput {
		var optPtr *string
		if a.ChosenOption != nil {
			trimmed := strings.ToUpper(strings.TrimSpace(*a.ChosenOption))
			if trimmed != "" {
				optPtr = &trimmed
			}
		}
		answers = append(answers, models.AttemptAnswer{
			AttemptID:    attemptID,
			QuestionID:   a.QuestionID,
			ChosenOption: optPtr,
		})
	}

	if err := s.examRepo.SaveAnswersAtomic(attemptID, answers); err != nil {
		return err
	}

	attempt.LastSavedAt = &now
	return s.examRepo.UpdateAttempt(attempt)
}

func (s *examTakingService) RecordViolation(studentID, attemptID uint, req dto.ViolationRequest) (map[string]interface{}, error) {
	attempt, err := s.examRepo.FindAttemptByID(attemptID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrAttemptNotFound
		}
		return nil, fmt.Errorf("failed to find attempt: %w", err)
	}
	if attempt.UserID != studentID {
		return nil, ErrAttemptNotFound
	}
	if attempt.Status != "in_progress" {
		return nil, ErrExamAlreadySubmittedShort
	}

	attempt.ViolationCount++
	autoSubmitted := false

	if attempt.ViolationCount >= 3 {
		_ = s.examRepo.UpdateAttempt(attempt)
		_ = s.gradeAttemptInTransaction(attemptID)
		autoSubmitted = true
		attempt, _ = s.examRepo.FindAttemptByID(attemptID)

		_ = s.examRepo.CreateAuditLog(&models.AuditLog{
			ActorID:   studentID,
			Action:    "CHEATING_VIOLATION_AUTO_SUBMIT",
			TargetID:  attemptID,
			Details:   fmt.Sprintf("Tự động thu bài attempt #%d do vi phạm quy chế phòng thi %d lần", attemptID, attempt.ViolationCount),
			CreatedAt: time.Now(),
		})
	} else {
		_ = s.examRepo.UpdateAttempt(attempt)
	}

	return map[string]interface{}{
		"message":         "Violation recorded",
		"violation_count": attempt.ViolationCount,
		"auto_submitted":  autoSubmitted,
		"attempt":         *attempt,
		"max_violations":  3,
	}, nil
}

func (s *examTakingService) SubmitExam(studentID, attemptID uint, req dto.SubmitExamRequest) (*models.ExamAttempt, error) {
	attempt, err := s.examRepo.FindAttemptByID(attemptID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrAttemptNotFound
		}
		return nil, fmt.Errorf("failed to find attempt: %w", err)
	}
	if attempt.UserID != studentID {
		return nil, ErrAttemptNotFound
	}
	if attempt.Status == "completed" {
		return nil, ErrExamAlreadySubmittedShort
	}

	exam, err := s.examRepo.FindExamByID(attempt.ExamID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}

	now := time.Now()
	deadline := attemptDeadline(attempt.StartedAt, *exam)
	isExpired := now.After(deadline.Add(saveGracePeriod))

	// Reject answer updates once the submission grace period has elapsed.
	if len(req.Answers) > 0 && !isExpired {
		questions, err := s.examRepo.GetQuestionsByExamID(attempt.ExamID)
		if err == nil {
			validMap := make(map[uint]bool, len(questions))
			for _, q := range questions {
				validMap[q.ID] = true
			}
			var validAnswers []models.AttemptAnswer
			for _, a := range req.Answers {
				if validMap[a.QuestionID] {
					if a.ChosenOption != nil && *a.ChosenOption != "" {
						opt := strings.ToUpper(strings.TrimSpace(*a.ChosenOption))
						if opt == "A" || opt == "B" || opt == "C" || opt == "D" {
							validAnswers = append(validAnswers, models.AttemptAnswer{
								AttemptID:    attemptID,
								QuestionID:   a.QuestionID,
								ChosenOption: &opt,
							})
						}
					} else {
						validAnswers = append(validAnswers, models.AttemptAnswer{
							AttemptID:    attemptID,
							QuestionID:   a.QuestionID,
							ChosenOption: nil,
						})
					}
				}
			}
			if len(validAnswers) > 0 {
				_ = s.examRepo.SaveAnswersAtomic(attemptID, validAnswers)
			}
		}
	}

	if err := s.gradeAttemptInTransaction(attemptID); err != nil {
		return nil, err
	}

	updated, err := s.examRepo.FindAttemptByID(attemptID)
	if err == nil && updated != nil {
		_ = s.examRepo.CreateAuditLog(&models.AuditLog{
			ActorID:   studentID,
			Action:    "STUDENT_SUBMIT_EXAM",
			TargetID:  attemptID,
			Details:   fmt.Sprintf("Sinh viên nộp bài thi %s (Điểm: %.2f, Đúng: %d, Sai: %d)", exam.ExamCode, updated.Score, updated.CorrectCount, updated.WrongCount),
			CreatedAt: now,
		})
	}

	return updated, nil
}

func (s *examTakingService) GetResult(studentID, attemptID uint) (map[string]interface{}, error) {
	attempt, err := s.examRepo.FindAttemptByID(attemptID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrAttemptNotFound
		}
		return nil, fmt.Errorf("failed to find attempt: %w", err)
	}
	if attempt.UserID != studentID {
		return nil, ErrAttemptNotFound
	}
	if attempt.Status != "completed" {
		return nil, ErrExamNotSubmitted
	}

	exam, err := s.examRepo.FindExamByID(attempt.ExamID)
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, ErrExamNotFound
		}
		return nil, fmt.Errorf("failed to find exam: %w", err)
	}

	now := time.Now()
	showCorrectAnswers := now.After(exam.EndTime)

	questions, err := s.examRepo.GetQuestionsByExamID(attempt.ExamID)
	if err != nil {
		return nil, err
	}

	savedAnswers, err := s.examRepo.GetAttemptAnswers(attemptID)
	if err != nil {
		return nil, err
	}
	ansMap := make(map[uint]models.AttemptAnswer, len(savedAnswers))
	for _, a := range savedAnswers {
		ansMap[a.QuestionID] = a
	}

	type AnswerDetail struct {
		QuestionID    uint    `json:"question_id"`
		Prompt        string  `json:"prompt"`
		OptionA       string  `json:"option_a"`
		OptionB       string  `json:"option_b"`
		OptionC       string  `json:"option_c"`
		OptionD       string  `json:"option_d"`
		CorrectOption *string `json:"correct_option,omitempty"`
		ChosenOption  *string `json:"chosen_option"`
		IsCorrect     bool    `json:"is_correct"`
		PointsAwarded float64 `json:"points_awarded"`
		Points        float64 `json:"points"`
	}

	answers := make([]AnswerDetail, 0, len(questions))
	for _, q := range questions {
		ans, has := ansMap[q.ID]
		detail := AnswerDetail{
			QuestionID: q.ID,
			Prompt:     q.Prompt,
			OptionA:    q.OptionA,
			OptionB:    q.OptionB,
			OptionC:    q.OptionC,
			OptionD:    q.OptionD,
			Points:     q.Points,
		}
		if showCorrectAnswers {
			cOpt := q.CorrectOption
			detail.CorrectOption = &cOpt
		}
		if has {
			detail.ChosenOption = ans.ChosenOption
			detail.IsCorrect = ans.IsCorrect
			detail.PointsAwarded = ans.PointsAwarded
		}
		answers = append(answers, detail)
	}

	return map[string]interface{}{
		"attempt":              attempt,
		"exam":                 exam,
		"show_correct_answers": showCorrectAnswers,
		"answers":              answers,
	}, nil
}

func (s *examTakingService) ListAttempts(studentID uint, query dto.PaginationQuery) ([]map[string]interface{}, int64, error) {
	query.Normalize(20)
	attempts, total, err := s.examRepo.ListAttemptsByUserIDPaginated(studentID, query.Page, query.PageSize)
	if err != nil {
		return nil, 0, err
	}
	pointsCache := make(map[uint]float64)
	res := make([]map[string]interface{}, 0, len(attempts))
	for _, a := range attempts {
		totalPoints, ok := pointsCache[a.ExamID]
		if !ok {
			_, pts, _ := s.examRepo.GetQuestionStats(a.ExamID)
			totalPoints = pts
			pointsCache[a.ExamID] = pts
		}
		item := map[string]interface{}{
			"id":              a.ID,
			"exam_id":         a.ExamID,
			"user_id":         a.UserID,
			"status":          a.Status,
			"score":           a.Score,
			"total_points":    totalPoints,
			"teacher_note":    a.TeacherNote,
			"violation_count": a.ViolationCount,
			"correct_count":   a.CorrectCount,
			"wrong_count":     a.WrongCount,
			"started_at":      a.StartedAt,
			"last_saved_at":   a.LastSavedAt,
			"submitted_at":    a.SubmittedAt,
			"exam_title":      a.Exam.Title,
			"exam_code":       a.Exam.ExamCode,
			"exam_duration":   a.Exam.Duration,
		}
		res = append(res, item)
	}
	return res, total, nil
}

func (s *examTakingService) AutoSubmitExpiredAttempts() error {
	attempts, err := s.examRepo.FindAllInProgressAttempts()
	if err != nil {
		return err
	}
	now := time.Now()
	for _, a := range attempts {
		exam, err := s.examRepo.FindExamByID(a.ExamID)
		if err == nil {
			if !now.Before(attemptDeadline(a.StartedAt, *exam)) {
				_ = s.gradeAttemptInTransaction(a.ID)
			}
		}
	}
	return nil
}

func (s *examTakingService) GetExamSchedule(userID uint, role string) (map[string]interface{}, error) {
	now := time.Now()
	var exams []models.Exam
	var err error

	if role == models.RoleTeacher {
		exams, err = s.examRepo.ListExamsByTeacher(userID)
	} else {
		// Student: check enrolled classes
		enrolledClasses, _ := s.classRepo.FindEnrolledByStudentID(userID)
		var classIDs []uint
		for _, c := range enrolledClasses {
			classIDs = append(classIDs, c.ID)
		}
		exams, err = s.examRepo.GetPublishedExams(classIDs)
	}
	if err != nil {
		return nil, err
	}

	ongoing := make([]map[string]interface{}, 0)
	upcoming := make([]map[string]interface{}, 0)
	past := make([]map[string]interface{}, 0)

	classrooms, _ := s.examRepo.GetAllClassrooms()
	classMap := make(map[uint]models.Classroom)
	for _, c := range classrooms {
		classMap[c.ID] = c
	}

	teacherNameMap := make(map[uint]string)

	for _, exam := range exams {
		teacherName, ok := teacherNameMap[exam.TeacherID]
		if !ok {
			teacherName = "Giảng viên"
			if tUser, err := s.userRepo.FindByID(exam.TeacherID); err == nil && tUser != nil && tUser.FullName != "" {
				teacherName = tUser.FullName
			}
			teacherNameMap[exam.TeacherID] = teacherName
		}

		var timeStatus string
		var countdownSeconds int64

		if now.Before(exam.StartTime) {
			timeStatus = "upcoming"
			countdownSeconds = int64(exam.StartTime.Sub(now).Seconds())
			if countdownSeconds < 0 {
				countdownSeconds = 0
			}
		} else if now.After(exam.EndTime) {
			timeStatus = "past"
			countdownSeconds = 0
		} else {
			timeStatus = "ongoing"
			countdownSeconds = int64(exam.EndTime.Sub(now).Seconds())
			if countdownSeconds < 0 {
				countdownSeconds = 0
			}
		}

		qCount, qPoints, _ := s.examRepo.GetQuestionStats(exam.ID)

		className := "Toàn trường"
		classCode := ""
		if exam.ClassroomID != nil {
			if cls, ok := classMap[*exam.ClassroomID]; ok {
				className = cls.Name
				classCode = cls.Code
			}
		}

		item := map[string]interface{}{
			"id":                exam.ID,
			"exam_code":         exam.ExamCode,
			"title":             exam.Title,
			"description":       exam.Description,
			"duration":          exam.Duration,
			"start_time":        exam.StartTime,
			"end_time":          exam.EndTime,
			"status":            exam.Status,
			"classroom_id":      exam.ClassroomID,
			"classroom_name":    className,
			"classroom_code":    classCode,
			"teacher_id":        exam.TeacherID,
			"teacher_name":      teacherName,
			"question_count":    qCount,
			"total_points":      qPoints,
			"countdown_seconds": countdownSeconds,
			"time_status":       timeStatus,
		}

		if role == models.RoleTeacher {
			attemptsCount, _ := s.examRepo.CountAttemptsByExamID(exam.ID)
			item["total_attempts"] = attemptsCount
		} else {
			attempt, err := s.examRepo.FindAttemptByExamAndUser(exam.ID, userID)
			if err == nil && attempt != nil {
				if attempt.Status != "completed" && !now.Before(attemptDeadline(attempt.StartedAt, exam)) {
					if gErr := s.gradeAttemptInTransaction(attempt.ID); gErr == nil {
						if reloaded, rErr := s.examRepo.FindAttemptByID(attempt.ID); rErr == nil {
							attempt = reloaded
						}
					}
				}
				item["attempt_id"] = attempt.ID
				if attempt.Status == "completed" {
					item["attempt_status"] = "submitted"
					item["score"] = attempt.Score
				} else {
					deadline := attemptDeadline(attempt.StartedAt, exam)
					if !now.Before(deadline) {
						item["attempt_status"] = "time_up"
					} else {
						item["attempt_status"] = "in_progress"
					}
				}
			} else {
				item["attempt_status"] = "not_attempted"
			}
		}

		switch timeStatus {
		case "ongoing":
			ongoing = append(ongoing, item)
		case "upcoming":
			upcoming = append(upcoming, item)
		case "past":
			past = append(past, item)
		}
	}

	return map[string]interface{}{
		"role":     role,
		"ongoing":  ongoing,
		"upcoming": upcoming,
		"past":     past,
		"summary": map[string]interface{}{
			"ongoing_count":  len(ongoing),
			"upcoming_count": len(upcoming),
			"past_count":     len(past),
			"total":          len(ongoing) + len(upcoming) + len(past),
		},
	}, nil
}
