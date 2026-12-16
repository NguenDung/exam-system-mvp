package repository

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/models"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// ErrSaveWindowClosed is returned when an attempt's deadline + grace period has elapsed
// inside a save transaction so the caller can auto-submit atomically.
var ErrSaveWindowClosed = errors.New("save window closed")

type QuestionBankFilter struct {
	Query      string
	Category   string
	Difficulty string
	Page       int
	PageSize   int
}

type ReusableQuestionFilter struct {
	Query         string
	ExamID        *uint
	ExcludeExamID *uint
	Page          int
	PageSize      int
}

type ReusableQuestionRow struct {
	ID            uint
	ExamID        uint
	ExamCode      string
	ExamTitle     string
	ExamStatus    string
	SortOrder     int
	Prompt        string
	OptionA       string
	OptionB       string
	OptionC       string
	OptionD       string
	CorrectOption string
	Points        float64
	CreatedAt     time.Time
}

type InProgressAttemptDeadlineRow struct {
	ID           uint
	ExamID       uint
	StartedAt    time.Time
	ExamDuration int
	ExamEndTime  time.Time
}

type ExamQuestionStats struct {
	Count  int64
	Points float64
}

type SubmitAttemptOutcome struct {
	Attempt               *models.ExamAttempt
	Exam                  *models.Exam
	SubmittedAfterGrace   bool
	UnappliedAnswersCount int
}

type ExamRepository interface {
	CreateExam(ctx context.Context, exam *models.Exam) error
	CloneExamAtomic(ctx context.Context, teacherID, sourceExamID uint, clone *models.Exam) (*models.Exam, error)
	FindExamByID(ctx context.Context, id uint) (*models.Exam, error)
	FindExamByIDWithQuestions(ctx context.Context, id uint) (*models.Exam, error)
	FindExamByCode(ctx context.Context, code string) (*models.Exam, error)
	ListExamsByTeacher(ctx context.Context, teacherID uint) ([]models.Exam, error)
	ListExamsByTeacherPaginated(ctx context.Context, teacherID uint, page, pageSize int) ([]models.Exam, int64, error)
	UpdateExamAtomic(ctx context.Context, teacherID, examID uint, updates map[string]interface{}, checkNoQuestionsForPublish bool) (*models.Exam, error)
	PublishExamAtomic(ctx context.Context, teacherID, examID uint) (*models.Exam, error)
	DeleteExamAtomic(ctx context.Context, teacherID, examID uint) error
	GetPublishedExams(ctx context.Context, enrolledClassIDs []uint) ([]models.Exam, error)
	GetPublishedExamsPaginated(ctx context.Context, enrolledClassIDs []uint, page, pageSize int) ([]models.Exam, int64, error)
	GetAllClassrooms(ctx context.Context) ([]models.Classroom, error)
	FindClassroomsByIDs(ctx context.Context, ids []uint) ([]models.Classroom, error)
	FindClassroomByID(ctx context.Context, id uint) (*models.Classroom, error)

	AddQuestionsIfDraft(ctx context.Context, teacherID, examID uint, questions []models.Question) ([]models.Question, error)
	UpdateQuestionIfDraft(ctx context.Context, teacherID, questionID uint, apply func(*models.Question)) (*models.Question, error)
	DeleteQuestionIfDraft(ctx context.Context, teacherID, questionID uint) error
	GetQuestionStats(ctx context.Context, examID uint) (count int64, points float64, err error)
	GetQuestionStatsByExamIDs(ctx context.Context, examIDs []uint) (map[uint]ExamQuestionStats, error)
	GetQuestionsByExamID(ctx context.Context, examID uint) ([]models.Question, error)
	ListReusableExamQuestions(ctx context.Context, teacherID uint, filter ReusableQuestionFilter) ([]ReusableQuestionRow, int64, error)
	CopyQuestionsToExamIfDraft(ctx context.Context, teacherID, targetExamID uint, sourceQuestionIDs, bankItemIDs []uint) ([]models.Question, error)

	CreateQuestionBankItem(ctx context.Context, item *models.QuestionBankItem) error
	BulkCreateQuestionBankItems(ctx context.Context, items []models.QuestionBankItem) ([]models.QuestionBankItem, error)
	ListQuestionBankItems(ctx context.Context, teacherID uint, filter QuestionBankFilter) ([]models.QuestionBankItem, int64, []string, error)
	UpdateQuestionBankItem(ctx context.Context, teacherID, itemID uint, apply func(*models.QuestionBankItem)) (*models.QuestionBankItem, error)
	DeleteQuestionBankItem(ctx context.Context, teacherID, itemID uint) error
	SaveExamQuestionsToBankAtomic(ctx context.Context, teacherID, examID uint, questionIDs []uint, category, difficulty string) ([]models.QuestionBankItem, error)

	StartAttemptAtomic(ctx context.Context, examID, studentID uint, confirmed bool, accessPassword string, now time.Time) (*models.ExamAttempt, *models.Exam, bool, error)
	FindAttemptByID(ctx context.Context, id uint) (*models.ExamAttempt, error)
	FindAttemptByExamAndUser(ctx context.Context, examID, userID uint) (*models.ExamAttempt, error)
	FindAttemptsByExamIDsAndUser(ctx context.Context, examIDs []uint, userID uint) (map[uint]models.ExamAttempt, error)
	FindAllInProgressAttempts(ctx context.Context) ([]models.ExamAttempt, error)
	FindInProgressAttemptDeadlines(ctx context.Context) ([]InProgressAttemptDeadlineRow, error)
	FindInProgressAttemptsByUserID(ctx context.Context, userID uint) ([]models.ExamAttempt, error)
	ListAttemptsByExamID(ctx context.Context, examID uint) ([]models.ExamAttempt, error)
	ListAttemptsByUserID(ctx context.Context, userID uint) ([]models.ExamAttempt, error)
	ListAttemptsByUserIDPaginated(ctx context.Context, userID uint, page, pageSize int) ([]models.ExamAttempt, int64, error)
	CountAttemptsByExamID(ctx context.Context, examID uint) (int64, error)
	CountAttemptsByExamIDs(ctx context.Context, examIDs []uint) (map[uint]int64, error)
	CountAttemptsByUserIDsForTeacher(ctx context.Context, userIDs []uint, teacherID uint) (map[uint]int, error)
	UpdateAttemptScoreAtomic(ctx context.Context, teacherID, attemptID uint, score float64, teacherNote string) (*models.ExamAttempt, string, error)
	ResetAttemptAtomic(ctx context.Context, teacherID, attemptID uint) (studentID uint, examTitle string, err error)

	SaveAnswersAtomic(ctx context.Context, attemptID, studentID uint, answers []models.AttemptAnswer, gracePeriod time.Duration) error
	RecordViolationAtomic(ctx context.Context, attemptID, studentID uint, maxViolations int, reason string) (attempt *models.ExamAttempt, autoSubmitted bool, err error)
	SubmitAttemptAtomic(ctx context.Context, attemptID, studentID uint, answers []models.AttemptAnswer, gracePeriod time.Duration) (*SubmitAttemptOutcome, error)
	GradeAttemptAtomic(ctx context.Context, attemptID uint) (attempt *models.ExamAttempt, graded bool, err error)
	GetAttemptAnswers(ctx context.Context, attemptID uint) ([]models.AttemptAnswer, error)

	CreateAuditLog(ctx context.Context, log *models.AuditLog) error
	ListAuditLogsByTeacher(ctx context.Context, teacherID uint, page, pageSize int) ([]models.AuditLog, int64, error)
}

func lockForUpdate(tx *gorm.DB) *gorm.DB {
	if tx.Dialector.Name() == "sqlite" {
		return tx
	}
	return tx.Clauses(clause.Locking{Strength: "UPDATE"})
}

func lockForShare(tx *gorm.DB) *gorm.DB {
	if tx.Dialector.Name() == "sqlite" {
		return tx
	}
	return tx.Clauses(clause.Locking{Strength: "SHARE"})
}

func computeAttemptDeadline(startedAt time.Time, exam models.Exam) time.Time {
	durationDeadline := startedAt.Add(time.Duration(exam.Duration) * time.Minute)
	if durationDeadline.Before(exam.EndTime) {
		return durationDeadline
	}
	return exam.EndTime
}

type gormExamRepository struct {
	db *gorm.DB
}

func NewExamRepository(db *gorm.DB) ExamRepository {
	return &gormExamRepository{db: db}
}

func (r *gormExamRepository) CreateExam(ctx context.Context, exam *models.Exam) error {
	if exam.ClassroomID == nil {
		return r.db.WithContext(ctx).Create(exam).Error
	}
	// Rule 6A (P1-7): lock target classroom FOR SHARE inside TX so concurrent classroom deletion
	// cannot leave a newly created exam bound to a soft-deleted classroom.
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var cls models.Classroom
		if err := lockForShare(tx).First(&cls, *exam.ClassroomID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrInvalidClassroom
			}
			return err
		}
		if cls.TeacherID != exam.TeacherID {
			return apperror.ErrInvalidClassroom
		}
		return tx.Create(exam).Error
	})
}

func (r *gormExamRepository) CloneExamAtomic(ctx context.Context, teacherID, sourceExamID uint, clone *models.Exam) (*models.Exam, error) {
	var created models.Exam
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Lock target classroom FOR SHARE first (consistent lock order: classrooms -> exams).
		if clone.ClassroomID != nil {
			var cls models.Classroom
			if err := lockForShare(tx).First(&cls, *clone.ClassroomID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrInvalidClassroom
				}
				return err
			}
			if cls.TeacherID != teacherID {
				return apperror.ErrInvalidClassroom
			}
		}

		var src models.Exam
		if err := tx.First(&src, sourceExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if src.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}

		var srcQuestions []models.Question
		if err := tx.Where("exam_id = ?", src.ID).Order("sort_order ASC, id ASC").Find(&srcQuestions).Error; err != nil {
			return err
		}

		newExam := *clone
		newExam.ID = 0
		newExam.TeacherID = teacherID
		newExam.Status = "draft"
		newExam.PublishedAt = nil
		if err := tx.Create(&newExam).Error; err != nil {
			return err
		}

		if len(srcQuestions) > 0 {
			clonedQuestions := make([]models.Question, len(srcQuestions))
			for i, q := range srcQuestions {
				clonedQuestions[i] = models.Question{
					ExamID:        newExam.ID,
					SortOrder:     q.SortOrder,
					Prompt:        q.Prompt,
					OptionA:       q.OptionA,
					OptionB:       q.OptionB,
					OptionC:       q.OptionC,
					OptionD:       q.OptionD,
					CorrectOption: q.CorrectOption,
					Points:        q.Points,
				}
			}
			if err := tx.Create(&clonedQuestions).Error; err != nil {
				return err
			}
		}

		if err := tx.Create(&models.AuditLog{
			ActorID:   teacherID,
			Action:    "CLONE_EXAM",
			TargetID:  newExam.ID,
			Details:   fmt.Sprintf("Tạo bản sao đề thi %s (%s) từ đề #%d (%s) với %d câu hỏi", newExam.ExamCode, newExam.Title, src.ID, src.ExamCode, len(srcQuestions)),
			CreatedAt: time.Now(),
		}).Error; err != nil {
			return err
		}

		return tx.Preload("Questions", func(db *gorm.DB) *gorm.DB {
			return db.Order("sort_order ASC, id ASC")
		}).First(&created, newExam.ID).Error
	})
	if err != nil {
		return nil, err
	}
	return &created, nil
}

func (r *gormExamRepository) FindExamByID(ctx context.Context, id uint) (*models.Exam, error) {
	var exam models.Exam
	if err := r.db.WithContext(ctx).First(&exam, id).Error; err != nil {
		return nil, err
	}
	return &exam, nil
}

func (r *gormExamRepository) FindExamByIDWithQuestions(ctx context.Context, id uint) (*models.Exam, error) {
	var exam models.Exam
	if err := r.db.WithContext(ctx).Preload("Questions", func(db *gorm.DB) *gorm.DB {
		return db.Order("sort_order ASC, id ASC")
	}).First(&exam, id).Error; err != nil {
		return nil, err
	}
	return &exam, nil
}

func (r *gormExamRepository) FindExamByCode(ctx context.Context, code string) (*models.Exam, error) {
	var exam models.Exam
	if err := r.db.WithContext(ctx).Where("exam_code = ?", code).First(&exam).Error; err != nil {
		return nil, err
	}
	return &exam, nil
}

func (r *gormExamRepository) ListExamsByTeacher(ctx context.Context, teacherID uint) ([]models.Exam, error) {
	var exams []models.Exam
	err := r.db.WithContext(ctx).Where("teacher_id = ?", teacherID).Order("created_at DESC").Find(&exams).Error
	return exams, err
}

func (r *gormExamRepository) ListExamsByTeacherPaginated(ctx context.Context, teacherID uint, page, pageSize int) ([]models.Exam, int64, error) {
	db := r.db.WithContext(ctx).Model(&models.Exam{}).Where("teacher_id = ?", teacherID)

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var exams []models.Exam
	err := db.Order("created_at DESC, id DESC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Find(&exams).Error
	return exams, total, err
}

func (r *gormExamRepository) UpdateExamAtomic(
	ctx context.Context,
	teacherID, examID uint,
	updates map[string]interface{},
	checkNoQuestionsForPublish bool,
) (*models.Exam, error) {
	var updated models.Exam
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Rule 6A (P1-7): determine any classroom row involved and lock classrooms FOR SHARE
		// BEFORE locking exams FOR UPDATE (matching ClassroomRepository.DeleteAtomic lock order).
		var peek models.Exam
		if err := tx.Select("id, classroom_id").First(&peek, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}

		var targetClsID *uint
		if rawCls, exists := updates["classroom_id"]; exists {
			switch val := rawCls.(type) {
			case uint:
				if val > 0 {
					v := val
					targetClsID = &v
				}
			case *uint:
				if val != nil && *val > 0 {
					v := *val
					targetClsID = &v
				}
			}
		} else if checkNoQuestionsForPublish && peek.ClassroomID != nil {
			v := *peek.ClassroomID
			targetClsID = &v
		}

		if targetClsID != nil {
			var cls models.Classroom
			if err := lockForShare(tx).First(&cls, *targetClsID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrInvalidClassroom
				}
				return err
			}
			if cls.TeacherID != teacherID {
				return apperror.ErrInvalidClassroom
			}
		}

		var exam models.Exam
		if err := lockForUpdate(tx).First(&exam, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}

		// Re-verify if exam.ClassroomID changed before lock acquisition when publishing.
		if _, hasClsUpdate := updates["classroom_id"]; !hasClsUpdate && checkNoQuestionsForPublish && exam.ClassroomID != nil &&
			(targetClsID == nil || *targetClsID != *exam.ClassroomID) {
			var cls models.Classroom
			if err := lockForShare(tx).First(&cls, *exam.ClassroomID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrInvalidClassroom
				}
				return err
			}
			if cls.TeacherID != teacherID {
				return apperror.ErrInvalidClassroom
			}
		}

		// Ended Exam Guard: once a published exam has ended (now > end_time),
		// lock ALL exam fields permanently so historical exam metadata, answer visibility (Rule 3B),
		// and student access to past exams/results cannot be altered. Teachers must clone the exam instead.
		now := time.Now()
		if exam.Status == "published" && now.After(exam.EndTime) {
			return apperror.ErrExamEndedLocked
		}

		// Rule 1A + Live Exam Guard: once any student attempt exists (in_progress or completed)
		// OR while a published exam is currently live (start_time <= now <= end_time),
		// lock ALL exam fields (including title/description) — teachers must clone the exam instead.
		var attemptCount int64
		if err := tx.Model(&models.ExamAttempt{}).Where("exam_id = ?", examID).Count(&attemptCount).Error; err != nil {
			return err
		}
		if attemptCount > 0 {
			return apperror.ErrExamHasAttemptsLocked
		}
		isLiveNow := exam.Status == "published" && !now.Before(exam.StartTime) && !now.After(exam.EndTime)
		if isLiveNow {
			return apperror.ErrExamInProgressLocked
		}

		// Re-validate time range against current DB values in case of concurrent edits.
		effectiveStart := exam.StartTime
		effectiveEnd := exam.EndTime
		if v, ok := updates["start_time"].(time.Time); ok {
			effectiveStart = v
		}
		if v, ok := updates["end_time"].(time.Time); ok {
			effectiveEnd = v
		}
		if !effectiveEnd.After(effectiveStart) {
			return apperror.ErrInvalidTimeRange
		}

		if checkNoQuestionsForPublish && exam.Status != "published" {
			if !effectiveEnd.After(now) {
				return apperror.ErrExamEndTimeInPast
			}
			var qCount int64
			if err := tx.Model(&models.Question{}).Where("exam_id = ?", examID).Count(&qCount).Error; err != nil {
				return err
			}
			if qCount == 0 {
				return apperror.ErrNoQuestionsInExam
			}
			if exam.PublishedAt == nil {
				updates["published_at"] = &now
			}
		}

		if len(updates) > 0 {
			if err := tx.Model(&models.Exam{}).Where("id = ?", examID).Updates(updates).Error; err != nil {
				return err
			}
		}
		if err := tx.First(&updated, examID).Error; err != nil {
			return err
		}
		updated.AttemptCount = attemptCount
		return nil
	})
	if err != nil {
		return nil, err
	}
	return &updated, nil
}

func (r *gormExamRepository) PublishExamAtomic(ctx context.Context, teacherID, examID uint) (*models.Exam, error) {
	var published models.Exam
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Rule 6A (P1-7): lock classroom FOR SHARE before locking exam FOR UPDATE
		// to match ClassroomRepository.DeleteAtomic lock order and prevent PG deadlocks.
		var peek models.Exam
		if err := tx.Select("id, classroom_id").First(&peek, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if peek.ClassroomID != nil {
			var cls models.Classroom
			if err := lockForShare(tx).First(&cls, *peek.ClassroomID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrInvalidClassroom
				}
				return err
			}
			if cls.TeacherID != teacherID {
				return apperror.ErrInvalidClassroom
			}
		}

		var exam models.Exam
		if err := lockForUpdate(tx).First(&exam, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}
		if exam.ClassroomID != nil && (peek.ClassroomID == nil || *peek.ClassroomID != *exam.ClassroomID) {
			var cls models.Classroom
			if err := lockForShare(tx).First(&cls, *exam.ClassroomID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrInvalidClassroom
				}
				return err
			}
			if cls.TeacherID != teacherID {
				return apperror.ErrInvalidClassroom
			}
		}

		// Idempotent: if already published, keep original published_at intact.
		if exam.Status == "published" {
			published = exam
			return nil
		}

		now := time.Now()
		if !exam.EndTime.After(now) {
			return apperror.ErrExamEndTimeInPast
		}

		var qCount int64
		if err := tx.Model(&models.Question{}).Where("exam_id = ?", examID).Count(&qCount).Error; err != nil {
			return err
		}
		if qCount == 0 {
			return apperror.ErrNoQuestionsInExam
		}

		updates := map[string]interface{}{
			"status": "published",
		}
		if exam.PublishedAt == nil {
			updates["published_at"] = &now
		}
		if err := tx.Model(&models.Exam{}).Where("id = ? AND status != ?", examID, "published").Updates(updates).Error; err != nil {
			return err
		}
		return tx.First(&published, examID).Error
	})
	if err != nil {
		return nil, err
	}
	return &published, nil
}

func (r *gormExamRepository) DeleteExamAtomic(ctx context.Context, teacherID, examID uint) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var exam models.Exam
		if err := lockForUpdate(tx).First(&exam, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}

		// Rule 1A + Live Exam Guard: forbid deleting an exam that already has student attempts
		// or is currently live (published and start_time <= now <= end_time).
		var attemptCount int64
		if err := tx.Model(&models.ExamAttempt{}).Where("exam_id = ?", examID).Count(&attemptCount).Error; err != nil {
			return err
		}
		if attemptCount > 0 {
			return apperror.ErrExamHasAttemptsLocked
		}
		now := time.Now()
		if exam.Status == "published" && !now.Before(exam.StartTime) && !now.After(exam.EndTime) {
			return apperror.ErrExamInProgressLocked
		}

		if err := tx.Where("exam_id = ?", examID).Delete(&models.Appeal{}).Error; err != nil {
			return err
		}
		if err := tx.Where("exam_id = ?", examID).Delete(&models.Question{}).Error; err != nil {
			return err
		}
		if err := tx.Delete(&models.Exam{}, examID).Error; err != nil {
			return err
		}

		return tx.Create(&models.AuditLog{
			ActorID:   teacherID,
			Action:    "DELETE_EXAM",
			TargetID:  examID,
			Details:   fmt.Sprintf("Deleted exam %s (%s)", exam.ExamCode, exam.Title),
			CreatedAt: time.Now(),
		}).Error
	})
}

func (r *gormExamRepository) GetPublishedExams(ctx context.Context, enrolledClassIDs []uint) ([]models.Exam, error) {
	var exams []models.Exam
	query := r.db.WithContext(ctx).Where("status = ?", "published")
	if len(enrolledClassIDs) > 0 {
		query = query.Where("classroom_id IS NULL OR classroom_id IN ?", enrolledClassIDs)
	} else {
		query = query.Where("classroom_id IS NULL")
	}
	err := query.Order("start_time DESC, id DESC").Find(&exams).Error
	return exams, err
}

func (r *gormExamRepository) GetPublishedExamsPaginated(ctx context.Context, enrolledClassIDs []uint, page, pageSize int) ([]models.Exam, int64, error) {
	query := r.db.WithContext(ctx).Model(&models.Exam{}).Where("status = ?", "published")
	if len(enrolledClassIDs) > 0 {
		query = query.Where("classroom_id IS NULL OR classroom_id IN ?", enrolledClassIDs)
	} else {
		query = query.Where("classroom_id IS NULL")
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var exams []models.Exam
	err := query.Order("start_time DESC, id DESC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Find(&exams).Error
	return exams, total, err
}

func (r *gormExamRepository) GetAllClassrooms(ctx context.Context) ([]models.Classroom, error) {
	var classrooms []models.Classroom
	err := r.db.WithContext(ctx).Find(&classrooms).Error
	return classrooms, err
}

func (r *gormExamRepository) FindClassroomsByIDs(ctx context.Context, ids []uint) ([]models.Classroom, error) {
	uniqueIDs := dedupUintIDs(ids)
	if len(uniqueIDs) == 0 {
		return []models.Classroom{}, nil
	}
	var classrooms []models.Classroom
	err := r.db.WithContext(ctx).Where("id IN ?", uniqueIDs).Find(&classrooms).Error
	return classrooms, err
}

func (r *gormExamRepository) FindClassroomByID(ctx context.Context, id uint) (*models.Classroom, error) {
	var classroom models.Classroom
	if err := r.db.WithContext(ctx).First(&classroom, id).Error; err != nil {
		return nil, err
	}
	return &classroom, nil
}

func (r *gormExamRepository) AddQuestionsIfDraft(ctx context.Context, teacherID, examID uint, questions []models.Question) ([]models.Question, error) {
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var exam models.Exam
		if err := lockForUpdate(tx).First(&exam, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}
		if exam.Status != "draft" {
			return apperror.ErrExamNotDraft
		}

		var maxOrder int
		if err := tx.Model(&models.Question{}).
			Where("exam_id = ?", examID).
			Select("COALESCE(MAX(sort_order), 0)").
			Scan(&maxOrder).Error; err != nil {
			return err
		}

		for i := range questions {
			questions[i].ExamID = examID
			questions[i].SortOrder = maxOrder + i + 1
			if err := tx.Create(&questions[i]).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return questions, nil
}

func (r *gormExamRepository) UpdateQuestionIfDraft(ctx context.Context, teacherID, questionID uint, apply func(*models.Question)) (*models.Question, error) {
	var updated models.Question
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var q models.Question
		if err := tx.First(&q, questionID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrQuestionNotFound
			}
			return err
		}

		var exam models.Exam
		if err := lockForUpdate(tx).First(&exam, q.ExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrPermissionDenied
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}
		if exam.Status != "draft" {
			return apperror.ErrExamNotDraft
		}

		apply(&q)
		if err := tx.Model(&models.Question{}).Where("id = ?", q.ID).Updates(map[string]interface{}{
			"prompt":         q.Prompt,
			"option_a":       q.OptionA,
			"option_b":       q.OptionB,
			"option_c":       q.OptionC,
			"option_d":       q.OptionD,
			"correct_option": q.CorrectOption,
			"points":         q.Points,
		}).Error; err != nil {
			return err
		}
		return tx.First(&updated, q.ID).Error
	})
	if err != nil {
		return nil, err
	}
	return &updated, nil
}

func (r *gormExamRepository) DeleteQuestionIfDraft(ctx context.Context, teacherID, questionID uint) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var q models.Question
		if err := tx.First(&q, questionID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrQuestionNotFound
			}
			return err
		}

		var exam models.Exam
		if err := lockForUpdate(tx).First(&exam, q.ExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrPermissionDenied
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}
		if exam.Status != "draft" {
			return apperror.ErrExamNotDraft
		}

		return tx.Delete(&models.Question{}, q.ID).Error
	})
}

func (r *gormExamRepository) GetQuestionStats(ctx context.Context, examID uint) (count int64, points float64, err error) {
	var stats struct {
		Count  int64
		Points float64
	}
	err = r.db.WithContext(ctx).Model(&models.Question{}).
		Where("exam_id = ?", examID).
		Select("COUNT(id) AS count, COALESCE(SUM(points), 0) AS points").
		Scan(&stats).Error
	return stats.Count, stats.Points, err
}

func (r *gormExamRepository) GetQuestionStatsByExamIDs(ctx context.Context, examIDs []uint) (map[uint]ExamQuestionStats, error) {
	uniqueIDs := dedupUintIDs(examIDs)
	result := make(map[uint]ExamQuestionStats, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return result, nil
	}
	var rows []struct {
		ExamID uint
		Count  int64
		Points float64
	}
	err := r.db.WithContext(ctx).Model(&models.Question{}).
		Select("exam_id, COUNT(id) AS count, COALESCE(SUM(points), 0) AS points").
		Where("exam_id IN ?", uniqueIDs).
		Group("exam_id").
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		result[row.ExamID] = ExamQuestionStats{
			Count:  row.Count,
			Points: row.Points,
		}
	}
	return result, nil
}

func (r *gormExamRepository) GetQuestionsByExamID(ctx context.Context, examID uint) ([]models.Question, error) {
	var questions []models.Question
	err := r.db.WithContext(ctx).Where("exam_id = ?", examID).Order("sort_order ASC, id ASC").Find(&questions).Error
	return questions, err
}

func dedupUintIDs(ids []uint) []uint {
	if len(ids) == 0 {
		return nil
	}
	seen := make(map[uint]struct{}, len(ids))
	out := make([]uint, 0, len(ids))
	for _, id := range ids {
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

func (r *gormExamRepository) ListReusableExamQuestions(ctx context.Context, teacherID uint, filter ReusableQuestionFilter) ([]ReusableQuestionRow, int64, error) {
	db := r.db.WithContext(ctx).
		Table("questions").
		Joins("JOIN exams ON exams.id = questions.exam_id").
		Where("exams.teacher_id = ? AND exams.deleted_at IS NULL", teacherID)

	if filter.ExamID != nil && *filter.ExamID > 0 {
		db = db.Where("questions.exam_id = ?", *filter.ExamID)
	}
	if filter.ExcludeExamID != nil && *filter.ExcludeExamID > 0 {
		db = db.Where("questions.exam_id <> ?", *filter.ExcludeExamID)
	}
	if q := strings.ToLower(strings.TrimSpace(filter.Query)); q != "" {
		term := "%" + q + "%"
		db = db.Where(
			"LOWER(questions.prompt) LIKE ? OR LOWER(questions.option_a) LIKE ? OR LOWER(questions.option_b) LIKE ? OR LOWER(questions.option_c) LIKE ? OR LOWER(questions.option_d) LIKE ? OR LOWER(exams.title) LIKE ? OR LOWER(exams.exam_code) LIKE ?",
			term, term, term, term, term, term, term,
		)
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	page := filter.Page
	if page < 1 {
		page = 1
	}
	pageSize := filter.PageSize
	if pageSize < 1 {
		pageSize = 20
	}

	var rows []ReusableQuestionRow
	err := db.Select(`
			questions.id,
			questions.exam_id,
			exams.exam_code,
			exams.title AS exam_title,
			exams.status AS exam_status,
			questions.sort_order,
			questions.prompt,
			questions.option_a,
			questions.option_b,
			questions.option_c,
			questions.option_d,
			questions.correct_option,
			questions.points,
			questions.created_at
		`).
		Order("questions.created_at DESC, questions.id DESC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Scan(&rows).Error
	return rows, total, err
}

func (r *gormExamRepository) CopyQuestionsToExamIfDraft(
	ctx context.Context,
	teacherID, targetExamID uint,
	sourceQuestionIDs, bankItemIDs []uint,
) ([]models.Question, error) {
	qIDs := dedupUintIDs(sourceQuestionIDs)
	bIDs := dedupUintIDs(bankItemIDs)
	if len(qIDs) == 0 && len(bIDs) == 0 {
		return nil, apperror.ErrEmptyQuestions
	}

	var created []models.Question
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var targetExam models.Exam
		if err := lockForUpdate(tx).First(&targetExam, targetExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if targetExam.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}
		if targetExam.Status != "draft" {
			return apperror.ErrExamNotDraft
		}

		toInsert := make([]models.Question, 0, len(qIDs)+len(bIDs))

		if len(qIDs) > 0 {
			var srcQuestions []models.Question
			if err := tx.Table("questions").
				Select("questions.*").
				Joins("JOIN exams ON exams.id = questions.exam_id").
				Where("questions.id IN ? AND exams.teacher_id = ? AND exams.deleted_at IS NULL", qIDs, teacherID).
				Find(&srcQuestions).Error; err != nil {
				return err
			}
			qMap := make(map[uint]models.Question, len(srcQuestions))
			for _, q := range srcQuestions {
				qMap[q.ID] = q
			}
			for _, reqID := range qIDs {
				q, ok := qMap[reqID]
				if !ok {
					return apperror.ErrQuestionNotFound
				}
				toInsert = append(toInsert, models.Question{
					ExamID:        targetExamID,
					Prompt:        q.Prompt,
					OptionA:       q.OptionA,
					OptionB:       q.OptionB,
					OptionC:       q.OptionC,
					OptionD:       q.OptionD,
					CorrectOption: q.CorrectOption,
					Points:        q.Points,
				})
			}
		}

		if len(bIDs) > 0 {
			var bankItems []models.QuestionBankItem
			if err := tx.Where("id IN ? AND teacher_id = ?", bIDs, teacherID).Find(&bankItems).Error; err != nil {
				return err
			}
			bMap := make(map[uint]models.QuestionBankItem, len(bankItems))
			for _, b := range bankItems {
				bMap[b.ID] = b
			}
			for _, reqID := range bIDs {
				b, ok := bMap[reqID]
				if !ok {
					return apperror.ErrQuestionBankItemNotFound
				}
				toInsert = append(toInsert, models.Question{
					ExamID:        targetExamID,
					Prompt:        b.Prompt,
					OptionA:       b.OptionA,
					OptionB:       b.OptionB,
					OptionC:       b.OptionC,
					OptionD:       b.OptionD,
					CorrectOption: b.CorrectOption,
					Points:        b.Points,
				})
			}
		}

		var maxOrder int
		if err := tx.Model(&models.Question{}).
			Where("exam_id = ?", targetExamID).
			Select("COALESCE(MAX(sort_order), 0)").
			Scan(&maxOrder).Error; err != nil {
			return err
		}

		for i := range toInsert {
			toInsert[i].SortOrder = maxOrder + i + 1
			if err := tx.Create(&toInsert[i]).Error; err != nil {
				return err
			}
		}

		if err := tx.Create(&models.AuditLog{
			ActorID:   teacherID,
			Action:    "COPY_QUESTIONS",
			TargetID:  targetExamID,
			Details:   fmt.Sprintf("Sao chép %d câu hỏi (%d từ đề cũ, %d từ ngân hàng câu hỏi) vào đề %s (%s)", len(toInsert), len(qIDs), len(bIDs), targetExam.ExamCode, targetExam.Title),
			CreatedAt: time.Now(),
		}).Error; err != nil {
			return err
		}

		created = toInsert
		return nil
	})
	if err != nil {
		return nil, err
	}
	return created, nil
}

func (r *gormExamRepository) CreateQuestionBankItem(ctx context.Context, item *models.QuestionBankItem) error {
	return r.db.WithContext(ctx).Create(item).Error
}

func (r *gormExamRepository) BulkCreateQuestionBankItems(ctx context.Context, items []models.QuestionBankItem) ([]models.QuestionBankItem, error) {
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		for i := range items {
			if err := tx.Create(&items[i]).Error; err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return items, nil
}

func (r *gormExamRepository) ListQuestionBankItems(ctx context.Context, teacherID uint, filter QuestionBankFilter) ([]models.QuestionBankItem, int64, []string, error) {
	db := r.db.WithContext(ctx).Model(&models.QuestionBankItem{}).Where("teacher_id = ?", teacherID)

	if cat := strings.TrimSpace(filter.Category); cat != "" {
		db = db.Where("LOWER(category) = ?", strings.ToLower(cat))
	}
	if diff := strings.ToLower(strings.TrimSpace(filter.Difficulty)); diff != "" {
		db = db.Where("difficulty = ?", diff)
	}
	if q := strings.ToLower(strings.TrimSpace(filter.Query)); q != "" {
		term := "%" + q + "%"
		db = db.Where(
			"LOWER(prompt) LIKE ? OR LOWER(option_a) LIKE ? OR LOWER(option_b) LIKE ? OR LOWER(option_c) LIKE ? OR LOWER(option_d) LIKE ? OR LOWER(category) LIKE ?",
			term, term, term, term, term, term,
		)
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, nil, err
	}

	page := filter.Page
	if page < 1 {
		page = 1
	}
	pageSize := filter.PageSize
	if pageSize < 1 {
		pageSize = 20
	}

	var items []models.QuestionBankItem
	if err := db.Order("created_at DESC, id DESC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Find(&items).Error; err != nil {
		return nil, 0, nil, err
	}

	var categories []string
	_ = r.db.WithContext(ctx).Model(&models.QuestionBankItem{}).
		Where("teacher_id = ? AND category <> ''", teacherID).
		Distinct("category").
		Order("category ASC").
		Pluck("category", &categories).Error
	if categories == nil {
		categories = []string{}
	}

	return items, total, categories, nil
}

func (r *gormExamRepository) UpdateQuestionBankItem(ctx context.Context, teacherID, itemID uint, apply func(*models.QuestionBankItem)) (*models.QuestionBankItem, error) {
	var updated models.QuestionBankItem
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var item models.QuestionBankItem
		if err := lockForUpdate(tx).First(&item, itemID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrQuestionBankItemNotFound
			}
			return err
		}
		if item.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}

		apply(&item)
		if err := tx.Model(&models.QuestionBankItem{}).Where("id = ?", item.ID).Updates(map[string]interface{}{
			"category":       item.Category,
			"difficulty":     item.Difficulty,
			"prompt":         item.Prompt,
			"option_a":       item.OptionA,
			"option_b":       item.OptionB,
			"option_c":       item.OptionC,
			"option_d":       item.OptionD,
			"correct_option": item.CorrectOption,
			"points":         item.Points,
		}).Error; err != nil {
			return err
		}
		return tx.First(&updated, item.ID).Error
	})
	if err != nil {
		return nil, err
	}
	return &updated, nil
}

func (r *gormExamRepository) DeleteQuestionBankItem(ctx context.Context, teacherID, itemID uint) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var item models.QuestionBankItem
		if err := lockForUpdate(tx).First(&item, itemID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrQuestionBankItemNotFound
			}
			return err
		}
		if item.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}
		return tx.Delete(&models.QuestionBankItem{}, item.ID).Error
	})
}

func (r *gormExamRepository) SaveExamQuestionsToBankAtomic(
	ctx context.Context,
	teacherID, examID uint,
	questionIDs []uint,
	category, difficulty string,
) ([]models.QuestionBankItem, error) {
	reqIDs := dedupUintIDs(questionIDs)

	var created []models.QuestionBankItem
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var exam models.Exam
		if err := tx.First(&exam, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrExamNotFound
		}

		var srcQuestions []models.Question
		q := tx.Where("exam_id = ?", examID).Order("sort_order ASC, id ASC")
		if len(reqIDs) > 0 {
			q = q.Where("id IN ?", reqIDs)
		}
		if err := q.Find(&srcQuestions).Error; err != nil {
			return err
		}
		if len(reqIDs) > 0 && len(srcQuestions) != len(reqIDs) {
			return apperror.ErrQuestionNotFound
		}
		if len(srcQuestions) == 0 {
			return apperror.ErrEmptyQuestions
		}

		cat := strings.TrimSpace(category)
		if cat == "" {
			cat = strings.TrimSpace(exam.Title)
			if runes := []rune(cat); len(runes) > 120 {
				cat = string(runes[:120])
			}
		}
		diff := strings.ToLower(strings.TrimSpace(difficulty))
		if diff == "" {
			diff = models.DifficultyMedium
		}

		items := make([]models.QuestionBankItem, len(srcQuestions))
		for i, sq := range srcQuestions {
			items[i] = models.QuestionBankItem{
				TeacherID:     teacherID,
				Category:      cat,
				Difficulty:    diff,
				Prompt:        sq.Prompt,
				OptionA:       sq.OptionA,
				OptionB:       sq.OptionB,
				OptionC:       sq.OptionC,
				OptionD:       sq.OptionD,
				CorrectOption: sq.CorrectOption,
				Points:        sq.Points,
			}
			if err := tx.Create(&items[i]).Error; err != nil {
				return err
			}
		}

		created = items
		return nil
	})
	if err != nil {
		return nil, err
	}
	return created, nil
}

func (r *gormExamRepository) StartAttemptAtomic(
	ctx context.Context,
	examID, studentID uint,
	confirmed bool,
	accessPassword string,
	now time.Time,
) (*models.ExamAttempt, *models.Exam, bool, error) {
	var (
		attempt models.ExamAttempt
		exam    models.Exam
		created bool
	)

	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockForShare(tx).First(&exam, examID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}
		if exam.Status != "published" {
			return apperror.ErrExamNotPublished
		}
		if now.Before(exam.StartTime) {
			return apperror.ErrExamNotStarted
		}
		if now.After(exam.EndTime) {
			return apperror.ErrExamEnded
		}

		if exam.ClassroomID != nil {
			var memberCount int64
			if err := tx.Model(&models.ClassroomMember{}).
				Where("classroom_id = ? AND student_id = ? AND status = ?", *exam.ClassroomID, studentID, models.MemberStatusApproved).
				Count(&memberCount).Error; err != nil {
				return err
			}
			if memberCount == 0 {
				return apperror.ErrExamNotEnrolled
			}
		}

		err := tx.Where("exam_id = ? AND user_id = ?", examID, studentID).First(&attempt).Error
		if err == nil {
			return nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}

		if !confirmed {
			return apperror.ErrParticipationNotConfirmed
		}

		expectedPwd := strings.TrimSpace(exam.AccessPassword)
		if expectedPwd != "" {
			providedPwd := strings.TrimSpace(accessPassword)
			if subtle.ConstantTimeCompare([]byte(providedPwd), []byte(expectedPwd)) != 1 {
				return apperror.ErrInvalidExamPassword
			}
		}

		newAttempt := models.ExamAttempt{
			ExamID:         examID,
			UserID:         studentID,
			Status:         "in_progress",
			StartedAt:      now,
			ViolationCount: 0,
		}
		res := tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "exam_id"}, {Name: "user_id"}},
			DoNothing: true,
		}).Create(&newAttempt)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			if err := tx.Where("exam_id = ? AND user_id = ?", examID, studentID).First(&attempt).Error; err != nil {
				return err
			}
			return nil
		}

		attempt = newAttempt
		created = true
		return nil
	})
	if err != nil {
		return nil, nil, false, err
	}
	return &attempt, &exam, created, nil
}

func (r *gormExamRepository) FindAttemptByID(ctx context.Context, id uint) (*models.ExamAttempt, error) {
	var attempt models.ExamAttempt
	if err := r.db.WithContext(ctx).First(&attempt, id).Error; err != nil {
		return nil, err
	}
	return &attempt, nil
}

func (r *gormExamRepository) FindAttemptByExamAndUser(ctx context.Context, examID, userID uint) (*models.ExamAttempt, error) {
	var attempt models.ExamAttempt
	if err := r.db.WithContext(ctx).Where("exam_id = ? AND user_id = ?", examID, userID).First(&attempt).Error; err != nil {
		return nil, err
	}
	return &attempt, nil
}

func (r *gormExamRepository) FindAttemptsByExamIDsAndUser(ctx context.Context, examIDs []uint, userID uint) (map[uint]models.ExamAttempt, error) {
	uniqueIDs := dedupUintIDs(examIDs)
	result := make(map[uint]models.ExamAttempt, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return result, nil
	}
	var attempts []models.ExamAttempt
	if err := r.db.WithContext(ctx).
		Where("user_id = ? AND exam_id IN ?", userID, uniqueIDs).
		Find(&attempts).Error; err != nil {
		return nil, err
	}
	for _, a := range attempts {
		result[a.ExamID] = a
	}
	return result, nil
}

func (r *gormExamRepository) FindAllInProgressAttempts(ctx context.Context) ([]models.ExamAttempt, error) {
	var attempts []models.ExamAttempt
	err := r.db.WithContext(ctx).Where("status = ?", "in_progress").Find(&attempts).Error
	return attempts, err
}

func (r *gormExamRepository) FindInProgressAttemptDeadlines(ctx context.Context) ([]InProgressAttemptDeadlineRow, error) {
	var rows []InProgressAttemptDeadlineRow
	err := r.db.WithContext(ctx).
		Table("exam_attempts").
		Select("exam_attempts.id, exam_attempts.exam_id, exam_attempts.started_at, exams.duration AS exam_duration, exams.end_time AS exam_end_time").
		Joins("JOIN exams ON exams.id = exam_attempts.exam_id").
		Where("exam_attempts.status = ? AND exams.deleted_at IS NULL", "in_progress").
		Order("exam_attempts.started_at ASC, exam_attempts.id ASC").
		Scan(&rows).Error
	return rows, err
}

func (r *gormExamRepository) FindInProgressAttemptsByUserID(ctx context.Context, userID uint) ([]models.ExamAttempt, error) {
	var attempts []models.ExamAttempt
	err := r.db.WithContext(ctx).
		Where("user_id = ? AND status = ?", userID, "in_progress").
		Preload("Exam").
		Find(&attempts).Error
	return attempts, err
}

func (r *gormExamRepository) ListAttemptsByExamID(ctx context.Context, examID uint) ([]models.ExamAttempt, error) {
	var attempts []models.ExamAttempt
	err := r.db.WithContext(ctx).
		Where("exam_id = ?", examID).
		Preload("User", func(db *gorm.DB) *gorm.DB { return db.Unscoped() }).
		Order("started_at DESC").
		Find(&attempts).Error
	return attempts, err
}

func (r *gormExamRepository) ListAttemptsByUserID(ctx context.Context, userID uint) ([]models.ExamAttempt, error) {
	var attempts []models.ExamAttempt
	err := r.db.WithContext(ctx).Where("user_id = ?", userID).Preload("Exam").Order("started_at DESC").Find(&attempts).Error
	return attempts, err
}

func (r *gormExamRepository) ListAttemptsByUserIDPaginated(ctx context.Context, userID uint, page, pageSize int) ([]models.ExamAttempt, int64, error) {
	db := r.db.WithContext(ctx).Model(&models.ExamAttempt{}).Where("user_id = ?", userID)

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var attempts []models.ExamAttempt
	err := db.Preload("Exam").
		Order("started_at DESC, id DESC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Find(&attempts).Error
	return attempts, total, err
}

func (r *gormExamRepository) CountAttemptsByExamID(ctx context.Context, examID uint) (int64, error) {
	var count int64
	err := r.db.WithContext(ctx).Model(&models.ExamAttempt{}).Where("exam_id = ?", examID).Count(&count).Error
	return count, err
}

func (r *gormExamRepository) CountAttemptsByExamIDs(ctx context.Context, examIDs []uint) (map[uint]int64, error) {
	counts := make(map[uint]int64, len(examIDs))
	if len(examIDs) == 0 {
		return counts, nil
	}
	var rows []struct {
		ExamID uint
		Count  int64
	}
	err := r.db.WithContext(ctx).Model(&models.ExamAttempt{}).
		Select("exam_id, COUNT(*) AS count").
		Where("exam_id IN ?", examIDs).
		Group("exam_id").
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		counts[row.ExamID] = row.Count
	}
	return counts, nil
}

func (r *gormExamRepository) CountAttemptsByUserIDsForTeacher(ctx context.Context, userIDs []uint, teacherID uint) (map[uint]int, error) {
	uniqueIDs := dedupUintIDs(userIDs)
	counts := make(map[uint]int, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return counts, nil
	}
	var rows []struct {
		UserID uint
		Count  int
	}
	err := r.db.WithContext(ctx).
		Table("exam_attempts").
		Select("exam_attempts.user_id, COUNT(*) AS count").
		Joins("JOIN exams ON exams.id = exam_attempts.exam_id").
		Where("exam_attempts.user_id IN ? AND exams.teacher_id = ? AND exams.deleted_at IS NULL", uniqueIDs, teacherID).
		Group("exam_attempts.user_id").
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		counts[row.UserID] = row.Count
	}
	return counts, nil
}

func (r *gormExamRepository) UpdateAttemptScoreAtomic(
	ctx context.Context,
	teacherID, attemptID uint,
	score float64,
	teacherNote string,
) (*models.ExamAttempt, string, error) {
	var (
		updated   models.ExamAttempt
		examTitle string
	)
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var existing models.ExamAttempt
		if err := lockForUpdate(tx).First(&existing, attemptID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrAttemptNotFound
			}
			return err
		}

		var exam models.Exam
		if err := tx.First(&exam, existing.ExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrPermissionDenied
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}
		if existing.Status != "completed" {
			return apperror.ErrAttemptNotCompleted
		}

		var maxPoints float64
		if err := tx.Model(&models.Question{}).
			Where("exam_id = ?", existing.ExamID).
			Select("COALESCE(SUM(points), 0)").
			Scan(&maxPoints).Error; err != nil {
			return err
		}
		if score > maxPoints+1e-6 {
			return apperror.ErrScoreExceedsMaxPoints.WithArgs(maxPoints)
		}

		oldScore := existing.Score
		res := tx.Model(&models.ExamAttempt{}).
			Where("id = ? AND status = ?", attemptID, "completed").
			Updates(map[string]interface{}{
				"score":        score,
				"teacher_note": teacherNote,
			})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return apperror.ErrAttemptNotCompleted
		}

		if err := tx.Create(&models.AuditLog{
			ActorID:   teacherID,
			Action:    "UPDATE_SCORE",
			TargetID:  attemptID,
			Details:   fmt.Sprintf("Changed score from %.2f to %.2f. Note: %s", oldScore, score, teacherNote),
			CreatedAt: time.Now(),
		}).Error; err != nil {
			return err
		}

		examTitle = exam.Title
		return tx.First(&updated, attemptID).Error
	})
	if err != nil {
		return nil, "", err
	}
	return &updated, examTitle, nil
}

func (r *gormExamRepository) ResetAttemptAtomic(ctx context.Context, teacherID, attemptID uint) (uint, string, error) {
	var (
		studentID uint
		examTitle string
	)
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var attempt models.ExamAttempt
		if err := lockForUpdate(tx).First(&attempt, attemptID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrAttemptNotFound
			}
			return err
		}

		var exam models.Exam
		if err := tx.First(&exam, attempt.ExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrPermissionDenied
			}
			return err
		}
		if exam.TeacherID != teacherID {
			return apperror.ErrPermissionDenied
		}

		now := time.Now()
		if now.After(exam.EndTime) {
			return apperror.ErrExamEndedResetForbidden
		}
		if attempt.Status == "in_progress" {
			deadline := computeAttemptDeadline(attempt.StartedAt, exam)
			if now.Before(deadline) {
				return apperror.ErrAttemptInProgressResetForbidden
			}
		}

		if err := tx.Where("submission_id = ?", attemptID).Delete(&models.Appeal{}).Error; err != nil {
			return err
		}
		if err := tx.Where("attempt_id = ?", attemptID).Delete(&models.AttemptAnswer{}).Error; err != nil {
			return err
		}
		res := tx.Delete(&models.ExamAttempt{}, attemptID)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return apperror.ErrAttemptNotFound
		}

		if err := tx.Create(&models.AuditLog{
			ActorID:   teacherID,
			Action:    "RESET_ATTEMPT",
			TargetID:  attemptID,
			Details:   fmt.Sprintf("Reset attempt for student ID %d on exam %s", attempt.UserID, exam.ExamCode),
			CreatedAt: time.Now(),
		}).Error; err != nil {
			return err
		}

		studentID = attempt.UserID
		examTitle = exam.Title
		return nil
	})
	if err != nil {
		return 0, "", err
	}
	return studentID, examTitle, nil
}

func (r *gormExamRepository) SaveAnswersAtomic(
	ctx context.Context,
	attemptID, studentID uint,
	answers []models.AttemptAnswer,
	gracePeriod time.Duration,
) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		now := time.Now()

		// Conditional update first: acquires row lock (PostgreSQL) / write lock (SQLite)
		// and ensures only an in_progress attempt owned by studentID can be saved.
		// Never uses tx.Save(attempt) so status, score, and violation_count cannot be clobbered.
		res := tx.Model(&models.ExamAttempt{}).
			Where("id = ? AND user_id = ? AND status = ?", attemptID, studentID, "in_progress").
			Update("last_saved_at", now)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			var existing models.ExamAttempt
			if err := tx.First(&existing, attemptID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrAttemptNotFound
				}
				return err
			}
			if existing.UserID != studentID {
				return apperror.ErrAttemptNotFound
			}
			return apperror.ErrExamAlreadySubmitted
		}

		var attempt models.ExamAttempt
		if err := tx.First(&attempt, attemptID).Error; err != nil {
			return err
		}

		var exam models.Exam
		if err := tx.First(&exam, attempt.ExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}

		deadline := computeAttemptDeadline(attempt.StartedAt, exam)
		if now.After(deadline.Add(gracePeriod)) {
			// Roll back last_saved_at and signal caller to auto-submit.
			return ErrSaveWindowClosed
		}

		if len(answers) == 0 {
			return apperror.ErrNoAnswersProvided
		}

		var validQuestionIDs []uint
		if err := tx.Model(&models.Question{}).
			Where("exam_id = ?", attempt.ExamID).
			Pluck("id", &validQuestionIDs).Error; err != nil {
			return err
		}
		validMap := make(map[uint]bool, len(validQuestionIDs))
		for _, qID := range validQuestionIDs {
			validMap[qID] = true
		}

		rows := make([]models.AttemptAnswer, len(answers))
		for i := range answers {
			if !validMap[answers[i].QuestionID] {
				return apperror.ErrQuestionNotInExam
			}
			rows[i] = models.AttemptAnswer{
				AttemptID:    attemptID,
				QuestionID:   answers[i].QuestionID,
				ChosenOption: answers[i].ChosenOption,
				UpdatedAt:    now,
			}
		}

		return tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "attempt_id"}, {Name: "question_id"}},
			DoUpdates: clause.AssignmentColumns([]string{"chosen_option", "updated_at"}),
		}).Create(&rows).Error
	})
}

func (r *gormExamRepository) RecordViolationAtomic(
	ctx context.Context,
	attemptID, studentID uint,
	maxViolations int,
	reason string,
) (*models.ExamAttempt, bool, error) {
	var (
		attempt       models.ExamAttempt
		autoSubmitted bool
	)

	cleanReason := strings.TrimSpace(reason)
	if cleanReason == "" {
		cleanReason = "unknown"
	}
	if runes := []rune(cleanReason); len(runes) > 120 {
		cleanReason = string(runes[:120])
	}

	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Atomic in-DB increment gated on status='in_progress' prevents lost updates
		// and prevents reopening an already-submitted attempt.
		res := tx.Model(&models.ExamAttempt{}).
			Where("id = ? AND user_id = ? AND status = ?", attemptID, studentID, "in_progress").
			Update("violation_count", gorm.Expr("violation_count + 1"))
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			var existing models.ExamAttempt
			if err := tx.First(&existing, attemptID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrAttemptNotFound
				}
				return err
			}
			if existing.UserID != studentID {
				return apperror.ErrAttemptNotFound
			}
			return apperror.ErrExamAlreadySubmitted
		}

		if err := tx.First(&attempt, attemptID).Error; err != nil {
			return err
		}

		now := time.Now()
		if err := tx.Create(&models.AuditLog{
			ActorID:   studentID,
			Action:    "EXAM_VIOLATION",
			TargetID:  attemptID,
			Details:   fmt.Sprintf("Vi phạm phòng thi lần %d/%d (lý do: %s)", attempt.ViolationCount, maxViolations, cleanReason),
			CreatedAt: now,
		}).Error; err != nil {
			return err
		}

		if attempt.ViolationCount >= maxViolations {
			if err := gradeClaimedAttemptInTx(tx, &attempt, now); err != nil {
				return err
			}
			if err := tx.Create(&models.AuditLog{
				ActorID:   studentID,
				Action:    "CHEATING_VIOLATION_AUTO_SUBMIT",
				TargetID:  attemptID,
				Details:   fmt.Sprintf("Tự động thu bài attempt #%d do vi phạm quy chế phòng thi %d lần (lý do cuối: %s)", attemptID, attempt.ViolationCount, cleanReason),
				CreatedAt: now,
			}).Error; err != nil {
				return err
			}
			autoSubmitted = true
		}

		return nil
	})
	if err != nil {
		return nil, false, err
	}
	return &attempt, autoSubmitted, nil
}

func (r *gormExamRepository) SubmitAttemptAtomic(
	ctx context.Context,
	attemptID, studentID uint,
	answers []models.AttemptAnswer,
	gracePeriod time.Duration,
) (*SubmitAttemptOutcome, error) {
	var (
		attempt               models.ExamAttempt
		exam                  models.Exam
		submittedAfterGrace   bool
		unappliedAnswersCount int
	)

	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Claim the in_progress -> completed transition atomically first so concurrent
		// SubmitExam / AutoSubmit / SaveAnswers cannot interleave.
		res := tx.Model(&models.ExamAttempt{}).
			Where("id = ? AND user_id = ? AND status = ?", attemptID, studentID, "in_progress").
			Update("status", "completed")
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			var existing models.ExamAttempt
			if err := tx.First(&existing, attemptID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrAttemptNotFound
				}
				return err
			}
			if existing.UserID != studentID {
				return apperror.ErrAttemptNotFound
			}
			return apperror.ErrExamAlreadySubmitted
		}

		if err := tx.First(&attempt, attemptID).Error; err != nil {
			return err
		}
		if err := tx.First(&exam, attempt.ExamID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrExamNotFound
			}
			return err
		}

		now := time.Now()
		deadline := computeAttemptDeadline(attempt.StartedAt, exam)
		isExpired := now.After(deadline.Add(gracePeriod))
		submittedAfterGrace = isExpired

		if len(answers) > 0 {
			var validQuestionIDs []uint
			if err := tx.Model(&models.Question{}).
				Where("exam_id = ?", attempt.ExamID).
				Pluck("id", &validQuestionIDs).Error; err != nil {
				return err
			}
			validMap := make(map[uint]bool, len(validQuestionIDs))
			for _, qID := range validQuestionIDs {
				validMap[qID] = true
			}

			if !isExpired {
				var validRows []models.AttemptAnswer
				for _, a := range answers {
					if !validMap[a.QuestionID] {
						continue
					}
					validRows = append(validRows, models.AttemptAnswer{
						AttemptID:    attemptID,
						QuestionID:   a.QuestionID,
						ChosenOption: a.ChosenOption,
						UpdatedAt:    now,
					})
				}
				if len(validRows) > 0 {
					if err := tx.Clauses(clause.OnConflict{
						Columns:   []clause.Column{{Name: "attempt_id"}, {Name: "question_id"}},
						DoUpdates: clause.AssignmentColumns([]string{"chosen_option", "updated_at"}),
					}).Create(&validRows).Error; err != nil {
						return err
					}
				}
			} else {
				var existingSaved []models.AttemptAnswer
				if err := tx.Where("attempt_id = ?", attemptID).Find(&existingSaved).Error; err != nil {
					return err
				}
				savedChoiceByQ := make(map[uint]string, len(existingSaved))
				for _, sa := range existingSaved {
					if sa.ChosenOption != nil {
						savedChoiceByQ[sa.QuestionID] = strings.ToUpper(strings.TrimSpace(*sa.ChosenOption))
					}
				}
				for _, a := range answers {
					if !validMap[a.QuestionID] {
						continue
					}
					incoming := ""
					if a.ChosenOption != nil {
						incoming = strings.ToUpper(strings.TrimSpace(*a.ChosenOption))
					}
					if savedChoiceByQ[a.QuestionID] != incoming {
						unappliedAnswersCount++
					}
				}
			}
		}

		return gradeClaimedAttemptInTx(tx, &attempt, now)
	})
	if err != nil {
		return nil, err
	}
	return &SubmitAttemptOutcome{
		Attempt:               &attempt,
		Exam:                  &exam,
		SubmittedAfterGrace:   submittedAfterGrace,
		UnappliedAnswersCount: unappliedAnswersCount,
	}, nil
}

func (r *gormExamRepository) GradeAttemptAtomic(ctx context.Context, attemptID uint) (*models.ExamAttempt, bool, error) {
	var (
		attempt models.ExamAttempt
		graded  bool
	)

	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		res := tx.Model(&models.ExamAttempt{}).
			Where("id = ? AND status = ?", attemptID, "in_progress").
			Update("status", "completed")
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			if err := tx.First(&attempt, attemptID).Error; err != nil {
				return err
			}
			return nil
		}

		if err := tx.First(&attempt, attemptID).Error; err != nil {
			return err
		}
		if err := gradeClaimedAttemptInTx(tx, &attempt, time.Now()); err != nil {
			return err
		}
		graded = true
		return nil
	})
	if err != nil {
		return nil, false, err
	}
	return &attempt, graded, nil
}

// gradeClaimedAttemptInTx reads questions and saved answers INSIDE the active transaction,
// computes the score, updates only grading columns (never overwriting chosen_option on conflict),
// and finalizes the attempt row.
func gradeClaimedAttemptInTx(tx *gorm.DB, attempt *models.ExamAttempt, now time.Time) error {
	var questions []models.Question
	if err := tx.Where("exam_id = ?", attempt.ExamID).
		Order("sort_order ASC, id ASC").
		Find(&questions).Error; err != nil {
		return err
	}

	var savedAnswers []models.AttemptAnswer
	if err := tx.Where("attempt_id = ?", attempt.ID).Find(&savedAnswers).Error; err != nil {
		return err
	}

	ansMap := make(map[uint]models.AttemptAnswer, len(savedAnswers))
	for _, a := range savedAnswers {
		ansMap[a.QuestionID] = a
	}

	var (
		totalScore   float64
		correctCount int
		wrongCount   int
		gradedRows   = make([]models.AttemptAnswer, 0, len(questions))
	)

	for _, q := range questions {
		userAns, hasAns := ansMap[q.ID]
		isCorrect := false
		var pts float64

		if hasAns && userAns.ChosenOption != nil {
			if strings.EqualFold(strings.TrimSpace(*userAns.ChosenOption), strings.TrimSpace(q.CorrectOption)) {
				isCorrect = true
				pts = q.Points
				correctCount++
			} else {
				wrongCount++
			}
			gradedRows = append(gradedRows, models.AttemptAnswer{
				AttemptID:     attempt.ID,
				QuestionID:    q.ID,
				ChosenOption:  userAns.ChosenOption,
				IsCorrect:     isCorrect,
				PointsAwarded: pts,
				UpdatedAt:     now,
			})
		} else {
			wrongCount++
			gradedRows = append(gradedRows, models.AttemptAnswer{
				AttemptID:     attempt.ID,
				QuestionID:    q.ID,
				ChosenOption:  nil,
				IsCorrect:     false,
				PointsAwarded: 0,
				UpdatedAt:     now,
			})
		}
		totalScore += pts
	}

	if len(gradedRows) > 0 {
		// OnConflict MUST NOT include chosen_option in DoUpdates so existing saved choices
		// are never overwritten during grading.
		if err := tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "attempt_id"}, {Name: "question_id"}},
			DoUpdates: clause.AssignmentColumns([]string{"is_correct", "points_awarded", "updated_at"}),
		}).Create(&gradedRows).Error; err != nil {
			return err
		}
	}

	if err := tx.Model(&models.ExamAttempt{}).
		Where("id = ?", attempt.ID).
		Updates(map[string]interface{}{
			"score":         totalScore,
			"correct_count": correctCount,
			"wrong_count":   wrongCount,
			"status":        "completed",
			"submitted_at":  &now,
		}).Error; err != nil {
		return err
	}

	attempt.Score = totalScore
	attempt.CorrectCount = correctCount
	attempt.WrongCount = wrongCount
	attempt.Status = "completed"
	attempt.SubmittedAt = &now
	return nil
}

func (r *gormExamRepository) GetAttemptAnswers(ctx context.Context, attemptID uint) ([]models.AttemptAnswer, error) {
	var answers []models.AttemptAnswer
	err := r.db.WithContext(ctx).Where("attempt_id = ?", attemptID).Find(&answers).Error
	return answers, err
}

func (r *gormExamRepository) CreateAuditLog(ctx context.Context, log *models.AuditLog) error {
	return r.db.WithContext(ctx).Create(log).Error
}

func (r *gormExamRepository) ListAuditLogsByTeacher(ctx context.Context, teacherID uint, page, pageSize int) ([]models.AuditLog, int64, error) {
	db := r.db.WithContext(ctx).Model(&models.AuditLog{}).Where(`
		audit_logs.actor_id = ?
		OR (
			audit_logs.action IN ('STUDENT_SUBMIT_EXAM', 'CHEATING_VIOLATION_AUTO_SUBMIT')
			AND EXISTS (
				SELECT 1 FROM exam_attempts ea
				JOIN exams e ON e.id = ea.exam_id
				WHERE ea.id = audit_logs.target_id AND e.teacher_id = ?
			)
		)
	`, teacherID, teacherID)

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var logs []models.AuditLog
	err := db.Preload("Actor").
		Order("created_at DESC, id DESC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Find(&logs).Error
	return logs, total, err
}
