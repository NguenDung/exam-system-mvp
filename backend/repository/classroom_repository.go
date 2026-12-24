package repository

import (
	"context"
	"errors"
	"strings"
	"time"

	"exam-system-mvp/apperror"
	"exam-system-mvp/models"

	"gorm.io/gorm"
)

type ClassroomRepository interface {
	Create(ctx context.Context, class *models.Classroom) error
	FindByID(ctx context.Context, id uint) (*models.Classroom, error)
	FindByIDWithTeacher(ctx context.Context, id uint) (*models.Classroom, error)
	FindByCode(ctx context.Context, code string) (*models.Classroom, error)
	Update(ctx context.Context, class *models.Classroom, updates map[string]interface{}) error
	DeleteAtomic(ctx context.Context, teacherID, classID uint) error
	FindByTeacherIDPaginated(ctx context.Context, teacherID uint, page, pageSize int) ([]models.Classroom, int64, error)
	FindEnrolledByStudentID(ctx context.Context, studentID uint) ([]models.Classroom, error)
	FindEnrolledByStudentIDPaginated(ctx context.Context, studentID uint, page, pageSize int) ([]models.Classroom, int64, error)
	FindPendingByStudentID(ctx context.Context, studentID uint) ([]models.Classroom, error)
	FindMember(ctx context.Context, classID, studentID uint) (*models.ClassroomMember, error)
	AddMember(ctx context.Context, member *models.ClassroomMember) error
	JoinClassAtomic(ctx context.Context, classID, studentID uint) (*models.Classroom, string, error)
	ApproveMember(ctx context.Context, classID, studentID uint, now time.Time) (int64, error)
	ApproveAllPendingMembers(ctx context.Context, classID uint, now time.Time) ([]uint, error)
	RejectPendingMember(ctx context.Context, classID, studentID uint) (int64, error)
	RemoveMemberAtomic(ctx context.Context, teacherID, classID, studentID uint) error
	GetMembersWithStudent(ctx context.Context, classID uint) ([]models.ClassroomMember, error)
	GetPendingMembersWithStudent(ctx context.Context, classID uint) ([]models.ClassroomMember, error)
	GetApprovedStudentIDs(ctx context.Context, classID uint) ([]uint, error)
	GetClassExams(ctx context.Context, classID uint) ([]models.Exam, error)
	GetClassAttempts(ctx context.Context, examIDs []uint) ([]models.ExamAttempt, error)
	GetStudentAttemptsByExamIDs(ctx context.Context, examIDs []uint, studentID uint) (map[uint]models.ExamAttempt, error)
	GetExamQuestionStats(ctx context.Context, examIDs []uint) (map[uint]ExamQuestionStats, error)
	GetExamMaxPoints(ctx context.Context, examIDs []uint) (map[uint]float64, error)
	CountMembersByClassIDs(ctx context.Context, classIDs []uint) (map[uint]int64, error)
	CountPendingMembersByClassIDs(ctx context.Context, classIDs []uint) (map[uint]int64, error)
	CountExamsByClassIDs(ctx context.Context, classIDs []uint) (map[uint]int64, error)
	CountPublishedExamsByClassIDs(ctx context.Context, classIDs []uint) (map[uint]int64, error)
	CountAnnouncementsByClassIDs(ctx context.Context, classIDs []uint) (map[uint]int64, error)
	VerifyUploadedAttachmentOwner(ctx context.Context, storedName string, teacherID uint) (bool, error)
	CountAttachmentReferences(ctx context.Context, storedName string) (int64, error)
	ListAnnouncements(ctx context.Context, classID uint) ([]models.ClassAnnouncement, error)
	FindAnnouncementByID(ctx context.Context, id uint) (*models.ClassAnnouncement, error)
	CreateAnnouncement(ctx context.Context, ann *models.ClassAnnouncement) error
	UpdateAnnouncement(ctx context.Context, ann *models.ClassAnnouncement, updates map[string]interface{}) error
	DeleteAnnouncement(ctx context.Context, classID, announcementID uint) (int64, error)
}

type gormClassroomRepository struct {
	db *gorm.DB
}

func NewClassroomRepository(db *gorm.DB) ClassroomRepository {
	return &gormClassroomRepository{db: db}
}

func (r *gormClassroomRepository) Create(ctx context.Context, class *models.Classroom) error {
	return r.db.WithContext(ctx).Create(class).Error
}

func (r *gormClassroomRepository) FindByID(ctx context.Context, id uint) (*models.Classroom, error) {
	var class models.Classroom
	if err := r.db.WithContext(ctx).First(&class, id).Error; err != nil {
		return nil, err
	}
	return &class, nil
}

func (r *gormClassroomRepository) FindByIDWithTeacher(ctx context.Context, id uint) (*models.Classroom, error) {
	var class models.Classroom
	if err := r.db.WithContext(ctx).Preload("Teacher").Preload("Semester").First(&class, id).Error; err != nil {
		return nil, err
	}
	return &class, nil
}

func (r *gormClassroomRepository) FindByCode(ctx context.Context, code string) (*models.Classroom, error) {
	trimmed := strings.TrimSpace(code)
	if trimmed == "" {
		return nil, gorm.ErrRecordNotFound
	}
	var class models.Classroom
	res := r.db.WithContext(ctx).Raw(`
		SELECT id, name, code, invite_token, description, teacher_id, semester_id,
		       is_enrollment_locked, require_approval, is_archived, created_at, updated_at, deleted_at
		FROM classrooms
		WHERE deleted_at IS NULL
		  AND (UPPER(code) = ? OR LOWER(invite_token) = ?)
		LIMIT 1
	`, strings.ToUpper(trimmed), strings.ToLower(trimmed)).Scan(&class)
	if res.Error != nil {
		return nil, res.Error
	}
	if res.RowsAffected == 0 || class.ID == 0 {
		return nil, gorm.ErrRecordNotFound
	}
	return &class, nil
}

func (r *gormClassroomRepository) Update(ctx context.Context, class *models.Classroom, updates map[string]interface{}) error {
	return r.db.WithContext(ctx).Model(class).Updates(updates).Error
}

func (r *gormClassroomRepository) DeleteAtomic(ctx context.Context, teacherID, classID uint) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var class models.Classroom
		if err := lockForUpdate(tx).First(&class, classID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrClassroomNotFound
			}
			return err
		}
		if class.TeacherID != teacherID {
			return apperror.ErrClassroomNotFound
		}

		// Rule 6A: forbid deleting classroom if it still has any published exam or exam with attempts.
		var blockingCount int64
		if err := tx.Model(&models.Exam{}).
			Where("classroom_id = ? AND (status = ? OR EXISTS (SELECT 1 FROM exam_attempts ea WHERE ea.exam_id = exams.id))", classID, "published").
			Count(&blockingCount).Error; err != nil {
			return err
		}
		if blockingCount > 0 {
			return apperror.ErrClassroomHasActiveExams
		}

		// Only draft exams with zero attempts may remain; detach them safely (invisible to students).
		if err := tx.Model(&models.Exam{}).Where("classroom_id = ? AND status = ?", classID, "draft").Update("classroom_id", nil).Error; err != nil {
			return err
		}
		if err := tx.Where("classroom_id = ?", classID).Delete(&models.ClassAnnouncement{}).Error; err != nil {
			return err
		}
		if err := tx.Where("classroom_id = ?", classID).Delete(&models.ClassroomMember{}).Error; err != nil {
			return err
		}
		return tx.Delete(&models.Classroom{}, classID).Error
	})
}

func (r *gormClassroomRepository) hydrateClassroomTeachers(ctx context.Context, classes []models.Classroom) error {
	if len(classes) == 0 {
		return nil
	}
	teacherIDs := make([]uint, 0, len(classes))
	for _, c := range classes {
		teacherIDs = append(teacherIDs, c.TeacherID)
	}
	uniqueIDs := dedupUintIDs(teacherIDs)
	if len(uniqueIDs) == 0 {
		return nil
	}
	inClause, args := sqlInPlaceholders(uniqueIDs)
	var teachers []models.User
	if err := r.db.WithContext(ctx).Raw(`
		SELECT id, email, full_name, role, avatar_url, bio, department, major, cohort, student_code
		FROM users
		WHERE id IN `+inClause,
		args...,
	).Scan(&teachers).Error; err != nil {
		return err
	}
	teacherMap := make(map[uint]models.User, len(teachers))
	for _, t := range teachers {
		teacherMap[t.ID] = t
	}
	for i := range classes {
		if t, ok := teacherMap[classes[i].TeacherID]; ok {
			classes[i].Teacher = t
		}
	}

	semIDs := make([]uint, 0, len(classes))
	for _, c := range classes {
		if c.SemesterID != nil && *c.SemesterID > 0 {
			semIDs = append(semIDs, *c.SemesterID)
		}
	}
	uniqueSemIDs := dedupUintIDs(semIDs)
	if len(uniqueSemIDs) > 0 {
		semIn, semArgs := sqlInPlaceholders(uniqueSemIDs)
		var semesters []models.Semester
		if err := r.db.WithContext(ctx).Raw(`
			SELECT id, code, name, start_date, end_date, is_current, is_archived, created_at, updated_at
			FROM semesters
			WHERE id IN `+semIn,
			semArgs...,
		).Scan(&semesters).Error; err != nil {
			return err
		}
		semMap := make(map[uint]models.Semester, len(semesters))
		for _, s := range semesters {
			semMap[s.ID] = s
		}
		for i := range classes {
			if classes[i].SemesterID != nil {
				if sem, ok := semMap[*classes[i].SemesterID]; ok {
					semCopy := sem
					classes[i].Semester = &semCopy
				}
			}
		}
	}
	return nil
}

func (r *gormClassroomRepository) FindByTeacherIDPaginated(ctx context.Context, teacherID uint, page, pageSize int) ([]models.Classroom, int64, error) {
	if page < 1 {
		page = 1
	}
	if pageSize < 1 {
		pageSize = 20
	}
	offset := (page - 1) * pageSize

	var total int64
	if err := r.db.WithContext(ctx).Raw(`
		SELECT COUNT(*)
		FROM classrooms
		WHERE teacher_id = ? AND deleted_at IS NULL
	`, teacherID).Scan(&total).Error; err != nil {
		return nil, 0, err
	}

	classes := make([]models.Classroom, 0)
	if err := r.db.WithContext(ctx).Raw(`
		SELECT id, name, code, invite_token, description, teacher_id, semester_id,
		       is_enrollment_locked, require_approval, is_archived, created_at, updated_at, deleted_at
		FROM classrooms
		WHERE teacher_id = ? AND deleted_at IS NULL
		ORDER BY is_archived ASC, created_at DESC, id DESC
		LIMIT ? OFFSET ?
	`, teacherID, pageSize, offset).Scan(&classes).Error; err != nil {
		return nil, 0, err
	}

	if err := r.hydrateClassroomTeachers(ctx, classes); err != nil {
		return nil, 0, err
	}
	return classes, total, nil
}

func (r *gormClassroomRepository) FindEnrolledByStudentID(ctx context.Context, studentID uint) ([]models.Classroom, error) {
	classes := make([]models.Classroom, 0)
	if err := r.db.WithContext(ctx).Raw(`
		SELECT c.id, c.name, c.code, c.invite_token, c.description, c.teacher_id, c.semester_id,
		       c.is_enrollment_locked, c.require_approval, c.is_archived, c.created_at, c.updated_at, c.deleted_at
		FROM classrooms c
		INNER JOIN classroom_members cm ON cm.classroom_id = c.id
		WHERE c.deleted_at IS NULL
		  AND cm.student_id = ?
		  AND cm.status = ?
		ORDER BY c.is_archived ASC, c.created_at DESC, c.id DESC
	`, studentID, models.MemberStatusApproved).Scan(&classes).Error; err != nil {
		return nil, err
	}
	if err := r.hydrateClassroomTeachers(ctx, classes); err != nil {
		return nil, err
	}
	return classes, nil
}

func (r *gormClassroomRepository) FindEnrolledByStudentIDPaginated(ctx context.Context, studentID uint, page, pageSize int) ([]models.Classroom, int64, error) {
	if page < 1 {
		page = 1
	}
	if pageSize < 1 {
		pageSize = 20
	}
	offset := (page - 1) * pageSize

	var total int64
	if err := r.db.WithContext(ctx).Raw(`
		SELECT COUNT(*)
		FROM classrooms c
		INNER JOIN classroom_members cm ON cm.classroom_id = c.id
		WHERE c.deleted_at IS NULL
		  AND cm.student_id = ?
		  AND cm.status = ?
	`, studentID, models.MemberStatusApproved).Scan(&total).Error; err != nil {
		return nil, 0, err
	}
	if total == 0 {
		return []models.Classroom{}, 0, nil
	}

	classes := make([]models.Classroom, 0)
	if err := r.db.WithContext(ctx).Raw(`
		SELECT c.id, c.name, c.code, c.invite_token, c.description, c.teacher_id, c.semester_id,
		       c.is_enrollment_locked, c.require_approval, c.is_archived, c.created_at, c.updated_at, c.deleted_at
		FROM classrooms c
		INNER JOIN classroom_members cm ON cm.classroom_id = c.id
		WHERE c.deleted_at IS NULL
		  AND cm.student_id = ?
		  AND cm.status = ?
		ORDER BY c.is_archived ASC, c.created_at DESC, c.id DESC
		LIMIT ? OFFSET ?
	`, studentID, models.MemberStatusApproved, pageSize, offset).Scan(&classes).Error; err != nil {
		return nil, 0, err
	}

	if err := r.hydrateClassroomTeachers(ctx, classes); err != nil {
		return nil, 0, err
	}
	return classes, total, nil
}

func (r *gormClassroomRepository) FindPendingByStudentID(ctx context.Context, studentID uint) ([]models.Classroom, error) {
	var classIDs []uint
	if err := r.db.WithContext(ctx).Model(&models.ClassroomMember{}).
		Where("student_id = ? AND status = ?", studentID, models.MemberStatusPending).
		Pluck("classroom_id", &classIDs).Error; err != nil {
		return nil, err
	}
	if len(classIDs) == 0 {
		return []models.Classroom{}, nil
	}
	var classes []models.Classroom
	err := r.db.WithContext(ctx).Where("id IN ?", classIDs).Preload("Teacher").Preload("Semester").Order("created_at DESC, id DESC").Find(&classes).Error
	return classes, err
}

func (r *gormClassroomRepository) FindMember(ctx context.Context, classID, studentID uint) (*models.ClassroomMember, error) {
	var member models.ClassroomMember
	if err := r.db.WithContext(ctx).Where("classroom_id = ? AND student_id = ?", classID, studentID).First(&member).Error; err != nil {
		return nil, err
	}
	return &member, nil
}

func (r *gormClassroomRepository) AddMember(ctx context.Context, member *models.ClassroomMember) error {
	if member.Status == "" {
		member.Status = models.MemberStatusApproved
	}
	return r.db.WithContext(ctx).Create(member).Error
}

func (r *gormClassroomRepository) JoinClassAtomic(ctx context.Context, classID, studentID uint) (*models.Classroom, string, error) {
	var (
		class  models.Classroom
		status string
	)
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockForShare(tx).First(&class, classID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrClassroomCodeNotFound
			}
			return err
		}

		var existing models.ClassroomMember
		err := tx.Where("classroom_id = ? AND student_id = ?", class.ID, studentID).First(&existing).Error
		if err == nil {
			if existing.Status == models.MemberStatusPending {
				return apperror.ErrJoinRequestPending
			}
			return apperror.ErrAlreadyJoinedClass
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}

		if class.IsEnrollmentLocked || class.IsArchived {
			return apperror.ErrClassroomEnrollmentLocked
		}

		status = models.MemberStatusApproved
		if class.RequireApproval {
			status = models.MemberStatusPending
		}

		now := time.Now()
		res := tx.Exec(`
			INSERT INTO classroom_members (classroom_id, student_id, status, joined_at)
			VALUES (?, ?, ?, ?)
		`, class.ID, studentID, status, now)
		if res.Error != nil {
			lower := strings.ToLower(res.Error.Error())
			if strings.Contains(lower, "unique") || strings.Contains(lower, "duplicate") {
				return apperror.ErrAlreadyJoinedClass
			}
			return res.Error
		}
		return nil
	})
	if err != nil {
		return nil, "", err
	}
	return &class, status, nil
}

func (r *gormClassroomRepository) ApproveMember(ctx context.Context, classID, studentID uint, now time.Time) (int64, error) {
	res := r.db.WithContext(ctx).Model(&models.ClassroomMember{}).
		Where("classroom_id = ? AND student_id = ? AND status = ?", classID, studentID, models.MemberStatusPending).
		Updates(map[string]interface{}{
			"status":    models.MemberStatusApproved,
			"joined_at": now,
		})
	return res.RowsAffected, res.Error
}

func (r *gormClassroomRepository) ApproveAllPendingMembers(ctx context.Context, classID uint, now time.Time) ([]uint, error) {
	var studentIDs []uint
	err := r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Model(&models.ClassroomMember{}).
			Where("classroom_id = ? AND status = ?", classID, models.MemberStatusPending).
			Pluck("student_id", &studentIDs).Error; err != nil {
			return err
		}
		if len(studentIDs) == 0 {
			return nil
		}
		return tx.Model(&models.ClassroomMember{}).
			Where("classroom_id = ? AND status = ?", classID, models.MemberStatusPending).
			Updates(map[string]interface{}{
				"status":    models.MemberStatusApproved,
				"joined_at": now,
			}).Error
	})
	return studentIDs, err
}

func (r *gormClassroomRepository) RejectPendingMember(ctx context.Context, classID, studentID uint) (int64, error) {
	res := r.db.WithContext(ctx).
		Where("classroom_id = ? AND student_id = ? AND status = ?", classID, studentID, models.MemberStatusPending).
		Delete(&models.ClassroomMember{})
	return res.RowsAffected, res.Error
}

func (r *gormClassroomRepository) RemoveMemberAtomic(ctx context.Context, teacherID, classID, studentID uint) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var class models.Classroom
		if err := lockForShare(tx).First(&class, classID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return apperror.ErrClassroomNotFound
			}
			return err
		}
		if class.TeacherID != teacherID {
			return apperror.ErrClassroomNotFound
		}

		var activeRows []struct {
			StartedAt    time.Time
			ExtraMinutes int
			ExamDuration int
			ExamEndTime  time.Time
		}
		if err := tx.Table("exam_attempts").
			Select("exam_attempts.started_at, exam_attempts.extra_minutes, exams.duration AS exam_duration, exams.end_time AS exam_end_time").
			Joins("JOIN exams ON exams.id = exam_attempts.exam_id").
			Where(
				"exam_attempts.user_id = ? AND exam_attempts.status = ? AND exams.classroom_id = ? AND exams.deleted_at IS NULL",
				studentID, "in_progress", classID,
			).
			Scan(&activeRows).Error; err != nil {
			return err
		}
		now := time.Now()
		for _, row := range activeRows {
			deadline := models.AttemptDeadlineWithExtra(row.StartedAt, row.ExamDuration, row.ExtraMinutes, row.ExamEndTime)
			if now.Before(deadline.Add(5 * time.Second)) {
				return apperror.ErrMemberHasActiveExam
			}
		}

		res := tx.Where("classroom_id = ? AND student_id = ?", classID, studentID).Delete(&models.ClassroomMember{})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return apperror.ErrStudentNotInClass
		}
		return nil
	})
}

func (r *gormClassroomRepository) GetMembersWithStudent(ctx context.Context, classID uint) ([]models.ClassroomMember, error) {
	var members []models.ClassroomMember
	err := r.db.WithContext(ctx).Where("classroom_id = ? AND status = ?", classID, models.MemberStatusApproved).
		Preload("Student").
		Order("joined_at DESC").
		Find(&members).Error
	return members, err
}

func (r *gormClassroomRepository) GetPendingMembersWithStudent(ctx context.Context, classID uint) ([]models.ClassroomMember, error) {
	var members []models.ClassroomMember
	err := r.db.WithContext(ctx).Where("classroom_id = ? AND status = ?", classID, models.MemberStatusPending).
		Preload("Student").
		Order("joined_at ASC").
		Find(&members).Error
	return members, err
}

func (r *gormClassroomRepository) GetApprovedStudentIDs(ctx context.Context, classID uint) ([]uint, error) {
	var ids []uint
	err := r.db.WithContext(ctx).Model(&models.ClassroomMember{}).
		Where("classroom_id = ? AND status = ?", classID, models.MemberStatusApproved).
		Pluck("student_id", &ids).Error
	return ids, err
}

func (r *gormClassroomRepository) GetClassExams(ctx context.Context, classID uint) ([]models.Exam, error) {
	var exams []models.Exam
	err := r.db.WithContext(ctx).Where("classroom_id = ?", classID).Order("start_time DESC, id DESC").Find(&exams).Error
	return exams, err
}

func (r *gormClassroomRepository) GetClassAttempts(ctx context.Context, examIDs []uint) ([]models.ExamAttempt, error) {
	if len(examIDs) == 0 {
		return []models.ExamAttempt{}, nil
	}
	var attempts []models.ExamAttempt
	err := r.db.WithContext(ctx).Where("exam_id IN ?", examIDs).Find(&attempts).Error
	return attempts, err
}

func (r *gormClassroomRepository) GetStudentAttemptsByExamIDs(ctx context.Context, examIDs []uint, studentID uint) (map[uint]models.ExamAttempt, error) {
	uniqueIDs := dedupUintIDs(examIDs)
	out := make(map[uint]models.ExamAttempt, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return out, nil
	}
	inClause, inArgs := sqlInPlaceholders(uniqueIDs)
	args := append([]any{studentID}, inArgs...)
	var attempts []models.ExamAttempt
	if err := r.db.WithContext(ctx).Raw(`
		SELECT id, exam_id, user_id, attempt_number, status, score, teacher_note,
		       violation_count, extra_minutes, correct_count, wrong_count,
		       started_at, last_saved_at, submitted_at
		FROM exam_attempts
		WHERE user_id = ? AND exam_id IN `+inClause+`
		ORDER BY attempt_number ASC, id ASC`, args...).Scan(&attempts).Error; err != nil {
		return nil, err
	}
	for _, a := range attempts {
		out[a.ExamID] = a
	}
	return out, nil
}

func (r *gormClassroomRepository) GetExamQuestionStats(ctx context.Context, examIDs []uint) (map[uint]ExamQuestionStats, error) {
	uniqueIDs := dedupUintIDs(examIDs)
	out := make(map[uint]ExamQuestionStats, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return out, nil
	}
	inClause, inArgs := sqlInPlaceholders(uniqueIDs)
	var rows []struct {
		ExamID uint
		Count  int64
		Points float64
	}
	if err := r.db.WithContext(ctx).Raw(`
		SELECT exam_id, COUNT(id) AS count, COALESCE(SUM(points), 0) AS points
		FROM questions
		WHERE exam_id IN `+inClause+`
		GROUP BY exam_id
	`, inArgs...).Scan(&rows).Error; err != nil {
		return nil, err
	}
	for _, row := range rows {
		out[row.ExamID] = ExamQuestionStats{Count: row.Count, Points: row.Points}
	}
	return out, nil
}

func (r *gormClassroomRepository) GetExamMaxPoints(ctx context.Context, examIDs []uint) (map[uint]float64, error) {
	uniqueIDs := dedupUintIDs(examIDs)
	result := make(map[uint]float64, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return result, nil
	}
	var rows []struct {
		ExamID    uint
		MaxPoints float64
	}
	err := r.db.WithContext(ctx).Model(&models.Question{}).
		Select("exam_id, COALESCE(SUM(points), 0) AS max_points").
		Where("exam_id IN ?", uniqueIDs).
		Group("exam_id").
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		result[row.ExamID] = row.MaxPoints
	}
	return result, nil
}

func (r *gormClassroomRepository) countMembersByStatus(ctx context.Context, classIDs []uint, status string) (map[uint]int64, error) {
	uniqueIDs := dedupUintIDs(classIDs)
	counts := make(map[uint]int64, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return counts, nil
	}
	var rows []struct {
		ClassroomID uint
		Count       int64
	}
	err := r.db.WithContext(ctx).Model(&models.ClassroomMember{}).
		Select("classroom_id, COUNT(*) AS count").
		Where("classroom_id IN ? AND status = ?", uniqueIDs, status).
		Group("classroom_id").
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		counts[row.ClassroomID] = row.Count
	}
	return counts, nil
}

func (r *gormClassroomRepository) CountMembersByClassIDs(ctx context.Context, classIDs []uint) (map[uint]int64, error) {
	return r.countMembersByStatus(ctx, classIDs, models.MemberStatusApproved)
}

func (r *gormClassroomRepository) CountPendingMembersByClassIDs(ctx context.Context, classIDs []uint) (map[uint]int64, error) {
	return r.countMembersByStatus(ctx, classIDs, models.MemberStatusPending)
}

func (r *gormClassroomRepository) CountExamsByClassIDs(ctx context.Context, classIDs []uint) (map[uint]int64, error) {
	uniqueIDs := dedupUintIDs(classIDs)
	counts := make(map[uint]int64, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return counts, nil
	}
	var rows []struct {
		ClassroomID uint
		Count       int64
	}
	err := r.db.WithContext(ctx).Model(&models.Exam{}).
		Select("classroom_id, COUNT(*) AS count").
		Where("classroom_id IN ?", uniqueIDs).
		Group("classroom_id").
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		counts[row.ClassroomID] = row.Count
	}
	return counts, nil
}

func (r *gormClassroomRepository) CountPublishedExamsByClassIDs(ctx context.Context, classIDs []uint) (map[uint]int64, error) {
	uniqueIDs := dedupUintIDs(classIDs)
	counts := make(map[uint]int64, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return counts, nil
	}
	inClause, inArgs := sqlInPlaceholders(uniqueIDs)
	var rows []struct {
		ClassroomID uint
		Count       int64
	}
	err := r.db.WithContext(ctx).Raw(`
		SELECT classroom_id, COUNT(*) AS count
		FROM exams
		WHERE deleted_at IS NULL AND status = 'published' AND classroom_id IN `+inClause+`
		GROUP BY classroom_id
	`, inArgs...).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		counts[row.ClassroomID] = row.Count
	}
	return counts, nil
}

func (r *gormClassroomRepository) VerifyUploadedAttachmentOwner(ctx context.Context, storedName string, teacherID uint) (bool, error) {
	var cnt int64
	err := r.db.WithContext(ctx).Raw(`
		SELECT COUNT(*)
		FROM uploaded_files
		WHERE stored_name = ? AND owner_id = ? AND purpose = 'class_attachment'
	`, strings.ToLower(strings.TrimSpace(storedName)), teacherID).Scan(&cnt).Error
	return cnt > 0, err
}

func (r *gormClassroomRepository) CountAttachmentReferences(ctx context.Context, storedName string) (int64, error) {
	var cnt int64
	err := r.db.WithContext(ctx).Raw(`
		SELECT COUNT(*)
		FROM class_announcements
		WHERE attachment_file_path = ?
	`, strings.ToLower(strings.TrimSpace(storedName))).Scan(&cnt).Error
	return cnt, err
}

func (r *gormClassroomRepository) CountAnnouncementsByClassIDs(ctx context.Context, classIDs []uint) (map[uint]int64, error) {
	uniqueIDs := dedupUintIDs(classIDs)
	counts := make(map[uint]int64, len(uniqueIDs))
	if len(uniqueIDs) == 0 {
		return counts, nil
	}
	var rows []struct {
		ClassroomID uint
		Count       int64
	}
	err := r.db.WithContext(ctx).Model(&models.ClassAnnouncement{}).
		Select("classroom_id, COUNT(*) AS count").
		Where("classroom_id IN ?", uniqueIDs).
		Group("classroom_id").
		Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		counts[row.ClassroomID] = row.Count
	}
	return counts, nil
}

func (r *gormClassroomRepository) ListAnnouncements(ctx context.Context, classID uint) ([]models.ClassAnnouncement, error) {
	var list []models.ClassAnnouncement
	err := r.db.WithContext(ctx).
		Where("classroom_id = ?", classID).
		Preload("Teacher").
		Order("is_pinned DESC, created_at DESC, id DESC").
		Find(&list).Error
	return list, err
}

func (r *gormClassroomRepository) FindAnnouncementByID(ctx context.Context, id uint) (*models.ClassAnnouncement, error) {
	var ann models.ClassAnnouncement
	if err := r.db.WithContext(ctx).Preload("Teacher").First(&ann, id).Error; err != nil {
		return nil, err
	}
	return &ann, nil
}

func (r *gormClassroomRepository) CreateAnnouncement(ctx context.Context, ann *models.ClassAnnouncement) error {
	return r.db.WithContext(ctx).Create(ann).Error
}

func (r *gormClassroomRepository) UpdateAnnouncement(ctx context.Context, ann *models.ClassAnnouncement, updates map[string]interface{}) error {
	return r.db.WithContext(ctx).Model(ann).Updates(updates).Error
}

func (r *gormClassroomRepository) DeleteAnnouncement(ctx context.Context, classID, announcementID uint) (int64, error) {
	res := r.db.WithContext(ctx).
		Where("id = ? AND classroom_id = ?", announcementID, classID).
		Delete(&models.ClassAnnouncement{})
	return res.RowsAffected, res.Error
}
