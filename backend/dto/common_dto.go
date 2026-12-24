package dto

import (
	"encoding/base64"
	"strconv"
	"strings"
	"time"

	"exam-system-mvp/models"
)

type ErrorResponse struct {
	Status    int      `json:"status,omitempty"`
	Code      string   `json:"code,omitempty"`
	Error     string   `json:"error"`
	Details   []string `json:"details,omitempty"`
	RequestID string   `json:"request_id,omitempty"`
	TraceID   string   `json:"trace_id,omitempty"`
}

type MessageResponse struct {
	Message string `json:"message"`
}

type HealthResponse struct {
	Status  string `json:"status" example:"ok"`
	Service string `json:"service" example:"exam-system-mvp"`
}

type StartExamRequest struct {
	Confirmed      bool   `json:"confirmed" example:"true"`
	AccessPassword string `json:"access_password" binding:"omitempty,max=100"`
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
	Department string         `json:"department,omitempty"`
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
	Message               string              `json:"message,omitempty"`
	Attempt               *models.ExamAttempt `json:"attempt"`
	SubmittedAfterGrace   bool                `json:"submitted_after_grace,omitempty"`
	UnappliedAnswersCount int                 `json:"unapplied_answers_count,omitempty"`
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
	Classes        []ClassListItem `json:"classes"`
	PendingClasses []ClassListItem `json:"pending_classes,omitempty"`
	Pagination     PaginationMeta  `json:"pagination"`
}

type ClassEnvelope struct {
	Message          string            `json:"message,omitempty"`
	Class            *models.Classroom `json:"class"`
	MembershipStatus string            `json:"membership_status,omitempty"`
}

type AppealEnvelope struct {
	Message string         `json:"message,omitempty"`
	Appeal  *models.Appeal `json:"appeal"`
}

type PaginationMeta struct {
	Page       int    `json:"page"`
	PageSize   int    `json:"page_size"`
	Total      int64  `json:"total"`
	TotalPages int    `json:"total_pages"`
	NextCursor string `json:"next_cursor,omitempty"`
	HasMore    bool   `json:"has_more"`
}

// NewPaginationMeta constructs consistent pagination metadata including total_pages and has_more.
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
		HasMore:    totalPages > 0 && page < totalPages,
	}
}

// NewCursorPaginationMeta constructs pagination metadata for keyset/cursor-based SQL pagination.
func NewCursorPaginationMeta(pageSize int, total int64, nextCursor string, hasMore bool) PaginationMeta {
	totalPages := 0
	if pageSize > 0 && total > 0 {
		totalPages = int((total + int64(pageSize) - 1) / int64(pageSize))
	}
	return PaginationMeta{
		Page:       0,
		PageSize:   pageSize,
		Total:      total,
		TotalPages: totalPages,
		NextCursor: nextCursor,
		HasMore:    hasMore,
	}
}

// EncodeCursor encodes a (created_at, id) keyset position into an opaque URL-safe cursor string.
// Using RFC3339Nano preserves exact timestamp precision and offset across both PostgreSQL and SQLite.
func EncodeCursor(t time.Time, id uint) string {
	if id == 0 || t.IsZero() {
		return ""
	}
	payload := t.Format(time.RFC3339Nano) + "|" + strconv.FormatUint(uint64(id), 10)
	return base64.RawURLEncoding.EncodeToString([]byte(payload))
}

// DecodeCursor decodes an opaque keyset cursor back into its (created_at, id) pair.
func DecodeCursor(raw string) (time.Time, uint, bool) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || len(trimmed) > 128 {
		return time.Time{}, 0, false
	}
	decoded, err := base64.RawURLEncoding.DecodeString(trimmed)
	if err != nil {
		return time.Time{}, 0, false
	}
	parts := strings.SplitN(string(decoded), "|", 2)
	if len(parts) != 2 {
		return time.Time{}, 0, false
	}
	t, err := time.Parse(time.RFC3339Nano, parts[0])
	if err != nil {
		return time.Time{}, 0, false
	}
	idVal, err := strconv.ParseUint(parts[1], 10, 64)
	if err != nil || idVal == 0 {
		return time.Time{}, 0, false
	}
	return t, uint(idVal), true
}

// PaginationQuery is embedded in list query DTOs to bind and validate ?page=&page_size=&cursor=.
type PaginationQuery struct {
	Page     int    `form:"page,default=1" binding:"min=1,max=10000"`
	PageSize *int   `form:"page_size" binding:"omitempty,min=1,max=100"`
	Cursor   string `form:"cursor" binding:"omitempty,max=128"`
}

// EffectivePageSize returns the resolved page size (0 if Normalize has not been called on an omitted value).
func (p PaginationQuery) EffectivePageSize() int {
	if p.PageSize == nil {
		return 0
	}
	return *p.PageSize
}

// Normalize resolves the page size when ?page_size= is omitted (nil) and clamps bounds.
// Explicit values <= 0 (including -1) or > 100 are rejected at query-binding time.
func (p *PaginationQuery) Normalize(defaultPageSize int) {
	if defaultPageSize <= 0 {
		defaultPageSize = 10
	}
	if p.Page < 1 {
		p.Page = 1
	}
	if p.Page > 10000 {
		p.Page = 10000
	}
	size := defaultPageSize
	if p.PageSize != nil {
		size = *p.PageSize
	}
	if size < 1 {
		size = defaultPageSize
	}
	if size > 100 {
		size = 100
	}
	p.PageSize = &size
}

type TeacherAppealsResponse struct {
	Items      []TeacherAppealItem `json:"items"`
	Appeals    []TeacherAppealItem `json:"appeals"`
	Pagination PaginationMeta      `json:"pagination"`
}

type StudentHistoryResponse struct {
	Items      []StudentHistoryItem `json:"items"`
	History    []StudentHistoryItem `json:"history"`
	Pagination PaginationMeta       `json:"pagination"`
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
	Students   []StudentListItem `json:"students"`
	Pagination PaginationMeta    `json:"pagination"`
}

type AvailableExamsResponse struct {
	Exams      []AvailableExamItem `json:"exams"`
	Pagination PaginationMeta      `json:"pagination"`
}

type StudentAttemptsResponse struct {
	Attempts   []StudentAttemptListItem `json:"attempts"`
	Pagination PaginationMeta           `json:"pagination"`
}

type AutoSubmittedErrorResponse struct {
	Status        int    `json:"status"`
	Code          string `json:"code,omitempty"`
	Error         string `json:"error"`
	AutoSubmitted bool   `json:"auto_submitted"`
	RequestID     string `json:"request_id,omitempty"`
	TraceID       string `json:"trace_id,omitempty"`
}

type ClassMemberStudentSummary struct {
	ID          uint   `json:"id"`
	FullName    string `json:"full_name"`
	Email       string `json:"email"`
	StudentCode string `json:"student_code"`
	Department  string `json:"department"`
	Major       string `json:"major"`
	Cohort      string `json:"cohort"`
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
