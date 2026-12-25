package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/dto"
	"exam-system-mvp/models"

	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type ExamAppealsFilter struct {
	ExamID    uint
	TeacherID uint
	Status    string
	Query     string
	Page      int
	PageSize  int
}

type StudentHistoryFilter struct {
	StudentID uint
	Search    string
	Status    string
	Page      int
	PageSize  int
}

type AppealRepository interface {
	CreateAppealAtomic(ctx context.Context, appeal *models.Appeal) error
	UpdateAppealStatusAtomic(ctx context.Context, appealID, teacherID uint, newStatus string, teacherResponse *string, now time.Time) (*models.Appeal, error)
	ResolveAppealAtomic(ctx context.Context, appealID, teacherID uint, teacherResponse *string, newScore *float64, now time.Time) (*models.Appeal, error)
	ListTeacherAppealsByExam(ctx context.Context, filter ExamAppealsFilter) ([]dto.TeacherAppealItem, int64, error)
	GetTeacherAppealDetail(ctx context.Context, appealID, teacherID uint) (*dto.TeacherAppealDetailResponse, error)
	GetStudentHistory(ctx context.Context, filter StudentHistoryFilter) ([]dto.StudentHistoryItem, int64, error)
	GetSubmissionDetail(ctx context.Context, submissionID, studentID uint) (*models.ExamAttempt, *models.Exam, []dto.StudentHistoryAnswerDetail, []models.Appeal, float64, error)
}

type gormAppealRepository struct {
	db *gorm.DB
}

func NewAppealRepository(db *gorm.DB) AppealRepository {
	return &gormAppealRepository{db: db}
}

func (r *gormAppealRepository) CreateAppealAtomic(ctx context.Context, appeal *models.Appeal) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var existingCount int64
		if err := tx.Model(&models.Appeal{}).
			Where("submission_id = ?", appeal.SubmissionID).
			Count(&existingCount).Error; err != nil {
			return err
		}
		if existingCount > 0 {
			return apperror.ErrAppealAlreadyExists
		}
		res := tx.Clauses(clause.OnConflict{
			Columns:   []clause.Column{{Name: "submission_id"}},
			DoNothing: true,
		}).Create(appeal)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return apperror.ErrAppealAlreadyExists
		}
		return nil
	})
}

func (r *gormAppealRepository) UpdateAppealStatusAtomic(
	ctx context.Context,
	appealID, teacherID uint,
	newStatus string,
	teacherResponse *string,
	now time.Time,
) (*models.Appeal, error) {
	var updated models.Appeal
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		updates := map[string]interface{}{
			"status":     newStatus,
			"updated_at": now,
		}
		if teacherResponse != nil {
			updates["teacher_response"] = *teacherResponse
			updates["responded_at"] = now
		}

		res := tx.Model(&models.Appeal{}).
			Where("id = ? AND teacher_id = ? AND status NOT IN ?", appealID, teacherID, []string{models.AppealStatusRejected, models.AppealStatusResolved}).
			Updates(updates)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			var existing models.Appeal
			if err := tx.First(&existing, appealID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrAppealNotFound
				}
				return err
			}
			if existing.TeacherID != teacherID {
				return apperror.ErrAppealNotFound
			}
			return apperror.ErrAppealClosed
		}
		return tx.First(&updated, appealID).Error
	})
	if err != nil {
		return nil, err
	}
	return &updated, nil
}

func (r *gormAppealRepository) ResolveAppealAtomic(
	ctx context.Context,
	appealID, teacherID uint,
	teacherResponse *string,
	newScore *float64,
	now time.Time,
) (*models.Appeal, error) {
	if newScore != nil && *newScore < 0 {
		return nil, apperror.ErrInvalidScore
	}

	var updated models.Appeal
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var existing models.Appeal
		if err := tx.First(&existing, appealID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrAppealNotFound
			}
			return err
		}
		if existing.TeacherID != teacherID {
			return apperror.ErrAppealNotFound
		}
		if existing.Status == models.AppealStatusRejected || existing.Status == models.AppealStatusResolved {
			return apperror.ErrAppealClosed
		}

		updates := map[string]interface{}{
			"status":     models.AppealStatusResolved,
			"updated_at": now,
		}
		if teacherResponse != nil {
			updates["teacher_response"] = *teacherResponse
			updates["responded_at"] = now
		}

		var attempt models.ExamAttempt
		var oldScore float64
		if newScore != nil {
			if err := lockForUpdate(tx).First(&attempt, existing.SubmissionID).Error; err != nil {
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return apperror.ErrSubmissionNotFound
				}
				return err
			}

			var maxPoints float64
			qMaxQuery := tx.Model(&models.Question{}).Where("exam_id = ?", existing.ExamID)
			if assignedIDs := models.ParseAssignedQuestionIDs(attempt.AssignedQuestionIDs); len(assignedIDs) > 0 {
				qMaxQuery = qMaxQuery.Where("id IN ?", assignedIDs)
			}
			if err := qMaxQuery.Select("COALESCE(SUM(points), 0)").Scan(&maxPoints).Error; err != nil {
				return err
			}
			if maxPoints > 0 && *newScore > maxPoints+1e-6 {
				return apperror.ErrScoreExceedsMaxPoints.WithArgs(maxPoints)
			}

			oldScore = attempt.Score
			updates["old_score"] = oldScore
			updates["new_score"] = *newScore
		}

		res := tx.Model(&models.Appeal{}).
			Where("id = ? AND teacher_id = ? AND status NOT IN ?", appealID, teacherID, []string{models.AppealStatusRejected, models.AppealStatusResolved}).
			Updates(updates)
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return apperror.ErrAppealClosed
		}

		if newScore != nil {
			noteLine := fmt.Sprintf("Phúc khảo #%d: điều chỉnh điểm %.2f -> %.2f", appealID, oldScore, *newScore)
			nextNote := strings.TrimSpace(attempt.TeacherNote)
			if nextNote == "" {
				nextNote = noteLine
			} else {
				nextNote = nextNote + "\n" + noteLine
			}
			if err := tx.Model(&models.ExamAttempt{}).
				Where("id = ?", attempt.ID).
				Updates(map[string]interface{}{
					"score":        *newScore,
					"teacher_note": nextNote,
				}).Error; err != nil {
				return err
			}
			if err := tx.Create(&models.AuditLog{
				ActorID:   teacherID,
				Action:    "RESOLVE_APPEAL",
				TargetID:  attempt.ID,
				Details:   fmt.Sprintf("Chấp thuận phúc khảo #%d: điều chỉnh điểm từ %.2f thành %.2f", appealID, oldScore, *newScore),
				CreatedAt: now,
			}).Error; err != nil {
				return err
			}
		} else {
			if err := tx.Create(&models.AuditLog{
				ActorID:   teacherID,
				Action:    "RESOLVE_APPEAL",
				TargetID:  existing.SubmissionID,
				Details:   fmt.Sprintf("Chấp thuận phúc khảo #%d (giữ nguyên điểm)", appealID),
				CreatedAt: now,
			}).Error; err != nil {
				return err
			}
		}

		return tx.First(&updated, appealID).Error
	})
	if err != nil {
		return nil, err
	}
	return &updated, nil
}

func (r *gormAppealRepository) ListTeacherAppealsByExam(ctx context.Context, filter ExamAppealsFilter) ([]dto.TeacherAppealItem, int64, error) {
	var exam models.Exam
	if err := r.db.WithContext(ctx).Where("id = ? AND teacher_id = ?", filter.ExamID, filter.TeacherID).First(&exam).Error; err != nil {
		return nil, 0, err
	}

	db := r.db.WithContext(ctx).Table("appeals ap").
		Joins("JOIN users u ON u.id = ap.student_id").
		Where("ap.exam_id = ? AND ap.teacher_id = ?", filter.ExamID, filter.TeacherID)

	if filter.Status != "" {
		db = db.Where("ap.status = ?", filter.Status)
	}
	if filter.Query != "" {
		like := "%" + strings.ToLower(filter.Query) + "%"
		db = db.Where("(LOWER(u.full_name) LIKE ? OR LOWER(ap.title) LIKE ? OR LOWER(ap.content) LIKE ?)", like, like, like)
	}

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	items := make([]dto.TeacherAppealItem, 0)
	err := db.Select(`
		ap.id, ap.submission_id, ap.student_id, u.full_name AS student_name,
		u.email AS student_email, e.title AS exam_title, ap.title, ap.content,
		ap.status, ap.created_at, ea.score, ap.old_score, ap.new_score
	`).
		Joins("JOIN exams e ON e.id = ap.exam_id").
		Joins("JOIN exam_attempts ea ON ea.id = ap.submission_id").
		Order("ap.created_at DESC, ap.id DESC").
		Offset((filter.Page - 1) * filter.PageSize).
		Limit(filter.PageSize).
		Scan(&items).Error
	if err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

func (r *gormAppealRepository) GetTeacherAppealDetail(ctx context.Context, appealID, teacherID uint) (*dto.TeacherAppealDetailResponse, error) {
	db := r.db.WithContext(ctx)

	var appeal models.Appeal
	if err := db.Where(`
		id = ? AND teacher_id = ?
		AND EXISTS (SELECT 1 FROM exams e WHERE e.id = appeals.exam_id AND e.teacher_id = ?)
	`, appealID, teacherID, teacherID).First(&appeal).Error; err != nil {
		return nil, err
	}

	var student models.User
	if err := db.Unscoped().Select("id, full_name, email").First(&student, appeal.StudentID).Error; err != nil {
		return nil, err
	}

	var exam models.Exam
	if err := db.First(&exam, appeal.ExamID).Error; err != nil {
		return nil, err
	}

	var attempt models.ExamAttempt
	if err := db.Where("id = ? AND exam_id = ? AND user_id = ?", appeal.SubmissionID, appeal.ExamID, appeal.StudentID).
		First(&attempt).Error; err != nil {
		return nil, err
	}

	answers := make([]dto.TeacherAppealAnswerDetail, 0)
	if err := db.Table("questions q").
		Select(`
			q.id AS question_id, q.sort_order, q.difficulty, q.question_type, q.group_key, q.passage_text, q.prompt,
			q.option_a, q.option_b, q.option_c, q.option_d,
			aa.chosen_option, q.correct_option, COALESCE(aa.is_correct, false) AS is_correct,
			q.points, COALESCE(aa.points_awarded, 0) AS points_awarded,
			q.explanation, q.media_url, q.media_type
		`).
		Joins("LEFT JOIN attempt_answers aa ON aa.question_id = q.id AND aa.attempt_id = ?", attempt.ID).
		Where("q.exam_id = ?", exam.ID).
		Order("q.sort_order ASC, q.id ASC").
		Scan(&answers).Error; err != nil {
		return nil, err
	}
	if assignedIDs := models.ParseAssignedQuestionIDs(attempt.AssignedQuestionIDs); len(assignedIDs) > 0 {
		byID := make(map[uint]dto.TeacherAppealAnswerDetail, len(answers))
		for _, a := range answers {
			byID[a.QuestionID] = a
		}
		subset := make([]dto.TeacherAppealAnswerDetail, 0, len(assignedIDs))
		for _, qid := range assignedIDs {
			if a, ok := byID[qid]; ok {
				subset = append(subset, a)
			}
		}
		if len(subset) > 0 {
			answers = subset
		}
	}
	var maxScore float64
	for i := range answers {
		answers[i].Difficulty = models.NormalizeDifficultyLevel(answers[i].Difficulty)
		answers[i].QuestionType = models.SafeQuestionType(answers[i].QuestionType)
		maxScore += answers[i].Points
	}

	return &dto.TeacherAppealDetailResponse{
		Appeal:  appeal,
		Student: student,
		Exam: dto.TeacherAppealExamSummary{
			ID:    exam.ID,
			Title: exam.Title,
		},
		Submission: dto.TeacherAppealSubmissionSummary{
			ID:          attempt.ID,
			Score:       attempt.Score,
			MaxScore:    maxScore,
			StartedAt:   attempt.StartedAt,
			SubmittedAt: attempt.SubmittedAt,
		},
		Answers: answers,
	}, nil
}

func (r *gormAppealRepository) GetStudentHistory(ctx context.Context, filter StudentHistoryFilter) ([]dto.StudentHistoryItem, int64, error) {
	query := r.db.WithContext(ctx).Table("exam_attempts ea").
		Joins("JOIN exams e ON e.id = ea.exam_id").
		Where("ea.user_id = ? AND ea.status = ?", filter.StudentID, "completed")

	if filter.Search != "" {
		query = query.Where("LOWER(e.title) LIKE ?", "%"+strings.ToLower(filter.Search)+"%")
	}
	if filter.Status != "" {
		query = query.Where(`
			EXISTS (
				SELECT 1 FROM appeals ap
				WHERE ap.submission_id = ea.id AND ap.student_id = ea.user_id AND ap.status = ?
			)
		`, filter.Status)
	}

	var total int64
	if err := query.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	type HistoryRow struct {
		SubmissionID        uint
		ExamID              uint
		ExamTitle           string
		PublishedAt         *time.Time
		StartedAt           time.Time
		SubmittedAt         *time.Time
		Score               float64
		MaxScore            float64
		AssignedQuestionIDs string
		AppealStatus        string
		AppealCount         int
	}

	var rows []HistoryRow
	err := query.Select(`
		ea.id AS submission_id,
		e.id AS exam_id,
		e.title AS exam_title,
		COALESCE(e.published_at, e.updated_at, e.created_at) AS published_at,
		ea.started_at,
		ea.submitted_at,
		ea.score,
		COALESCE((SELECT SUM(q.points) FROM questions q WHERE q.exam_id = e.id), 0) AS max_score,
		ea.assigned_question_ids,
		COALESCE((
			SELECT ap.status FROM appeals ap
			WHERE ap.submission_id = ea.id AND ap.student_id = ea.user_id
			ORDER BY ap.created_at DESC, ap.id DESC LIMIT 1
		), '') AS appeal_status,
		(SELECT COUNT(*) FROM appeals ap
		 WHERE ap.submission_id = ea.id AND ap.student_id = ea.user_id) AS appeal_count
	`).
		Order("ea.submitted_at DESC, ea.id DESC").
		Offset((filter.Page - 1) * filter.PageSize).
		Limit(filter.PageSize).
		Scan(&rows).Error
	if err != nil {
		return nil, 0, err
	}

	// Recompute exact max_score for dynamic-pool / difficulty-matrix attempts using assigned_question_ids.
	assignedIDSet := make(map[uint]struct{})
	for _, rRow := range rows {
		for _, qid := range models.ParseAssignedQuestionIDs(rRow.AssignedQuestionIDs) {
			assignedIDSet[qid] = struct{}{}
		}
	}
	qPointsByID := make(map[uint]float64, len(assignedIDSet))
	if len(assignedIDSet) > 0 {
		qIDs := make([]uint, 0, len(assignedIDSet))
		for qid := range assignedIDSet {
			qIDs = append(qIDs, qid)
		}
		var qPts []struct {
			ID     uint
			Points float64
		}
		if err := r.db.WithContext(ctx).Table("questions").Select("id, points").Where("id IN ?", qIDs).Scan(&qPts).Error; err == nil {
			for _, qp := range qPts {
				qPointsByID[qp.ID] = qp.Points
			}
		}
	}

	res := make([]dto.StudentHistoryItem, 0, len(rows))
	for _, rRow := range rows {
		appealStatus := rRow.AppealStatus
		if appealStatus == "" {
			appealStatus = "NOT_SUBMITTED"
		}
		maxScore := rRow.MaxScore
		if assigned := models.ParseAssignedQuestionIDs(rRow.AssignedQuestionIDs); len(assigned) > 0 {
			var subsetMax float64
			for _, qid := range assigned {
				subsetMax += qPointsByID[qid]
			}
			if subsetMax > 0 {
				maxScore = subsetMax
			}
		}
		res = append(res, dto.StudentHistoryItem{
			SubmissionID: rRow.SubmissionID,
			ExamID:       rRow.ExamID,
			ExamTitle:    rRow.ExamTitle,
			PublishedAt:  rRow.PublishedAt,
			StartedAt:    rRow.StartedAt,
			SubmittedAt:  rRow.SubmittedAt,
			Score:        rRow.Score,
			MaxScore:     maxScore,
			AppealStatus: appealStatus,
			AppealCount:  rRow.AppealCount,
		})
	}

	return res, total, nil
}

func (r *gormAppealRepository) GetSubmissionDetail(ctx context.Context, submissionID, studentID uint) (*models.ExamAttempt, *models.Exam, []dto.StudentHistoryAnswerDetail, []models.Appeal, float64, error) {
	db := r.db.WithContext(ctx)

	var attempt models.ExamAttempt
	if err := db.Where("id = ? AND user_id = ? AND status = 'completed'", submissionID, studentID).First(&attempt).Error; err != nil {
		return nil, nil, nil, nil, 0, err
	}

	var exam models.Exam
	if err := db.First(&exam, attempt.ExamID).Error; err != nil {
		return nil, nil, nil, nil, 0, err
	}

	type historyAnswerRow struct {
		QuestionID    uint
		SortOrder     int
		Difficulty    string
		QuestionType  string
		GroupKey      string
		PassageText   string
		Prompt        string
		OptionA       string
		OptionB       string
		OptionC       string
		OptionD       string
		ChosenOption  *string
		CorrectOption string
		IsCorrect     bool
		Points        float64
		PointsAwarded float64
		Explanation   string
		MediaURL      string
		MediaType     string
	}

	var answers []historyAnswerRow
	err := db.Table("questions q").
		Select(`
			q.id AS question_id, q.sort_order, q.difficulty, q.question_type, q.group_key, q.passage_text, q.prompt,
			q.option_a, q.option_b, q.option_c, q.option_d,
			aa.chosen_option, q.correct_option, COALESCE(aa.is_correct, false) AS is_correct,
			q.points, COALESCE(aa.points_awarded, 0) AS points_awarded,
			q.explanation, q.media_url, q.media_type
		`).
		Joins("LEFT JOIN attempt_answers aa ON aa.question_id = q.id AND aa.attempt_id = ?", attempt.ID).
		Where("q.exam_id = ?", exam.ID).
		Order("q.sort_order ASC, q.id ASC").
		Scan(&answers).Error
	if err != nil {
		return nil, nil, nil, nil, 0, err
	}

	if assignedIDs := models.ParseAssignedQuestionIDs(attempt.AssignedQuestionIDs); len(assignedIDs) > 0 {
		byID := make(map[uint]historyAnswerRow, len(answers))
		for _, a := range answers {
			byID[a.QuestionID] = a
		}
		subset := make([]historyAnswerRow, 0, len(assignedIDs))
		for _, qid := range assignedIDs {
			if a, ok := byID[qid]; ok {
				subset = append(subset, a)
			}
		}
		if len(subset) > 0 {
			answers = subset
		}
	}

	var maxScore float64
	for _, a := range answers {
		maxScore += a.Points
	}

	var appeals []models.Appeal
	if err := db.Where("submission_id = ? AND student_id = ?", attempt.ID, studentID).
		Order("created_at DESC, id DESC").Find(&appeals).Error; err != nil {
		return nil, nil, nil, nil, 0, err
	}

	ansList := make([]dto.StudentHistoryAnswerDetail, 0, len(answers))
	for _, a := range answers {
		cOpt := a.CorrectOption
		isCorrect := a.IsCorrect
		ptsAwarded := a.PointsAwarded
		var expPtr *string
		if trimmedExp := strings.TrimSpace(a.Explanation); trimmedExp != "" {
			expVal := trimmedExp
			expPtr = &expVal
		}
		ansList = append(ansList, dto.StudentHistoryAnswerDetail{
			QuestionID:    a.QuestionID,
			SortOrder:     a.SortOrder,
			Difficulty:    models.NormalizeDifficultyLevel(a.Difficulty),
			QuestionType:  models.SafeQuestionType(a.QuestionType),
			GroupKey:      a.GroupKey,
			PassageText:   a.PassageText,
			Prompt:        a.Prompt,
			OptionA:       a.OptionA,
			OptionB:       a.OptionB,
			OptionC:       a.OptionC,
			OptionD:       a.OptionD,
			ChosenOption:  a.ChosenOption,
			CorrectOption: &cOpt,
			IsCorrect:     &isCorrect,
			Points:        a.Points,
			PointsAwarded: &ptsAwarded,
			Explanation:   expPtr,
			MediaURL:      a.MediaURL,
			MediaType:     a.MediaType,
		})
	}

	return &attempt, &exam, ansList, appeals, maxScore, nil
}
