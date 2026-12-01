package repository

import (
	"context"
	"errors"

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
	Delete(ctx context.Context, id uint) error
	DeleteAtomic(ctx context.Context, teacherID, classID uint) error
	FindByTeacherID(ctx context.Context, teacherID uint) ([]models.Classroom, error)
	FindByTeacherIDPaginated(ctx context.Context, teacherID uint, page, pageSize int) ([]models.Classroom, int64, error)
	FindEnrolledByStudentID(ctx context.Context, studentID uint) ([]models.Classroom, error)
	FindEnrolledByStudentIDPaginated(ctx context.Context, studentID uint, page, pageSize int) ([]models.Classroom, int64, error)
	FindMember(ctx context.Context, classID, studentID uint) (*models.ClassroomMember, error)
	AddMember(ctx context.Context, member *models.ClassroomMember) error
	RemoveMember(ctx context.Context, classID, studentID uint) (int64, error)
	GetMembersWithStudent(ctx context.Context, classID uint) ([]models.ClassroomMember, error)
	GetClassExams(ctx context.Context, classID uint) ([]models.Exam, error)
	GetClassAttempts(ctx context.Context, examIDs []uint) ([]models.ExamAttempt, error)
	GetExamMaxPoints(ctx context.Context, examIDs []uint) (map[uint]float64, error)
	CountMembers(ctx context.Context, classID uint) (int64, error)
	CountExams(ctx context.Context, classID uint) (int64, error)
	IsCodeExists(ctx context.Context, code string) (bool, error)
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
	if err := r.db.WithContext(ctx).Preload("Teacher").First(&class, id).Error; err != nil {
		return nil, err
	}
	return &class, nil
}

func (r *gormClassroomRepository) FindByCode(ctx context.Context, code string) (*models.Classroom, error) {
	var class models.Classroom
	if err := r.db.WithContext(ctx).Where("code = ?", code).First(&class).Error; err != nil {
		return nil, err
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
		if err := tx.Where("classroom_id = ?", classID).Delete(&models.ClassroomMember{}).Error; err != nil {
			return err
		}
		return tx.Delete(&models.Classroom{}, classID).Error
	})
}

func (r *gormClassroomRepository) Delete(ctx context.Context, id uint) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("classroom_id = ?", id).Delete(&models.ClassroomMember{}).Error; err != nil {
			return err
		}
		if err := tx.Model(&models.Exam{}).Where("classroom_id = ?", id).Update("classroom_id", nil).Error; err != nil {
			return err
		}
		return tx.Delete(&models.Classroom{}, id).Error
	})
}

func (r *gormClassroomRepository) FindByTeacherID(ctx context.Context, teacherID uint) ([]models.Classroom, error) {
	var classes []models.Classroom
	err := r.db.WithContext(ctx).Where("teacher_id = ?", teacherID).Order("created_at DESC").Find(&classes).Error
	return classes, err
}

func (r *gormClassroomRepository) FindByTeacherIDPaginated(ctx context.Context, teacherID uint, page, pageSize int) ([]models.Classroom, int64, error) {
	db := r.db.WithContext(ctx).Model(&models.Classroom{}).Where("teacher_id = ?", teacherID)

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var classes []models.Classroom
	err := db.Preload("Teacher").
		Order("created_at DESC, id DESC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Find(&classes).Error
	return classes, total, err
}

func (r *gormClassroomRepository) FindEnrolledByStudentID(ctx context.Context, studentID uint) ([]models.Classroom, error) {
	var classIDs []uint
	if err := r.db.WithContext(ctx).Model(&models.ClassroomMember{}).Where("student_id = ?", studentID).Pluck("classroom_id", &classIDs).Error; err != nil {
		return nil, err
	}
	if len(classIDs) == 0 {
		return []models.Classroom{}, nil
	}
	var classes []models.Classroom
	err := r.db.WithContext(ctx).Where("id IN ?", classIDs).Preload("Teacher").Order("created_at DESC").Find(&classes).Error
	return classes, err
}

func (r *gormClassroomRepository) FindEnrolledByStudentIDPaginated(ctx context.Context, studentID uint, page, pageSize int) ([]models.Classroom, int64, error) {
	var classIDs []uint
	if err := r.db.WithContext(ctx).Model(&models.ClassroomMember{}).Where("student_id = ?", studentID).Pluck("classroom_id", &classIDs).Error; err != nil {
		return nil, 0, err
	}
	if len(classIDs) == 0 {
		return []models.Classroom{}, 0, nil
	}

	db := r.db.WithContext(ctx).Model(&models.Classroom{}).Where("id IN ?", classIDs)

	var total int64
	if err := db.Count(&total).Error; err != nil {
		return nil, 0, err
	}

	var classes []models.Classroom
	err := db.Preload("Teacher").
		Order("created_at DESC, id DESC").
		Offset((page - 1) * pageSize).
		Limit(pageSize).
		Find(&classes).Error
	return classes, total, err
}

func (r *gormClassroomRepository) FindMember(ctx context.Context, classID, studentID uint) (*models.ClassroomMember, error) {
	var member models.ClassroomMember
	if err := r.db.WithContext(ctx).Where("classroom_id = ? AND student_id = ?", classID, studentID).First(&member).Error; err != nil {
		return nil, err
	}
	return &member, nil
}

func (r *gormClassroomRepository) AddMember(ctx context.Context, member *models.ClassroomMember) error {
	return r.db.WithContext(ctx).Create(member).Error
}

func (r *gormClassroomRepository) RemoveMember(ctx context.Context, classID, studentID uint) (int64, error) {
	res := r.db.WithContext(ctx).Where("classroom_id = ? AND student_id = ?", classID, studentID).Delete(&models.ClassroomMember{})
	return res.RowsAffected, res.Error
}

func (r *gormClassroomRepository) GetMembersWithStudent(ctx context.Context, classID uint) ([]models.ClassroomMember, error) {
	var members []models.ClassroomMember
	err := r.db.WithContext(ctx).Where("classroom_id = ?", classID).
		Preload("Student").
		Order("joined_at DESC").
		Find(&members).Error
	return members, err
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

func (r *gormClassroomRepository) GetExamMaxPoints(ctx context.Context, examIDs []uint) (map[uint]float64, error) {
	result := make(map[uint]float64, len(examIDs))
	if len(examIDs) == 0 {
		return result, nil
	}
	var rows []struct {
		ExamID    uint
		MaxPoints float64
	}
	err := r.db.WithContext(ctx).Model(&models.Question{}).
		Select("exam_id, COALESCE(SUM(points), 0) AS max_points").
		Where("exam_id IN ?", examIDs).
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

func (r *gormClassroomRepository) CountMembers(ctx context.Context, classID uint) (int64, error) {
	var count int64
	err := r.db.WithContext(ctx).Model(&models.ClassroomMember{}).Where("classroom_id = ?", classID).Count(&count).Error
	return count, err
}

func (r *gormClassroomRepository) CountExams(ctx context.Context, classID uint) (int64, error) {
	var count int64
	err := r.db.WithContext(ctx).Model(&models.Exam{}).Where("classroom_id = ?", classID).Count(&count).Error
	return count, err
}

func (r *gormClassroomRepository) IsCodeExists(ctx context.Context, code string) (bool, error) {
	var count int64
	err := r.db.WithContext(ctx).Model(&models.Classroom{}).Where("code = ?", code).Count(&count).Error
	return count > 0, err
}
