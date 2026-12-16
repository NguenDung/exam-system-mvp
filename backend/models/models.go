package models

import (
	"strings"
	"time"

	"gorm.io/gorm"
)

const (
	RoleTeacher = "teacher"
	RoleStudent = "student"

	AppealStatusPending  = "PENDING"
	AppealStatusReplied  = "REPLIED"
	AppealStatusRejected = "REJECTED"
	AppealStatusResolved = "RESOLVED"

	DifficultyEasy   = "easy"
	DifficultyMedium = "medium"
	DifficultyHard   = "hard"

	MemberStatusApproved = "approved"
	MemberStatusPending  = "pending"
)

type User struct {
	ID                 uint           `gorm:"primaryKey;autoIncrement" json:"id"`
	Email              string         `gorm:"uniqueIndex;not null;size:255" json:"email"`
	PasswordHash       string         `gorm:"not null" json:"-"`
	FullName           string         `gorm:"not null;size:255" json:"full_name"`
	Role               string         `gorm:"not null;default:'student';size:20;check:chk_users_role,role IN ('teacher','student')" json:"role"`
	IsAdmin            bool           `gorm:"not null;default:false" json:"is_admin"`
	AvatarURL          string         `gorm:"type:text" json:"avatar_url"`
	Bio                string         `gorm:"type:text" json:"bio"`
	Department         string         `gorm:"size:255" json:"department"`
	Major              string         `gorm:"size:255;default:''" json:"major"`
	Cohort             string         `gorm:"size:50;default:''" json:"cohort"`
	StudentCode        string         `gorm:"size:50;index" json:"student_code"`
	ActiveSessionID    string         `gorm:"size:64;default:''" json:"-"`
	TokenVersion       uint           `gorm:"not null;default:1" json:"-"`
	CreatedByTeacherID *uint          `gorm:"index" json:"-"`
	CreatedAt          time.Time      `json:"created_at"`
	UpdatedAt          time.Time      `json:"updated_at"`
	DeletedAt          gorm.DeletedAt `gorm:"index" json:"-"`

	Exams        []Exam        `gorm:"foreignKey:TeacherID" json:"-"`
	ExamAttempts []ExamAttempt `gorm:"foreignKey:UserID" json:"-"`
}

type Exam struct {
	ID          uint           `gorm:"primaryKey;autoIncrement" json:"id"`
	TeacherID   uint           `gorm:"not null;index" json:"teacher_id"`
	ClassroomID *uint          `gorm:"index" json:"classroom_id,omitempty"`
	ExamCode    string         `gorm:"uniqueIndex;size:20" json:"exam_code"`
	Title       string         `gorm:"not null;size:500" json:"title"`
	Description string         `gorm:"type:text" json:"description"`
	Duration    int            `gorm:"not null" json:"duration"`
	StartTime   time.Time      `json:"start_time"`
	EndTime     time.Time      `json:"end_time"`
	PublishedAt      *time.Time     `json:"published_at"`
	Status           string         `gorm:"not null;default:'draft';size:20" json:"status"`
	AccessPassword   string         `gorm:"size:100;default:''" json:"-"`
	RequiresPassword bool           `gorm:"-" json:"requires_password"`
	RoomPassword     string         `gorm:"-" json:"access_password,omitempty"`
	AttemptCount     int64          `gorm:"-" json:"attempt_count"`
	CreatedAt        time.Time      `json:"created_at"`
	UpdatedAt        time.Time      `json:"updated_at"`
	DeletedAt        gorm.DeletedAt `gorm:"index" json:"-"`

	Teacher   User       `gorm:"foreignKey:TeacherID" json:"-"`
	Questions []Question `gorm:"foreignKey:ExamID;constraint:OnDelete:CASCADE" json:"questions,omitempty"`
	Appeals   []Appeal   `gorm:"foreignKey:ExamID" json:"-"`
}

// SyncPasswordFlags computes the student-safe requires_password flag without exposing the secret.
func (e *Exam) SyncPasswordFlags() {
	if e == nil {
		return
	}
	e.RequiresPassword = strings.TrimSpace(e.AccessPassword) != ""
}

// ExposePasswordForTeacher populates RoomPassword for teacher-owned API responses only.
func (e *Exam) ExposePasswordForTeacher() {
	if e == nil {
		return
	}
	e.SyncPasswordFlags()
	e.RoomPassword = e.AccessPassword
}

// AfterFind keeps requires_password accurate whenever an Exam is loaded from the database.
func (e *Exam) AfterFind(_ *gorm.DB) error {
	e.SyncPasswordFlags()
	return nil
}

type Question struct {
	ID            uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	ExamID        uint      `gorm:"not null;index" json:"exam_id"`
	SortOrder     int       `gorm:"not null;default:0" json:"sort_order"`
	Prompt        string    `gorm:"not null;type:text" json:"prompt"`
	OptionA       string    `gorm:"not null;type:text" json:"option_a"`
	OptionB       string    `gorm:"not null;type:text" json:"option_b"`
	OptionC       string    `gorm:"not null;type:text" json:"option_c"`
	OptionD       string    `gorm:"not null;type:text" json:"option_d"`
	CorrectOption string    `gorm:"not null;size:1" json:"correct_option"`
	Points        float64   `gorm:"not null;default:1.0;type:decimal(5,2)" json:"points"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
}

type QuestionBankItem struct {
	ID            uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	TeacherID     uint      `gorm:"not null;index" json:"teacher_id"`
	Category      string    `gorm:"size:120;index;default:''" json:"category"`
	Difficulty    string    `gorm:"size:20;not null;default:'medium';index;check:chk_question_bank_difficulty,difficulty IN ('easy','medium','hard')" json:"difficulty"`
	Prompt        string    `gorm:"not null;type:text" json:"prompt"`
	OptionA       string    `gorm:"not null;type:text" json:"option_a"`
	OptionB       string    `gorm:"not null;type:text" json:"option_b"`
	OptionC       string    `gorm:"not null;type:text" json:"option_c"`
	OptionD       string    `gorm:"not null;type:text" json:"option_d"`
	CorrectOption string    `gorm:"not null;size:1" json:"correct_option"`
	Points        float64   `gorm:"not null;default:1.0;type:decimal(5,2)" json:"points"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`

	Teacher User `gorm:"foreignKey:TeacherID" json:"-"`
}

type QuestionSafe struct {
	ID        uint    `json:"id"`
	ExamID    uint    `json:"exam_id"`
	SortOrder int     `json:"sort_order"`
	Prompt    string  `json:"prompt"`
	OptionA   string  `json:"option_a"`
	OptionB   string  `json:"option_b"`
	OptionC   string  `json:"option_c"`
	OptionD   string  `json:"option_d"`
	Points    float64 `json:"points"`
}

func ToQuestionSafe(q Question) QuestionSafe {
	return QuestionSafe{
		ID:        q.ID,
		ExamID:    q.ExamID,
		SortOrder: q.SortOrder,
		Prompt:    q.Prompt,
		OptionA:   q.OptionA,
		OptionB:   q.OptionB,
		OptionC:   q.OptionC,
		OptionD:   q.OptionD,
		Points:    q.Points,
	}
}

type ExamAttempt struct {
	ID             uint       `gorm:"primaryKey;autoIncrement" json:"id"`
	ExamID         uint       `gorm:"not null;index" json:"exam_id"`
	UserID         uint       `gorm:"not null;index" json:"user_id"`
	Status         string     `gorm:"not null;default:'in_progress';size:20;index" json:"status"`
	Score          float64    `gorm:"not null;default:0;type:decimal(8,2)" json:"score"`
	TeacherNote    string     `gorm:"type:text" json:"teacher_note"`
	ViolationCount int        `gorm:"not null;default:0" json:"violation_count"`
	CorrectCount   int        `gorm:"not null;default:0" json:"correct_count"`
	WrongCount     int        `gorm:"not null;default:0" json:"wrong_count"`
	StartedAt      time.Time  `gorm:"not null" json:"started_at"`
	LastSavedAt    *time.Time `json:"last_saved_at"`
	SubmittedAt    *time.Time `json:"submitted_at"`

	Exam           Exam            `gorm:"foreignKey:ExamID" json:"-"`
	User           User            `gorm:"foreignKey:UserID" json:"-"`
	AttemptAnswers []AttemptAnswer `gorm:"foreignKey:AttemptID;constraint:OnDelete:CASCADE" json:"-"`
	Appeals        []Appeal        `gorm:"foreignKey:SubmissionID" json:"-"`
}

type Appeal struct {
	ID              uint       `gorm:"primaryKey;autoIncrement" json:"id"`
	ExamID          uint       `gorm:"not null;index" json:"exam_id"`
	SubmissionID    uint       `gorm:"not null;index" json:"submission_id"`
	StudentID       uint       `gorm:"not null;index" json:"student_id"`
	TeacherID       uint       `gorm:"not null;index" json:"teacher_id"`
	Title           string     `gorm:"size:255" json:"title"`
	Content         string     `gorm:"not null;type:text" json:"content"`
	Status          string     `gorm:"not null;default:'PENDING';size:20;index;check:chk_appeals_status,status IN ('PENDING','REPLIED','REJECTED','RESOLVED')" json:"status"`
	TeacherResponse *string    `gorm:"type:text" json:"teacher_response"`
	OldScore        *float64   `gorm:"type:decimal(8,2)" json:"old_score,omitempty"`
	NewScore        *float64   `gorm:"type:decimal(8,2)" json:"new_score,omitempty"`
	RespondedAt     *time.Time `json:"responded_at"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`

	Exam       Exam        `gorm:"foreignKey:ExamID" json:"-"`
	Submission ExamAttempt `gorm:"foreignKey:SubmissionID" json:"-"`
	Student    User        `gorm:"foreignKey:StudentID" json:"-"`
	Teacher    User        `gorm:"foreignKey:TeacherID" json:"-"`
}

type AttemptAnswer struct {
	ID            uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	AttemptID     uint      `gorm:"not null;index" json:"attempt_id"`
	QuestionID    uint      `gorm:"not null;index" json:"question_id"`
	ChosenOption  *string   `gorm:"size:1" json:"chosen_option"`
	IsCorrect     bool      `gorm:"not null;default:false" json:"is_correct"`
	PointsAwarded float64   `gorm:"not null;default:0;type:decimal(5,2)" json:"points_awarded"`
	UpdatedAt     time.Time `json:"updated_at"`

	Question Question `gorm:"foreignKey:QuestionID" json:"-"`
}

type AuditLog struct {
	ID        uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	ActorID   uint      `gorm:"not null;index" json:"actor_id"`
	Action    string    `gorm:"not null;size:100;index" json:"action"`
	TargetID  uint      `gorm:"not null;index" json:"target_id"`
	Details   string    `gorm:"type:text" json:"details"`
	CreatedAt time.Time `gorm:"not null;index" json:"created_at"`

	Actor User `gorm:"foreignKey:ActorID" json:"actor,omitempty"`
}

type Notification struct {
	ID        uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	UserID    uint      `gorm:"not null;index" json:"user_id"`
	Title     string    `gorm:"not null;size:255" json:"title"`
	Message   string    `gorm:"not null;type:text" json:"message"`
	TargetURL string    `gorm:"size:500" json:"target_url"`
	IsRead    bool      `gorm:"not null;default:false;index" json:"is_read"`
	CreatedAt time.Time `gorm:"not null;index" json:"created_at"`

	User User `gorm:"foreignKey:UserID" json:"-"`
}

type Classroom struct {
	ID                 uint           `gorm:"primaryKey;autoIncrement" json:"id"`
	Name               string         `gorm:"not null;size:255" json:"name"`
	Code               string         `gorm:"uniqueIndex;not null;size:20" json:"code"`
	Description        string         `gorm:"type:text" json:"description"`
	TeacherID          uint           `gorm:"not null;index" json:"teacher_id"`
	IsEnrollmentLocked bool           `gorm:"not null;default:false" json:"is_enrollment_locked"`
	RequireApproval    bool           `gorm:"not null;default:false" json:"require_approval"`
	CreatedAt          time.Time      `json:"created_at"`
	UpdatedAt          time.Time      `json:"updated_at"`
	DeletedAt          gorm.DeletedAt `gorm:"index" json:"-"`

	Teacher       User                `gorm:"foreignKey:TeacherID" json:"teacher,omitempty"`
	Members       []ClassroomMember   `gorm:"foreignKey:ClassroomID;constraint:OnDelete:CASCADE" json:"members,omitempty"`
	Exams         []Exam              `gorm:"foreignKey:ClassroomID" json:"exams,omitempty"`
	Announcements []ClassAnnouncement `gorm:"foreignKey:ClassroomID;constraint:OnDelete:CASCADE" json:"announcements,omitempty"`
}

type ClassroomMember struct {
	ID          uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	ClassroomID uint      `gorm:"not null;index" json:"classroom_id"`
	StudentID   uint      `gorm:"not null;index" json:"student_id"`
	Status      string    `gorm:"not null;default:'approved';size:20;index" json:"status"`
	JoinedAt    time.Time `gorm:"not null" json:"joined_at"`

	Classroom Classroom `gorm:"foreignKey:ClassroomID" json:"-"`
	Student   User      `gorm:"foreignKey:StudentID" json:"student,omitempty"`
}

type ClassAnnouncement struct {
	ID            uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	ClassroomID   uint      `gorm:"not null;index" json:"classroom_id"`
	TeacherID     uint      `gorm:"not null;index" json:"teacher_id"`
	Title         string    `gorm:"not null;size:255" json:"title"`
	Content       string    `gorm:"not null;type:text" json:"content"`
	AttachmentURL string    `gorm:"size:500;default:''" json:"attachment_url"`
	IsPinned      bool      `gorm:"not null;default:false;index" json:"is_pinned"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`

	Classroom Classroom `gorm:"foreignKey:ClassroomID" json:"-"`
	Teacher   User      `gorm:"foreignKey:TeacherID" json:"teacher,omitempty"`
}
