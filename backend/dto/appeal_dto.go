package dto

import (
	"time"

	"exam-system-mvp/models"
)

type StudentHistoryQuery struct {
	PaginationQuery
	Query        string `form:"q" binding:"omitempty,max=100"`
	AppealStatus string `form:"appeal_status" binding:"omitempty,oneof=PENDING REPLIED REJECTED RESOLVED"`
}

type ExamAppealsQuery struct {
	PaginationQuery
	Status string `form:"status" binding:"omitempty,oneof=PENDING REPLIED REJECTED RESOLVED"`
	Query  string `form:"q" binding:"omitempty,max=100"`
}

type CreateAppealRequest struct {
	SubmissionID uint   `json:"submission_id" binding:"omitempty,gt=0"`
	SubmissionId uint   `json:"submissionId" binding:"omitempty,gt=0"`
	Title        string `json:"title" binding:"omitempty,max=255"`
	Content      string `json:"content" binding:"required"`
}

type ReplyAppealRequest struct {
	Response string `json:"response" binding:"required,notblank,max=2000"`
}

type ActionAppealRequest struct {
	Response *string  `json:"response" binding:"omitempty,max=2000"`
	NewScore *float64 `json:"new_score" binding:"omitempty,gte=0,lte=10000"`
}

type TeacherAppealItem struct {
	ID           uint      `json:"id"`
	SubmissionID uint      `json:"submission_id"`
	StudentID    uint      `json:"student_id"`
	StudentName  string    `json:"student_name"`
	StudentEmail string    `json:"student_email"`
	ExamTitle    string    `json:"exam_title"`
	Title        string    `json:"title"`
	Content      string    `json:"content"`
	Status       string    `json:"status"`
	CreatedAt    time.Time `json:"created_at"`
	Score        float64   `json:"score"`
	OldScore     *float64  `json:"old_score,omitempty"`
	NewScore     *float64  `json:"new_score,omitempty"`
}

type StudentHistoryItem struct {
	SubmissionID uint       `json:"submission_id"`
	ExamID       uint       `json:"exam_id"`
	ExamTitle    string     `json:"exam_title"`
	PublishedAt  *time.Time `json:"published_at"`
	StartedAt    time.Time  `json:"started_at"`
	SubmittedAt  *time.Time `json:"submitted_at"`
	Score        float64    `json:"score"`
	MaxScore     float64    `json:"max_score"`
	AppealStatus string     `json:"appeal_status"`
	AppealCount  int        `json:"appeal_count"`
}

type StudentHistoryExamSummary struct {
	ID       uint      `json:"id"`
	Title    string    `json:"title"`
	ExamCode string    `json:"exam_code"`
	Duration int       `json:"duration"`
	EndTime  time.Time `json:"end_time"`
}

type StudentHistoryAnswerDetail struct {
	QuestionID    uint     `json:"question_id"`
	SortOrder     int      `json:"sort_order"`
	Difficulty    string   `json:"difficulty,omitempty"`
	QuestionType  string   `json:"question_type"`
	GroupKey      string   `json:"group_key,omitempty"`
	PassageText   string   `json:"passage_text,omitempty"`
	Prompt        string   `json:"prompt"`
	OptionA       string   `json:"option_a"`
	OptionB       string   `json:"option_b"`
	OptionC       string   `json:"option_c"`
	OptionD       string   `json:"option_d"`
	ChosenOption  *string  `json:"chosen_option"`
	CorrectOption *string  `json:"correct_option,omitempty"`
	IsCorrect     *bool    `json:"is_correct,omitempty"`
	Points        float64  `json:"points"`
	PointsAwarded *float64 `json:"points_awarded,omitempty"`
	Explanation   *string  `json:"explanation,omitempty"`
	MediaURL      string   `json:"media_url,omitempty"`
	MediaType     string   `json:"media_type,omitempty"`
}

type StudentHistoryDetailResponse struct {
	SubmissionID       uint                         `json:"submission_id"`
	Exam               StudentHistoryExamSummary    `json:"exam"`
	Score              float64                      `json:"score"`
	MaxScore           float64                      `json:"max_score"`
	TeacherNote        string                       `json:"teacher_note"`
	ShowCorrectAnswers bool                         `json:"show_correct_answers"`
	StartedAt          time.Time                    `json:"started_at"`
	SubmittedAt        *time.Time                   `json:"submitted_at"`
	Answers            []StudentHistoryAnswerDetail `json:"answers"`
	Appeals            []models.Appeal              `json:"appeals"`
}

type TeacherAppealExamSummary struct {
	ID    uint   `json:"id"`
	Title string `json:"title"`
}

type TeacherAppealSubmissionSummary struct {
	ID          uint       `json:"id"`
	Score       float64    `json:"score"`
	MaxScore    float64    `json:"max_score"`
	StartedAt   time.Time  `json:"started_at"`
	SubmittedAt *time.Time `json:"submitted_at"`
}

type TeacherAppealAnswerDetail struct {
	QuestionID    uint    `json:"question_id"`
	SortOrder     int     `json:"sort_order"`
	Difficulty    string  `json:"difficulty,omitempty"`
	QuestionType  string  `json:"question_type"`
	GroupKey      string  `json:"group_key,omitempty"`
	PassageText   string  `json:"passage_text,omitempty"`
	Prompt        string  `json:"prompt"`
	OptionA       string  `json:"option_a"`
	OptionB       string  `json:"option_b"`
	OptionC       string  `json:"option_c"`
	OptionD       string  `json:"option_d"`
	ChosenOption  *string `json:"chosen_option"`
	CorrectOption string  `json:"correct_option"`
	IsCorrect     bool    `json:"is_correct"`
	Points        float64 `json:"points"`
	PointsAwarded float64 `json:"points_awarded"`
	Explanation   string  `json:"explanation,omitempty"`
	MediaURL      string  `json:"media_url,omitempty"`
	MediaType     string  `json:"media_type,omitempty"`
}

type TeacherAppealDetailResponse struct {
	Appeal     models.Appeal                  `json:"appeal"`
	Student    models.User                    `json:"student"`
	Exam       TeacherAppealExamSummary       `json:"exam"`
	Submission TeacherAppealSubmissionSummary `json:"submission"`
	Answers    []TeacherAppealAnswerDetail    `json:"answers"`
}
