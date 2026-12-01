package dto

import (
	"time"

	"exam-system-mvp/models"
)

type CreateExamRequest struct {
	Title           string    `json:"title" binding:"required,max=200"`
	Description     string    `json:"description" binding:"omitempty,max=2000"`
	Duration        int       `json:"duration" binding:"omitempty,gt=0,lte=720"`
	DurationMinutes int       `json:"duration_minutes" binding:"omitempty,gt=0,lte=720"`
	StartTime       time.Time `json:"start_time" binding:"required"`
	EndTime         time.Time `json:"end_time" binding:"required"`
	ClassroomID     *uint     `json:"classroom_id" binding:"omitempty,gt=0"`
}

type UpdateExamRequest struct {
	Title           *string    `json:"title" binding:"omitempty,max=200"`
	Description     *string    `json:"description" binding:"omitempty,max=2000"`
	Duration        *int       `json:"duration" binding:"omitempty,gt=0,lte=720"`
	DurationMinutes *int       `json:"duration_minutes" binding:"omitempty,gt=0,lte=720"`
	StartTime       *time.Time `json:"start_time"`
	EndTime         *time.Time `json:"end_time"`
	Status          *string    `json:"status" binding:"omitempty,oneof=draft published"`
	ClassroomID     *uint      `json:"classroom_id" binding:"omitempty,gte=0"`
}

type QuestionDTO struct {
	Prompt        string  `json:"prompt" binding:"required,max=2000"`
	OptionA       string  `json:"option_a" binding:"required,max=500"`
	OptionB       string  `json:"option_b" binding:"required,max=500"`
	OptionC       string  `json:"option_c" binding:"required,max=500"`
	OptionD       string  `json:"option_d" binding:"required,max=500"`
	CorrectOption string  `json:"correct_option" binding:"required,oneof=A B C D a b c d"`
	Points        float64 `json:"points" binding:"omitempty,gte=0,lte=100"`
}

type AddQuestionsRequest struct {
	Questions []QuestionDTO `json:"questions" binding:"required,min=1,max=500,dive"`
}

type AnswerInputDTO struct {
	QuestionID   uint    `json:"question_id" binding:"required,gt=0"`
	ChosenOption *string `json:"chosen_option" binding:"omitempty,oneof=A B C D"`
}

type SaveAnswersRequest struct {
	Answers      []AnswerInputDTO `json:"answers" binding:"omitempty,dive"`
	QuestionID   uint             `json:"question_id" binding:"omitempty,gt=0"`
	ChosenOption *string          `json:"chosen_option" binding:"omitempty"`
}

type SubmitExamRequest struct {
	Answers []AnswerInputDTO `json:"answers" binding:"omitempty,dive"`
}

type ViolationRequest struct {
	Reason string `json:"reason" binding:"omitempty,max=500"`
}

type UpdateScoreRequest struct {
	Score       *float64 `json:"score" binding:"required,gte=0,lte=10000"`
	TeacherNote string   `json:"teacher_note" binding:"omitempty,max=1000"`
	Note        string   `json:"note" binding:"omitempty,max=1000"`
}

type CreateStudentRequest struct {
	FullName string `json:"full_name" binding:"required,max=100"`
	Email    string `json:"email" binding:"required,max=255"`
	Password string `json:"password" binding:"required,password"`
}

type UpdateStudentRequest struct {
	FullName string  `json:"full_name" binding:"omitempty,max=100"`
	Email    string  `json:"email" binding:"omitempty,max=255"`
	Password *string `json:"password" binding:"omitempty,password"`
}

type LookupExamQuery struct {
	Code string `form:"code" binding:"required,max=32"`
}

type StudentListQuery struct {
	PaginationQuery
	Query string `form:"q" binding:"omitempty,max=100"`
}

type StartExamResponse struct {
	Attempt          models.ExamAttempt     `json:"attempt"`
	Questions        []models.QuestionSafe  `json:"questions"`
	Duration         int                    `json:"duration"`
	StartTime        time.Time              `json:"start_time"`
	EndTime          time.Time              `json:"end_time"`
	RemainingSeconds int64                  `json:"remaining_seconds"`
	SavedAnswers     []models.AttemptAnswer `json:"saved_answers,omitempty"`
	AutoSubmitted    bool                   `json:"auto_submitted,omitempty"`
	Message          string                 `json:"message,omitempty"`
}
