package dto

import "time"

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
	Response *string `json:"response" binding:"omitempty,max=2000"`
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
}
