package models

import (
	"errors"
	"log/slog"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"
	"gorm.io/gorm"
)

// SeedData creates demo users and sample exam data when they are missing.
// The optional primaryTeacherEmail overrides the default primary admin teacher email.
func SeedData(db *gorm.DB, primaryTeacherEmail ...string) {
	adminEmail := "teacher@test.com"
	if len(primaryTeacherEmail) > 0 {
		if trimmed := strings.ToLower(strings.TrimSpace(primaryTeacherEmail[0])); trimmed != "" {
			adminEmail = trimmed
		}
	}

	demoUsers := []struct {
		email    string
		fullName string
		role     string
		isAdmin  bool
	}{
		{email: adminEmail, fullName: "Nguyễn Văn Giáo", role: RoleTeacher, isAdmin: true},
		{email: "student@test.com", fullName: "Trần Thị Học", role: RoleStudent, isAdmin: false},
		{email: "student2@test.com", fullName: "Lê Văn Minh", role: RoleStudent, isAdmin: false},
		{email: "student3@test.com", fullName: "Phạm Thị Lan", role: RoleStudent, isAdmin: false},
	}

	var teacher User
	for _, demoUser := range demoUsers {
		var creatorID *uint
		if demoUser.role == RoleStudent && teacher.ID > 0 {
			tid := teacher.ID
			creatorID = &tid
		}
		user, err := ensureDemoUser(db, demoUser.email, demoUser.fullName, demoUser.role, demoUser.isAdmin, creatorID)
		if err != nil {
			slog.Error("Seed failed to ensure demo user", slog.String("email", demoUser.email), slog.Any("error", err))
			return
		}
		if demoUser.role == RoleTeacher {
			teacher = user
		}
	}

	var exam Exam
	err := db.Unscoped().Where("exam_code = ?", "IT2026").First(&exam).Error
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		slog.Error("Seed failed to find sample exam", slog.Any("error", err))
		return
	}

	now := time.Now()
	if errors.Is(err, gorm.ErrRecordNotFound) {
		exam = Exam{
			TeacherID:   teacher.ID,
			ExamCode:    "IT2026",
			Title:       "Kiểm tra Lập trình Web & Mạng máy tính",
			Duration:    15,
			StartTime:   now.Add(-1 * time.Hour),
			EndTime:     now.Add(7 * 24 * time.Hour),
			PublishedAt: &now,
			Status:      "published",
		}
		if err := db.Create(&exam).Error; err != nil {
			slog.Error("Seed failed to create sample exam", slog.Any("error", err))
			return
		}
	} else if exam.DeletedAt.Valid {
		db.Unscoped().Model(&exam).Updates(map[string]interface{}{
			"deleted_at":   nil,
			"status":       "published",
			"start_time":   now.Add(-1 * time.Hour),
			"end_time":     now.Add(7 * 24 * time.Hour),
			"published_at": &now,
		})
	}

	var questionCount int64
	if err := db.Model(&Question{}).Where("exam_id = ?", exam.ID).Count(&questionCount).Error; err != nil {
		slog.Error("Seed failed to count sample questions", slog.Any("error", err))
		return
	}
	if questionCount > 0 {
		slog.Info("Seed data ready", slog.String("exam_code", exam.ExamCode), slog.Uint64("exam_id", uint64(exam.ID)))
		return
	}

	questions := []Question{
		{
			ExamID:        exam.ID,
			SortOrder:     1,
			Prompt:        "Giao thức nào được sử dụng để truyền tải trang web an toàn (mã hóa) qua Internet?",
			OptionA:       "HTTP",
			OptionB:       "FTP",
			OptionC:       "HTTPS",
			OptionD:       "SMTP",
			CorrectOption: "C",
			Points:        1.0,
		},
		{
			ExamID:        exam.ID,
			SortOrder:     2,
			Prompt:        "Trong HTML5, thẻ nào dùng để nhúng video vào trang web?",
			OptionA:       "<media>",
			OptionB:       "<video>",
			OptionC:       "<embed>",
			OptionD:       "<stream>",
			CorrectOption: "B",
			Points:        1.0,
		},
		{
			ExamID:        exam.ID,
			SortOrder:     3,
			Prompt:        "Mô hình OSI có bao nhiêu tầng (layer)?",
			OptionA:       "4",
			OptionB:       "5",
			OptionC:       "6",
			OptionD:       "7",
			CorrectOption: "D",
			Points:        1.0,
		},
		{
			ExamID:        exam.ID,
			SortOrder:     4,
			Prompt:        "Trong CSS, thuộc tính nào dùng để thay đổi màu nền của phần tử?",
			OptionA:       "color",
			OptionB:       "background-color",
			OptionC:       "bg-color",
			OptionD:       "fill",
			CorrectOption: "B",
			Points:        1.0,
		},
		{
			ExamID:        exam.ID,
			SortOrder:     5,
			Prompt:        "DNS (Domain Name System) có chức năng chính là gì?",
			OptionA:       "Mã hóa dữ liệu truyền tải trên mạng",
			OptionB:       "Phân chia băng thông giữa các máy tính",
			OptionC:       "Chuyển đổi tên miền thành địa chỉ IP",
			OptionD:       "Quản lý kết nối VPN",
			CorrectOption: "C",
			Points:        1.0,
		},
	}
	if err := db.Create(&questions).Error; err != nil {
		slog.Error("Seed failed to create sample questions", slog.Any("error", err))
		return
	}

	slog.Info("Seed data ready", slog.String("exam_code", exam.ExamCode), slog.Uint64("exam_id", uint64(exam.ID)))
}

func ensureDemoUser(db *gorm.DB, email, fullName, role string, isAdmin bool, createdByTeacherID *uint) (User, error) {
	var user User
	err := db.Where("email = ?", email).First(&user).Error
	if err == nil {
		if user.TokenVersion < 1 {
			_ = db.Model(&user).Update("token_version", 1).Error
			user.TokenVersion = 1
		}
		if isAdmin && !user.IsAdmin {
			_ = db.Model(&user).Update("is_admin", true).Error
			user.IsAdmin = true
		}
		if user.Role == RoleStudent && user.CreatedByTeacherID == nil && createdByTeacherID != nil {
			_ = db.Model(&user).Update("created_by_teacher_id", *createdByTeacherID).Error
			user.CreatedByTeacherID = createdByTeacherID
		}
		return user, nil
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		return User{}, err
	}

	passwordHash, err := bcrypt.GenerateFromPassword([]byte("123456"), bcrypt.DefaultCost)
	if err != nil {
		return User{}, err
	}
	user = User{
		Email:              email,
		PasswordHash:       string(passwordHash),
		FullName:           fullName,
		Role:               role,
		IsAdmin:            isAdmin,
		TokenVersion:       1,
		CreatedByTeacherID: createdByTeacherID,
	}
	if err := db.Create(&user).Error; err != nil {
		return User{}, err
	}
	return user, nil
}
