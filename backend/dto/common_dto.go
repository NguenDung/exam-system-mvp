package dto

import (
	"time"

	"exam-system-mvp/models"
)

type ErrorResponse struct {
	Status    int    `json:"status,omitempty"`
	Error     string `json:"error"`
	RequestID string `json:"request_id,omitempty"`
}

type MessageResponse struct {
	Message string `json:"message"`
}

type HealthResponse struct {
	Status  string `json:"status" example:"ok"`
	Service string `json:"service" example:"exam-system-mvp"`
}

type StartExamRequest struct {
	Confirmed bool `json:"confirmed" example:"true"`
}

type SaveAnswersResponse struct {
	Message string    `json:"message"`
	SavedAt time.Time `json:"saved_at"`
}

type ExamEnvelope struct {
	Message string       `json:"message,omitempty"`
	Exam    *models.Exam `json:"exam"`
}

type ExamsListResponse struct {
	Exams      []models.Exam  `json:"exams"`
	Pagination PaginationMeta `json:"pagination"`
}

type QuestionsListResponse struct {
	Message   string            `json:"message"`
	Questions []models.Question `json:"questions"`
}

type QuestionEnvelope struct {
	Message  string           `json:"message"`
	Question *models.Question `json:"question"`
}

type AttemptEnvelope struct {
	Message string              `json:"message,omitempty"`
	Attempt *models.ExamAttempt `json:"attempt"`
}

type AuditLogsResponse struct {
	Data       []models.AuditLog `json:"data"`
	Logs       []models.AuditLog `json:"logs"`
	Pagination PaginationMeta    `json:"pagination"`
}

type UserProfileEnvelope struct {
	Message string              `json:"message,omitempty"`
	User    UserProfileResponse `json:"user"`
}

type DirectoryResponse struct {
	Users      []UserDirectoryItem `json:"users"`
	Pagination PaginationMeta      `json:"pagination"`
}

type ClassesListResponse struct {
	Classes    []ClassListItem `json:"classes"`
	Pagination PaginationMeta  `json:"pagination"`
}

type ClassEnvelope struct {
	Message string            `json:"message,omitempty"`
	Class   *models.Classroom `json:"class"`
}

type AppealEnvelope struct {
	Message string         `json:"message,omitempty"`
	Appeal  *models.Appeal `json:"appeal"`
}

type PaginationMeta struct {
	Page       int   `json:"page"`
	PageSize   int   `json:"page_size"`
	Total      int64 `json:"total"`
	TotalPages int   `json:"total_pages"`
}

// NewPaginationMeta constructs consistent pagination metadata including total_pages.
func NewPaginationMeta(page, pageSize int, total int64) PaginationMeta {
	totalPages := 0
	if pageSize > 0 && total > 0 {
		totalPages = int((total + int64(pageSize) - 1) / int64(pageSize))
	}
	return PaginationMeta{
		Page:       page,
		PageSize:   pageSize,
		Total:      total,
		TotalPages: totalPages,
	}
}

// PaginationQuery is embedded in list query DTOs to bind and validate ?page=&page_size=.
type PaginationQuery struct {
	Page     int `form:"page,default=1" binding:"min=1,max=10000"`
	PageSize int `form:"page_size,default=-1" binding:"eq=-1|min=1,max=100"`
}

// Normalize resolves the page size when ?page_size= is omitted. The form tag binds an
// omitted page_size to the sentinel -1 (instead of a fixed number) so each endpoint can
// pick its own default (e.g. 10 for history/appeals, 20 elsewhere). Explicit 0 or values
// above 100 are rejected by validation.
func (p *PaginationQuery) Normalize(defaultPageSize int) {
	if defaultPageSize <= 0 {
		defaultPageSize = 10
	}
	if p.Page < 1 {
		p.Page = 1
	}
	if p.PageSize < 1 {
		p.PageSize = defaultPageSize
	}
	if p.PageSize > 100 {
		p.PageSize = 100
	}
}

type TeacherAppealsResponse struct {
	Items      []TeacherAppealItem `json:"items"`
	Appeals    []TeacherAppealItem `json:"appeals"`
	Pagination PaginationMeta      `json:"pagination"`
}

type StudentHistoryResponse struct {
	Items      []map[string]interface{} `json:"items"`
	History    []map[string]interface{} `json:"history"`
	Pagination PaginationMeta           `json:"pagination"`
}

type UserRoleUpdatedResponse struct {
	Message string              `json:"message"`
	User    UserSummaryResponse `json:"user"`
}

type StudentEnvelope struct {
	Message string       `json:"message,omitempty"`
	Student *models.User `json:"student"`
}

type StudentsListResponse struct {
	Students   []map[string]interface{} `json:"students"`
	Pagination PaginationMeta           `json:"pagination"`
}

type AvailableExamsResponse struct {
	Exams      []map[string]interface{} `json:"exams"`
	Pagination PaginationMeta           `json:"pagination"`
}

type StudentAttemptsResponse struct {
	Attempts   []map[string]interface{} `json:"attempts"`
	Pagination PaginationMeta           `json:"pagination"`
}

type AutoSubmittedErrorResponse struct {
	Status        int    `json:"status"`
	Error         string `json:"error"`
	AutoSubmitted bool   `json:"auto_submitted"`
}

type ClassMemberStudentSummary struct {
	ID          uint   `json:"id"`
	FullName    string `json:"full_name"`
	Email       string `json:"email"`
	StudentCode string `json:"student_code"`
	Department  string `json:"department"`
	AvatarURL   string `json:"avatar_url"`
}

type ClassMemberDetail struct {
	ID          uint                      `json:"id"`
	ClassroomID uint                      `json:"classroom_id"`
	StudentID   uint                      `json:"student_id"`
	JoinedAt    time.Time                 `json:"joined_at"`
	Student     ClassMemberStudentSummary `json:"student"`
}

type AddClassMemberResponse struct {
	Message string            `json:"message"`
	Member  ClassMemberDetail `json:"member"`
}
