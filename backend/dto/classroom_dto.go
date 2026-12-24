package dto

import "time"

type CreateClassRequest struct {
	Name               string `json:"name" binding:"required,max=150"`
	Description        string `json:"description" binding:"omitempty,max=1000"`
	SemesterID         *uint  `json:"semester_id" binding:"omitempty,gt=0"`
	IsEnrollmentLocked bool   `json:"is_enrollment_locked"`
	RequireApproval    bool   `json:"require_approval"`
}

type UpdateClassRequest struct {
	Name               *string `json:"name" binding:"omitempty,max=150"`
	Description        *string `json:"description" binding:"omitempty,max=1000"`
	SemesterID         *uint   `json:"semester_id" binding:"omitempty,gte=0"`
	IsEnrollmentLocked *bool   `json:"is_enrollment_locked"`
	RequireApproval    *bool   `json:"require_approval"`
	IsArchived         *bool   `json:"is_archived"`
}

type ArchiveClassRequest struct {
	IsArchived bool `json:"is_archived"`
}

type AddClassMemberRequest struct {
	StudentID   *uint   `json:"student_id" binding:"omitempty,gt=0"`
	Email       *string `json:"email" binding:"omitempty,max=255"`
	StudentCode *string `json:"student_code" binding:"omitempty,max=50"`
}

type JoinClassRequest struct {
	Code string `json:"code" binding:"required,max=64"`
}

type CreateAnnouncementRequest struct {
	Title              string `json:"title" binding:"required,max=255"`
	Content            string `json:"content" binding:"required,max=4000"`
	AttachmentURL      string `json:"attachment_url" binding:"omitempty,max=500"`
	AttachmentFilePath string `json:"attachment_file_path" binding:"omitempty,max=255"`
	AttachmentFileName string `json:"attachment_file_name" binding:"omitempty,max=255"`
	AttachmentFileSize int64  `json:"attachment_file_size" binding:"omitempty,gte=0,lte=20971520"`
	IsPinned           bool   `json:"is_pinned"`
}

type UpdateAnnouncementRequest struct {
	Title               *string `json:"title" binding:"omitempty,max=255"`
	Content             *string `json:"content" binding:"omitempty,max=4000"`
	AttachmentURL       *string `json:"attachment_url" binding:"omitempty,max=500"`
	AttachmentFilePath  *string `json:"attachment_file_path" binding:"omitempty,max=255"`
	AttachmentFileName  *string `json:"attachment_file_name" binding:"omitempty,max=255"`
	AttachmentFileSize  *int64  `json:"attachment_file_size" binding:"omitempty,gte=0,lte=20971520"`
	ClearAttachmentFile *bool   `json:"clear_attachment_file"`
	IsPinned            *bool   `json:"is_pinned"`
}

type ClassAnnouncementItem struct {
	ID                 uint      `json:"id"`
	ClassroomID        uint      `json:"classroom_id"`
	TeacherID          uint      `json:"teacher_id"`
	TeacherName        string    `json:"teacher_name"`
	TeacherAvatarURL   string    `json:"teacher_avatar_url"`
	Title              string    `json:"title"`
	Content            string    `json:"content"`
	AttachmentURL      string    `json:"attachment_url"`
	AttachmentFileName string    `json:"attachment_file_name"`
	AttachmentFileSize int64     `json:"attachment_file_size"`
	HasAttachmentFile  bool      `json:"has_attachment_file"`
	IsPinned           bool      `json:"is_pinned"`
	CreatedAt          time.Time `json:"created_at"`
	UpdatedAt          time.Time `json:"updated_at"`
}

type AnnouncementEnvelope struct {
	Message      string                 `json:"message,omitempty"`
	Announcement *ClassAnnouncementItem `json:"announcement"`
}

type AnnouncementsListResponse struct {
	Announcements []ClassAnnouncementItem `json:"announcements"`
}

type ClassListItem struct {
	ID                 uint      `json:"id"`
	Name               string    `json:"name"`
	Code               string    `json:"code"`
	InviteToken        string    `json:"invite_token"`
	Description        string    `json:"description"`
	TeacherID          uint      `json:"teacher_id"`
	TeacherName        string    `json:"teacher_name,omitempty"`
	SemesterID         *uint     `json:"semester_id,omitempty"`
	SemesterCode       string    `json:"semester_code,omitempty"`
	SemesterName       string    `json:"semester_name,omitempty"`
	IsEnrollmentLocked bool      `json:"is_enrollment_locked"`
	RequireApproval    bool      `json:"require_approval"`
	IsArchived         bool      `json:"is_archived"`
	MemberCount        int64     `json:"member_count"`
	PendingMemberCount int64     `json:"pending_member_count,omitempty"`
	ExamCount          int64     `json:"exam_count"`
	AnnouncementCount  int64     `json:"announcement_count,omitempty"`
	MembershipStatus   string    `json:"membership_status,omitempty"`
	CreatedAt          time.Time `json:"created_at"`
}

type MemberInfo struct {
	ID          uint      `json:"id"`
	StudentID   uint      `json:"student_id"`
	FullName    string    `json:"full_name"`
	Email       string    `json:"email"`
	AvatarURL   string    `json:"avatar_url"`
	Bio         string    `json:"bio"`
	Department  string    `json:"department"`
	Major       string    `json:"major"`
	Cohort      string    `json:"cohort"`
	StudentCode string    `json:"student_code"`
	Status      string    `json:"status"`
	JoinedAt    time.Time `json:"joined_at"`
}

type ClassDetailTeacher struct {
	ID         uint   `json:"id"`
	FullName   string `json:"full_name"`
	Email      string `json:"email"`
	AvatarURL  string `json:"avatar_url"`
	Bio        string `json:"bio"`
	Department string `json:"department"`
	Major      string `json:"major"`
}

type ClassDetailClass struct {
	ID                 uint      `json:"id"`
	Name               string    `json:"name"`
	Code               string    `json:"code"`
	InviteToken        string    `json:"invite_token"`
	Description        string    `json:"description"`
	TeacherID          uint      `json:"teacher_id"`
	SemesterID         *uint     `json:"semester_id,omitempty"`
	SemesterCode       string    `json:"semester_code,omitempty"`
	SemesterName       string    `json:"semester_name,omitempty"`
	IsEnrollmentLocked bool      `json:"is_enrollment_locked"`
	RequireApproval    bool      `json:"require_approval"`
	IsArchived         bool      `json:"is_archived"`
	CreatedAt          time.Time `json:"created_at"`
}

type ClassDetailStudentExam struct {
	ID                   uint      `json:"id"`
	ExamCode             string    `json:"exam_code"`
	Title                string    `json:"title"`
	Description          string    `json:"description"`
	Duration             int       `json:"duration"`
	StartTime            time.Time `json:"start_time"`
	EndTime              time.Time `json:"end_time"`
	Status               string    `json:"status"`
	ExamMode             string    `json:"exam_mode"`
	MaxAttempts          int       `json:"max_attempts"`
	ShuffleOptions       bool      `json:"shuffle_options"`
	DynamicQuestionCount int       `json:"dynamic_question_count,omitempty"`
	RequiresPassword     bool      `json:"requires_password"`
	ClassroomID          *uint     `json:"classroom_id,omitempty"`
	QuestionCount        int64     `json:"question_count"`
	TotalPoints          float64   `json:"total_points"`
	AttemptStatus        string    `json:"attempt_status"`
	AttemptID            *uint     `json:"attempt_id,omitempty"`
	AttemptsUsed         int       `json:"attempts_used,omitempty"`
	CanRetake            bool      `json:"can_retake,omitempty"`
	Score                *float64  `json:"score,omitempty"`
}

type ClassDetailResponse struct {
	Class          ClassDetailClass        `json:"class"`
	Teacher        ClassDetailTeacher      `json:"teacher"`
	Members        []MemberInfo            `json:"members"`
	PendingMembers []MemberInfo            `json:"pending_members,omitempty"`
	Announcements  []ClassAnnouncementItem `json:"announcements"`
	Exams          interface{}             `json:"exams"`
}

type StudentGradeEntry struct {
	AttemptID      *uint      `json:"attempt_id"`
	Score          *float64   `json:"score"`
	ScaledScore    *float64   `json:"scaled_score,omitempty"`
	MaxPoints      float64    `json:"max_points,omitempty"`
	Status         string     `json:"status"` // "completed" | "in_progress" | "not_attempted"
	ViolationCount int        `json:"violation_count"`
	SubmittedAt    *time.Time `json:"submitted_at"`
}

type StudentGradebookRow struct {
	StudentID      uint                       `json:"student_id"`
	FullName       string                     `json:"full_name"`
	Email          string                     `json:"email"`
	StudentCode    string                     `json:"student_code"`
	Department     string                     `json:"department"`
	Major          string                     `json:"major"`
	Cohort         string                     `json:"cohort"`
	AvatarURL      string                     `json:"avatar_url"`
	ExamScores     map[uint]StudentGradeEntry `json:"exam_scores"` // examID -> entry
	AverageScore   float64                    `json:"average_score"`
	CompletedCount int                        `json:"completed_count"`
	AcademicRank   string                     `json:"academic_rank"` // "Xuất sắc", "Giỏi", "Khá", "Trung bình", "Yếu"
}

type ClassGradebookExam struct {
	ID        uint      `json:"id"`
	ExamCode  string    `json:"exam_code"`
	Title     string    `json:"title"`
	Duration  int       `json:"duration"`
	MaxPoints float64   `json:"max_points"`
	StartTime time.Time `json:"start_time"`
	EndTime   time.Time `json:"end_time"`
	Status    string    `json:"status"`
}

type ClassGradebookSummary struct {
	TotalStudents  int     `json:"total_students"`
	TotalExams     int     `json:"total_exams"`
	ClassAverage   float64 `json:"class_average"`
	HighestAverage float64 `json:"highest_average"`
	LowestAverage  float64 `json:"lowest_average"`
	AtRiskCount    int     `json:"at_risk_count"` // Average < 4.0
}

type ClassGradebookResponse struct {
	ClassID   uint                  `json:"class_id"`
	ClassName string                `json:"class_name"`
	ClassCode string                `json:"class_code"`
	Exams     []ClassGradebookExam  `json:"exams"`
	Students  []StudentGradebookRow `json:"students"`
	Summary   ClassGradebookSummary `json:"summary"`
}
