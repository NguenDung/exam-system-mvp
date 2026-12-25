package dto

import (
	"time"

	"exam-system-mvp/models"
)

type CreateExamRequest struct {
	Title                string    `json:"title" binding:"required,max=200"`
	Description          string    `json:"description" binding:"omitempty,max=2000"`
	Duration             int       `json:"duration" binding:"omitempty,gt=0,lte=720"`
	DurationMinutes      int       `json:"duration_minutes" binding:"omitempty,gt=0,lte=720"`
	StartTime            time.Time `json:"start_time" binding:"required"`
	EndTime              time.Time `json:"end_time" binding:"required"`
	ClassroomID          *uint     `json:"classroom_id" binding:"omitempty,gt=0"`
	AccessPassword       string    `json:"access_password" binding:"omitempty,max=50"`
	ExamMode             string    `json:"exam_mode" binding:"omitempty,oneof=official practice OFFICIAL PRACTICE"`
	MaxAttempts          *int      `json:"max_attempts" binding:"omitempty,gte=0,lte=50"`
	ShuffleQuestions     *bool     `json:"shuffle_questions"`
	ShuffleOptions       *bool     `json:"shuffle_options"`
	PartialCredit        *bool     `json:"partial_credit"`
	DynamicQuestionCount *int      `json:"dynamic_question_count" binding:"omitempty,gte=0,lte=500"`
	DynamicEasyCount     *int      `json:"dynamic_easy_count" binding:"omitempty,gte=0,lte=500"`
	DynamicMediumCount   *int      `json:"dynamic_medium_count" binding:"omitempty,gte=0,lte=500"`
	DynamicHardCount     *int      `json:"dynamic_hard_count" binding:"omitempty,gte=0,lte=500"`
	IsShared             *bool     `json:"is_shared"`
}

type UpdateExamRequest struct {
	Title                *string    `json:"title" binding:"omitempty,max=200"`
	Description          *string    `json:"description" binding:"omitempty,max=2000"`
	Duration             *int       `json:"duration" binding:"omitempty,gt=0,lte=720"`
	DurationMinutes      *int       `json:"duration_minutes" binding:"omitempty,gt=0,lte=720"`
	StartTime            *time.Time `json:"start_time"`
	EndTime              *time.Time `json:"end_time"`
	Status               *string    `json:"status" binding:"omitempty,oneof=draft published"`
	ClassroomID          *uint      `json:"classroom_id" binding:"omitempty,gte=0"`
	AccessPassword       *string    `json:"access_password" binding:"omitempty,max=50"`
	ExamMode             *string    `json:"exam_mode" binding:"omitempty,oneof=official practice OFFICIAL PRACTICE"`
	MaxAttempts          *int       `json:"max_attempts" binding:"omitempty,gte=0,lte=50"`
	ShuffleQuestions     *bool      `json:"shuffle_questions"`
	ShuffleOptions       *bool      `json:"shuffle_options"`
	PartialCredit        *bool      `json:"partial_credit"`
	DynamicQuestionCount *int       `json:"dynamic_question_count" binding:"omitempty,gte=0,lte=500"`
	DynamicEasyCount     *int       `json:"dynamic_easy_count" binding:"omitempty,gte=0,lte=500"`
	DynamicMediumCount   *int       `json:"dynamic_medium_count" binding:"omitempty,gte=0,lte=500"`
	DynamicHardCount     *int       `json:"dynamic_hard_count" binding:"omitempty,gte=0,lte=500"`
	IsShared             *bool      `json:"is_shared"`
}

type CloneExamRequest struct {
	Title                *string    `json:"title" binding:"omitempty,max=200"`
	Description          *string    `json:"description" binding:"omitempty,max=2000"`
	Duration             *int       `json:"duration" binding:"omitempty,gt=0,lte=720"`
	DurationMinutes      *int       `json:"duration_minutes" binding:"omitempty,gt=0,lte=720"`
	StartTime            *time.Time `json:"start_time"`
	EndTime              *time.Time `json:"end_time"`
	ClassroomID          *uint      `json:"classroom_id" binding:"omitempty,gte=0"`
	AccessPassword       *string    `json:"access_password" binding:"omitempty,max=50"`
	ExamMode             *string    `json:"exam_mode" binding:"omitempty,oneof=official practice OFFICIAL PRACTICE"`
	MaxAttempts          *int       `json:"max_attempts" binding:"omitempty,gte=0,lte=50"`
	ShuffleQuestions     *bool      `json:"shuffle_questions"`
	ShuffleOptions       *bool      `json:"shuffle_options"`
	PartialCredit        *bool      `json:"partial_credit"`
	DynamicQuestionCount *int       `json:"dynamic_question_count" binding:"omitempty,gte=0,lte=500"`
	DynamicEasyCount     *int       `json:"dynamic_easy_count" binding:"omitempty,gte=0,lte=500"`
	DynamicMediumCount   *int       `json:"dynamic_medium_count" binding:"omitempty,gte=0,lte=500"`
	DynamicHardCount     *int       `json:"dynamic_hard_count" binding:"omitempty,gte=0,lte=500"`
	IsShared             *bool      `json:"is_shared"`
}

type SetShareRequest struct {
	IsShared bool `json:"is_shared"`
}

type TeacherExamsListQuery struct {
	PaginationQuery
	Scope string `form:"scope" binding:"omitempty,oneof=mine department MINE DEPARTMENT"`
}

type QuestionDTO struct {
	Difficulty    string  `json:"difficulty" binding:"omitempty,oneof=easy medium hard EASY MEDIUM HARD"`
	QuestionType  string  `json:"question_type" binding:"omitempty,oneof=single multiple true_false short_answer SINGLE MULTIPLE TRUE_FALSE SHORT_ANSWER"`
	GroupKey      string  `json:"group_key" binding:"omitempty,max=64"`
	PassageText   string  `json:"passage_text" binding:"omitempty,max=8000"`
	Prompt        string  `json:"prompt" binding:"required,max=2000"`
	OptionA       string  `json:"option_a" binding:"omitempty,max=500"`
	OptionB       string  `json:"option_b" binding:"omitempty,max=500"`
	OptionC       string  `json:"option_c" binding:"omitempty,max=500"`
	OptionD       string  `json:"option_d" binding:"omitempty,max=500"`
	CorrectOption string  `json:"correct_option" binding:"required,question_choices"`
	Points        float64 `json:"points" binding:"omitempty,gte=0,lte=100"`
	Explanation   string  `json:"explanation" binding:"omitempty,max=2000"`
	MediaURL      string  `json:"media_url" binding:"omitempty,max=500"`
	MediaType     string  `json:"media_type" binding:"omitempty,oneof=image audio IMAGE AUDIO"`
}

type AddQuestionsRequest struct {
	Questions []QuestionDTO `json:"questions" binding:"required,min=1,max=500,dive"`
}

type QuestionBankItemDTO struct {
	Category      string  `json:"category" binding:"omitempty,max=120"`
	Difficulty    string  `json:"difficulty" binding:"omitempty,oneof=easy medium hard EASY MEDIUM HARD"`
	QuestionType  string  `json:"question_type" binding:"omitempty,oneof=single multiple true_false short_answer SINGLE MULTIPLE TRUE_FALSE SHORT_ANSWER"`
	GroupKey      string  `json:"group_key" binding:"omitempty,max=64"`
	PassageText   string  `json:"passage_text" binding:"omitempty,max=8000"`
	Prompt        string  `json:"prompt" binding:"required,max=2000"`
	OptionA       string  `json:"option_a" binding:"omitempty,max=500"`
	OptionB       string  `json:"option_b" binding:"omitempty,max=500"`
	OptionC       string  `json:"option_c" binding:"omitempty,max=500"`
	OptionD       string  `json:"option_d" binding:"omitempty,max=500"`
	CorrectOption string  `json:"correct_option" binding:"required,question_choices"`
	Points        float64 `json:"points" binding:"omitempty,gte=0,lte=100"`
	Explanation   string  `json:"explanation" binding:"omitempty,max=2000"`
	MediaURL      string  `json:"media_url" binding:"omitempty,max=500"`
	MediaType     string  `json:"media_type" binding:"omitempty,oneof=image audio IMAGE AUDIO"`
	IsShared      *bool   `json:"is_shared"`
}

type RandomDrawQuestionsRequest struct {
	Category                string `json:"category" binding:"omitempty,max=120"`
	EasyCount               int    `json:"easy_count" binding:"omitempty,gte=0,lte=200"`
	MediumCount             int    `json:"medium_count" binding:"omitempty,gte=0,lte=200"`
	HardCount               int    `json:"hard_count" binding:"omitempty,gte=0,lte=200"`
	IncludeDepartmentShared bool   `json:"include_department_shared"`
}

type RandomDrawShortages struct {
	Easy   int `json:"easy"`
	Medium int `json:"medium"`
	Hard   int `json:"hard"`
}

type RandomDrawQuestionsResponse struct {
	Message    string              `json:"message"`
	Questions  []models.Question   `json:"questions"`
	AddedCount int                 `json:"added_count"`
	Shortages  RandomDrawShortages `json:"shortages"`
}

type BulkCreateQuestionBankRequest struct {
	Questions []QuestionBankItemDTO `json:"questions" binding:"required,min=1,max=500,dive"`
}

type QuestionBankListQuery struct {
	PaginationQuery
	Query      string `form:"q" binding:"omitempty,max=100"`
	Category   string `form:"category" binding:"omitempty,max=120"`
	Difficulty string `form:"difficulty" binding:"omitempty,oneof=easy medium hard EASY MEDIUM HARD"`
	Scope      string `form:"scope" binding:"omitempty,oneof=mine department all MINE DEPARTMENT ALL"`
}

type TeacherQuestionsListQuery struct {
	PaginationQuery
	Query         string `form:"q" binding:"omitempty,max=100"`
	ExamID        *uint  `form:"exam_id" binding:"omitempty,gt=0"`
	ExcludeExamID *uint  `form:"exclude_exam_id" binding:"omitempty,gt=0"`
}

type CopyQuestionsRequest struct {
	QuestionIDs []uint `json:"question_ids" binding:"omitempty,max=500,dive,gt=0"`
	BankItemIDs []uint `json:"bank_item_ids" binding:"omitempty,max=500,dive,gt=0"`
}

type SaveExamQuestionsToBankRequest struct {
	QuestionIDs []uint `json:"question_ids" binding:"omitempty,max=500,dive,gt=0"`
	Category    string `json:"category" binding:"omitempty,max=120"`
	Difficulty  string `json:"difficulty" binding:"omitempty,oneof=easy medium hard EASY MEDIUM HARD"`
}

type TeacherReusableQuestionItem struct {
	ID            uint      `json:"id"`
	ExamID        uint      `json:"exam_id"`
	ExamCode      string    `json:"exam_code"`
	ExamTitle     string    `json:"exam_title"`
	ExamStatus    string    `json:"exam_status"`
	SortOrder     int       `json:"sort_order"`
	Difficulty    string    `json:"difficulty"`
	QuestionType  string    `json:"question_type"`
	GroupKey      string    `json:"group_key,omitempty"`
	PassageText   string    `json:"passage_text,omitempty"`
	Prompt        string    `json:"prompt"`
	OptionA       string    `json:"option_a"`
	OptionB       string    `json:"option_b"`
	OptionC       string    `json:"option_c"`
	OptionD       string    `json:"option_d"`
	CorrectOption string    `json:"correct_option"`
	Points        float64   `json:"points"`
	Explanation   string    `json:"explanation"`
	MediaURL      string    `json:"media_url"`
	MediaType     string    `json:"media_type"`
	CreatedAt     time.Time `json:"created_at"`
}

type TeacherQuestionsListResponse struct {
	Questions  []TeacherReusableQuestionItem `json:"questions"`
	Pagination PaginationMeta                `json:"pagination"`
}

type QuestionBankItemEnvelope struct {
	Message string                   `json:"message,omitempty"`
	Item    *models.QuestionBankItem `json:"item"`
}

type QuestionBankBulkResponse struct {
	Message string                    `json:"message"`
	Items   []models.QuestionBankItem `json:"items"`
	Count   int                       `json:"count"`
}

type QuestionBankListResponse struct {
	Items      []models.QuestionBankItem `json:"items"`
	Categories []string                  `json:"categories"`
	Department string                    `json:"department,omitempty"`
	Pagination PaginationMeta            `json:"pagination"`
}

type AnswerInputDTO struct {
	QuestionID   uint    `json:"question_id" binding:"required,gt=0"`
	ChosenOption *string `json:"chosen_option" binding:"omitempty,optional_answer"`
}

type SaveAnswersRequest struct {
	Answers      []AnswerInputDTO `json:"answers" binding:"omitempty,dive"`
	QuestionID   uint             `json:"question_id" binding:"omitempty,gt=0"`
	ChosenOption *string          `json:"chosen_option" binding:"omitempty,optional_answer"`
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
	FullName    string `json:"full_name" binding:"required,max=100"`
	Email       string `json:"email" binding:"required,max=255"`
	Password    string `json:"password" binding:"required,password"`
	StudentCode string `json:"student_code" binding:"omitempty,max=50"`
	Department  string `json:"department" binding:"omitempty,max=120"`
	Major       string `json:"major" binding:"omitempty,max=120"`
	Cohort      string `json:"cohort" binding:"omitempty,max=50"`
}

type UpdateStudentRequest struct {
	FullName    string  `json:"full_name" binding:"omitempty,max=100"`
	Email       string  `json:"email" binding:"omitempty,max=255"`
	Password    *string `json:"password" binding:"omitempty,optional_password"`
	StudentCode *string `json:"student_code" binding:"omitempty,max=50"`
	Department  *string `json:"department" binding:"omitempty,max=120"`
	Major       *string `json:"major" binding:"omitempty,max=120"`
	Cohort      *string `json:"cohort" binding:"omitempty,max=50"`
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
	ExamMode         string                 `json:"exam_mode"`
	ShuffleQuestions bool                   `json:"shuffle_questions"`
	ShuffleOptions   bool                   `json:"shuffle_options"`
	PartialCredit    bool                   `json:"partial_credit"`
	SavedAnswers     []models.AttemptAnswer `json:"saved_answers,omitempty"`
	AutoSubmitted    bool                   `json:"auto_submitted,omitempty"`
	Message          string                 `json:"message,omitempty"`
}

type ExamResultsStatistics struct {
	TotalStudents int     `json:"total_students"`
	AvgScore      float64 `json:"avg_score"`
	MaxScore      float64 `json:"max_score"`
	MinScore      float64 `json:"min_score"`
}

type ExamResultsStatsSummary struct {
	TotalAttempts int     `json:"total_attempts"`
	Completed     int     `json:"completed"`
	AverageScore  float64 `json:"average_score"`
	HighestScore  float64 `json:"highest_score"`
	LowestScore   float64 `json:"lowest_score"`
}

type ExamResultItem struct {
	AttemptID      uint       `json:"attempt_id"`
	UserID         uint       `json:"user_id"`
	StudentID      uint       `json:"student_id"`
	FullName       string     `json:"full_name"`
	StudentName    string     `json:"student_name"`
	StudentCode    string     `json:"student_code,omitempty"`
	Email          string     `json:"email"`
	StudentEmail   string     `json:"student_email"`
	Status         string     `json:"status"`
	Score          float64    `json:"score"`
	TeacherNote    string     `json:"teacher_note"`
	ViolationCount int        `json:"violation_count"`
	ExtraMinutes   int        `json:"extra_minutes"`
	CorrectCount   int        `json:"correct_count"`
	WrongCount     int        `json:"wrong_count"`
	StartedAt      time.Time  `json:"started_at"`
	SubmittedAt    *time.Time `json:"submitted_at"`
}

type QuestionAnalyticsItem struct {
	QuestionID      uint           `json:"question_id"`
	SortOrder       int            `json:"sort_order"`
	QuestionType    string         `json:"question_type"`
	Prompt          string         `json:"prompt"`
	CorrectOption   string         `json:"correct_option"`
	Points          float64        `json:"points"`
	TotalAttempts   int            `json:"total_attempts"`
	CorrectCount    int            `json:"correct_count"`
	WrongCount      int            `json:"wrong_count"`
	UnansweredCount int            `json:"unanswered_count"`
	CorrectRate     float64        `json:"correct_rate"`
	OptionCounts    map[string]int `json:"option_counts"`
	NeedsReview     bool           `json:"needs_review"`
}

type ExamResultsResponse struct {
	Exam              *models.Exam            `json:"exam"`
	TotalPoints       float64                 `json:"total_points"`
	Statistics        ExamResultsStatistics   `json:"statistics"`
	Stats             ExamResultsStatsSummary `json:"stats"`
	Results           []ExamResultItem        `json:"results"`
	QuestionAnalytics []QuestionAnalyticsItem `json:"question_analytics"`
}

type TeacherAttemptStudentSummary struct {
	ID          uint   `json:"id"`
	FullName    string `json:"full_name"`
	Email       string `json:"email"`
	StudentCode string `json:"student_code,omitempty"`
}

type TeacherAttemptDetailResponse struct {
	Attempt     *models.ExamAttempt          `json:"attempt"`
	Student     TeacherAttemptStudentSummary `json:"student"`
	Exam        *models.Exam                 `json:"exam"`
	TotalPoints float64                      `json:"total_points"`
	Answers     []ExamResultAnswerDetail     `json:"answers"`
}

type StudentListItem struct {
	ID          uint      `json:"id"`
	FullName    string    `json:"full_name"`
	Email       string    `json:"email"`
	StudentCode string    `json:"student_code"`
	Department  string    `json:"department"`
	Major       string    `json:"major"`
	Cohort      string    `json:"cohort"`
	AvatarURL   string    `json:"avatar_url"`
	ExamsTaken  int       `json:"exams_taken"`
	CreatedAt   time.Time `json:"created_at"`
}

type AvailableExamItem struct {
	ID                   uint                `json:"id"`
	ExamCode             string              `json:"exam_code"`
	Title                string              `json:"title"`
	Description          string              `json:"description"`
	Duration             int                 `json:"duration"`
	StartTime            time.Time           `json:"start_time"`
	EndTime              time.Time           `json:"end_time"`
	ExamMode             string              `json:"exam_mode"`
	MaxAttempts          int                 `json:"max_attempts"`
	ShuffleOptions       bool                `json:"shuffle_options"`
	PartialCredit        bool                `json:"partial_credit"`
	DynamicQuestionCount int                 `json:"dynamic_question_count,omitempty"`
	DynamicEasyCount     int                 `json:"dynamic_easy_count,omitempty"`
	DynamicMediumCount   int                 `json:"dynamic_medium_count,omitempty"`
	DynamicHardCount     int                 `json:"dynamic_hard_count,omitempty"`
	RequiresPassword     bool                `json:"requires_password"`
	ClassroomID          *uint               `json:"classroom_id,omitempty"`
	ClassroomName        string              `json:"classroom_name,omitempty"`
	ClassroomCode        string              `json:"classroom_code,omitempty"`
	QuestionCount        int64               `json:"question_count"`
	TotalPoints          float64             `json:"total_points"`
	ExamStatus           string              `json:"exam_status"`
	AttemptStatus        string              `json:"attempt_status"`
	AttemptID            *uint               `json:"attempt_id,omitempty"`
	AttemptsUsed         int                 `json:"attempts_used,omitempty"`
	CanRetake            bool                `json:"can_retake,omitempty"`
	Score                *float64            `json:"score,omitempty"`
	Attempt              *models.ExamAttempt `json:"attempt,omitempty"`
}

type LookupExamResponse struct {
	Exam          *models.Exam        `json:"exam"`
	QuestionCount int64               `json:"question_count"`
	TotalPoints   float64             `json:"total_points"`
	ExamStatus    string              `json:"exam_status"`
	AttemptStatus string              `json:"attempt_status"`
	AttemptID     *uint               `json:"attempt_id,omitempty"`
	Score         *float64            `json:"score,omitempty"`
	Attempt       *models.ExamAttempt `json:"attempt,omitempty"`
}

type ViolationResponse struct {
	Message        string             `json:"message"`
	ViolationCount int                `json:"violation_count"`
	AutoSubmitted  bool               `json:"auto_submitted"`
	Attempt        models.ExamAttempt `json:"attempt"`
	MaxViolations  int                `json:"max_violations"`
}

type ExamResultAnswerDetail struct {
	QuestionID    uint     `json:"question_id"`
	Difficulty    string   `json:"difficulty,omitempty"`
	QuestionType  string   `json:"question_type"`
	GroupKey      string   `json:"group_key,omitempty"`
	PassageText   string   `json:"passage_text,omitempty"`
	Prompt        string   `json:"prompt"`
	OptionA       string   `json:"option_a"`
	OptionB       string   `json:"option_b"`
	OptionC       string   `json:"option_c"`
	OptionD       string   `json:"option_d"`
	CorrectOption *string  `json:"correct_option,omitempty"`
	ChosenOption  *string  `json:"chosen_option"`
	IsCorrect     *bool    `json:"is_correct,omitempty"`
	PointsAwarded *float64 `json:"points_awarded,omitempty"`
	Points        float64  `json:"points"`
	Explanation   *string  `json:"explanation,omitempty"`
	MediaURL      string   `json:"media_url,omitempty"`
	MediaType     string   `json:"media_type,omitempty"`
}

type StudentExamResultResponse struct {
	Attempt            *models.ExamAttempt      `json:"attempt"`
	Exam               *models.Exam             `json:"exam"`
	ShowCorrectAnswers bool                     `json:"show_correct_answers"`
	Answers            []ExamResultAnswerDetail `json:"answers"`
}

type StudentAttemptListItem struct {
	ID             uint       `json:"id"`
	ExamID         uint       `json:"exam_id"`
	UserID         uint       `json:"user_id"`
	Status         string     `json:"status"`
	Score          float64    `json:"score"`
	TotalPoints    float64    `json:"total_points"`
	TeacherNote    string     `json:"teacher_note"`
	ViolationCount int        `json:"violation_count"`
	CorrectCount   int        `json:"correct_count"`
	WrongCount     int        `json:"wrong_count"`
	StartedAt      time.Time  `json:"started_at"`
	LastSavedAt    *time.Time `json:"last_saved_at"`
	SubmittedAt    *time.Time `json:"submitted_at"`
	ExamTitle      string     `json:"exam_title"`
	ExamCode       string     `json:"exam_code"`
	ExamDuration   int        `json:"exam_duration"`
}

type ExamScheduleItem struct {
	ID               uint      `json:"id"`
	ExamCode         string    `json:"exam_code"`
	Title            string    `json:"title"`
	Description      string    `json:"description"`
	Duration         int       `json:"duration"`
	StartTime        time.Time `json:"start_time"`
	EndTime          time.Time `json:"end_time"`
	Status           string    `json:"status"`
	RequiresPassword bool      `json:"requires_password"`
	ClassroomID      *uint     `json:"classroom_id"`
	ClassroomName    string    `json:"classroom_name"`
	ClassroomCode    string    `json:"classroom_code"`
	TeacherID        uint      `json:"teacher_id"`
	TeacherName      string    `json:"teacher_name"`
	QuestionCount    int64     `json:"question_count"`
	TotalPoints      float64   `json:"total_points"`
	CountdownSeconds int64     `json:"countdown_seconds"`
	TimeStatus       string    `json:"time_status"`
	TotalAttempts    *int64    `json:"total_attempts,omitempty"`
	AttemptID        *uint     `json:"attempt_id,omitempty"`
	AttemptStatus    string    `json:"attempt_status,omitempty"`
	Score            *float64  `json:"score,omitempty"`
}

type ExamScheduleSummary struct {
	OngoingCount  int `json:"ongoing_count"`
	UpcomingCount int `json:"upcoming_count"`
	PastCount     int `json:"past_count"`
	Total         int `json:"total"`
}

type ExtendAttemptTimeRequest struct {
	ExtraMinutes int    `json:"extra_minutes" binding:"required,min=1,max=120"`
	Reason       string `json:"reason" binding:"omitempty,max=300"`
}

type ForceSubmitAttemptRequest struct {
	Reason string `json:"reason" binding:"omitempty,max=300"`
}

type ExtendAttemptTimeResponse struct {
	Message          string    `json:"message"`
	AttemptID        uint      `json:"attempt_id"`
	ExtraMinutes     int       `json:"extra_minutes"`
	Deadline         time.Time `json:"deadline"`
	RemainingSeconds int64     `json:"remaining_seconds"`
}

type LiveMonitorSummary struct {
	TotalAttempts     int `json:"total_attempts"`
	InProgress        int `json:"in_progress"`
	Completed         int `json:"completed"`
	FlaggedViolations int `json:"flagged_violations"`
}

type LiveMonitorAttemptItem struct {
	AttemptID        uint       `json:"attempt_id"`
	StudentID        uint       `json:"student_id"`
	FullName         string     `json:"full_name"`
	Email            string     `json:"email"`
	StudentCode      string     `json:"student_code,omitempty"`
	AvatarURL        string     `json:"avatar_url,omitempty"`
	Status           string     `json:"status"`
	AnsweredCount    int        `json:"answered_count"`
	TotalQuestions   int        `json:"total_questions"`
	ViolationCount   int        `json:"violation_count"`
	ExtraMinutes     int        `json:"extra_minutes"`
	RemainingSeconds int64      `json:"remaining_seconds"`
	Deadline         time.Time  `json:"deadline"`
	StartedAt        time.Time  `json:"started_at"`
	LastSavedAt      *time.Time `json:"last_saved_at"`
	SubmittedAt      *time.Time `json:"submitted_at"`
	Score            float64    `json:"score"`
	TeacherNote      string     `json:"teacher_note,omitempty"`
}

type ExamLiveMonitorResponse struct {
	ServerTime     time.Time                `json:"server_time"`
	ExamID         uint                     `json:"exam_id"`
	ExamCode       string                   `json:"exam_code"`
	ExamTitle      string                   `json:"exam_title"`
	Duration       int                      `json:"duration"`
	StartTime      time.Time                `json:"start_time"`
	EndTime        time.Time                `json:"end_time"`
	TotalQuestions int                      `json:"total_questions"`
	Summary        LiveMonitorSummary       `json:"summary"`
	Attempts       []LiveMonitorAttemptItem `json:"attempts"`
}

type StudentAttemptStatusResponse struct {
	AttemptID        uint       `json:"attempt_id"`
	Status           string     `json:"status"`
	ExtraMinutes     int        `json:"extra_minutes"`
	RemainingSeconds int64      `json:"remaining_seconds"`
	Deadline         time.Time  `json:"deadline"`
	ViolationCount   int        `json:"violation_count"`
	Score            float64    `json:"score"`
	SubmittedAt      *time.Time `json:"submitted_at"`
	TeacherNote      string     `json:"teacher_note,omitempty"`
}

type ResetStudentPasswordResponse struct {
	Message           string `json:"message"`
	StudentID         uint   `json:"student_id"`
	FullName          string `json:"full_name"`
	Email             string `json:"email"`
	TemporaryPassword string `json:"temporary_password"`
}

type ExamScheduleResponse struct {
	Role     string              `json:"role"`
	Ongoing  []ExamScheduleItem  `json:"ongoing"`
	Upcoming []ExamScheduleItem  `json:"upcoming"`
	Past     []ExamScheduleItem  `json:"past"`
	Summary  ExamScheduleSummary `json:"summary"`
}
