package models

import (
	"math"
	"math/rand"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"exam-system-mvp/utils"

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

	QuestionTypeSingle      = "single"
	QuestionTypeMultiple    = "multiple"
	QuestionTypeTrueFalse   = "true_false"
	QuestionTypeShortAnswer = "short_answer"

	MediaTypeImage = "image"
	MediaTypeAudio = "audio"

	ExamModeOfficial = "official"
	ExamModePractice = "practice"
)

// NormalizeExamMode returns canonical exam mode ('official' | 'practice').
func NormalizeExamMode(raw string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", ExamModeOfficial:
		return ExamModeOfficial, true
	case ExamModePractice:
		return ExamModePractice, true
	default:
		return "", false
	}
}

// SafeExamMode returns a valid canonical exam mode, defaulting unknown/empty to 'official'.
func SafeExamMode(raw string) string {
	if norm, ok := NormalizeExamMode(raw); ok {
		return norm
	}
	return ExamModeOfficial
}

// DeterministicOptionOrder returns a deterministic permutation of ["A","B","C","D"] for a
// specific (attemptID, questionID) pair when shuffle is enabled on single/multiple questions.
// True/False and Short Answer questions are never option-shuffled.
func DeterministicOptionOrder(attemptID, questionID uint, qType string, shuffle bool) []string {
	safeType := SafeQuestionType(qType)
	if !shuffle || safeType == QuestionTypeTrueFalse || safeType == QuestionTypeShortAnswer || attemptID == 0 || questionID == 0 {
		return nil
	}
	order := []string{"A", "B", "C", "D"}
	seed := int64(attemptID)*1000003 ^ int64(questionID)*9176 ^ 0x5f3759df
	r := rand.New(rand.NewSource(seed))
	r.Shuffle(len(order), func(i, j int) {
		order[i], order[j] = order[j], order[i]
	})
	return order
}

// FormatAssignedQuestionIDs serializes an ordered slice of question IDs as comma-separated text.
func FormatAssignedQuestionIDs(ids []uint) string {
	if len(ids) == 0 {
		return ""
	}
	parts := make([]string, 0, len(ids))
	for _, id := range ids {
		if id > 0 {
			parts = append(parts, strconv.FormatUint(uint64(id), 10))
		}
	}
	return strings.Join(parts, ",")
}

// ParseAssignedQuestionIDs parses comma-separated question IDs stored on ExamAttempt.
func ParseAssignedQuestionIDs(raw string) []uint {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil
	}
	parts := strings.Split(trimmed, ",")
	out := make([]uint, 0, len(parts))
	seen := make(map[uint]struct{}, len(parts))
	for _, p := range parts {
		v, err := strconv.ParseUint(strings.TrimSpace(p), 10, 64)
		if err != nil || v == 0 {
			continue
		}
		uid := uint(v)
		if _, dup := seen[uid]; dup {
			continue
		}
		seen[uid] = struct{}{}
		out = append(out, uid)
	}
	return out
}

// NormalizeQuestionType returns canonical question type ('single' | 'multiple' | 'true_false' | 'short_answer').
func NormalizeQuestionType(raw string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "", QuestionTypeSingle:
		return QuestionTypeSingle, true
	case QuestionTypeMultiple:
		return QuestionTypeMultiple, true
	case QuestionTypeTrueFalse:
		return QuestionTypeTrueFalse, true
	case QuestionTypeShortAnswer, "short", "fill_in_blank":
		return QuestionTypeShortAnswer, true
	default:
		return "", false
	}
}

// NormalizeDifficultyLevel normalizes difficulty to easy | medium | hard (default medium).
func NormalizeDifficultyLevel(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case DifficultyEasy:
		return DifficultyEasy
	case DifficultyHard:
		return DifficultyHard
	default:
		return DifficultyMedium
	}
}

// NormalizeShortAnswer trims and collapses repeated whitespace (capped at 500 runes).
func NormalizeShortAnswer(raw string) string {
	s := strings.Join(strings.Fields(strings.TrimSpace(raw)), " ")
	if utf8.RuneCountInString(s) > 500 {
		return utils.TruncateRunes(s, 500)
	}
	return s
}

// ParseShortAnswerAccepted extracts canonical accepted answers separated by '|' or '||'.
func ParseShortAnswerAccepted(spec string) []string {
	parts := strings.Split(spec, "|")
	out := make([]string, 0, len(parts))
	seen := make(map[string]struct{}, len(parts))
	for _, p := range parts {
		norm := NormalizeShortAnswer(p)
		if norm == "" {
			continue
		}
		low := strings.ToLower(norm)
		if _, dup := seen[low]; dup {
			continue
		}
		seen[low] = struct{}{}
		out = append(out, norm)
	}
	return out
}

// GradeShortAnswer evaluates whether chosenRaw matches any '|'-separated accepted answer (case/whitespace insensitive).
func GradeShortAnswer(chosenRaw, correctSpec string) bool {
	chosen := NormalizeShortAnswer(chosenRaw)
	if chosen == "" {
		return false
	}
	for _, candidate := range ParseShortAnswerAccepted(correctSpec) {
		if strings.EqualFold(chosen, candidate) {
			return true
		}
	}
	return false
}

// ScoreQuestionAttempt grades a student's answer for any question type, optionally applying
// balanced partial credit for multi-select questions: max(0, (hits - falsePositives) / |correct|).
func ScoreQuestionAttempt(q Question, chosenRaw string, partialCredit bool) (isCorrect bool, pointsAwarded float64) {
	qType := SafeQuestionType(q.QuestionType)
	if qType == QuestionTypeShortAnswer {
		if GradeShortAnswer(chosenRaw, q.CorrectOption) {
			return true, q.Points
		}
		return false, 0
	}

	normChosen, okChosen := NormalizeOptionSelection(qType, chosenRaw)
	normCorrect, okCorrect := NormalizeOptionSelection(qType, q.CorrectOption)
	if !okChosen || !okCorrect {
		if strings.EqualFold(strings.TrimSpace(chosenRaw), strings.TrimSpace(q.CorrectOption)) {
			return true, q.Points
		}
		return false, 0
	}

	if normChosen == normCorrect {
		return true, q.Points
	}

	if partialCredit && qType == QuestionTypeMultiple {
		correctTokens := strings.Split(normCorrect, ",")
		chosenTokens := strings.Split(normChosen, ",")
		if len(correctTokens) == 0 {
			return false, 0
		}
		correctSet := make(map[string]struct{}, len(correctTokens))
		for _, tok := range correctTokens {
			correctSet[tok] = struct{}{}
		}
		hits := 0
		falsePos := 0
		for _, tok := range chosenTokens {
			if _, ok := correctSet[tok]; ok {
				hits++
			} else {
				falsePos++
			}
		}
		ratio := float64(hits-falsePos) / float64(len(correctTokens))
		if ratio <= 0 {
			return false, 0
		}
		if ratio > 1 {
			ratio = 1
		}
		pts := math.Round(ratio*q.Points*100) / 100
		return false, pts
	}

	return false, 0
}

// SafeQuestionType returns a valid canonical question type, defaulting unknown/empty to 'single'.
func SafeQuestionType(raw string) string {
	if norm, ok := NormalizeQuestionType(raw); ok {
		return norm
	}
	return QuestionTypeSingle
}

// IsSafeStoredFilename validates a generated flat filename (<hex>.<ext>) with no path separators.
func IsSafeStoredFilename(name string) bool {
	if name == "" || len(name) > 120 {
		return false
	}
	if strings.Contains(name, "..") || strings.ContainsAny(name, `/\`) {
		return false
	}
	for _, r := range name {
		ok := (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '.' || r == '-' || r == '_'
		if !ok {
			return false
		}
	}
	return strings.Contains(name, ".")
}

// CanonicalizeChoiceInput normalizes an option string ("A", "c, a", "") into a sorted,
// deduplicated comma-separated subset of {A, B, C, D}. Empty input returns ("", true).
func CanonicalizeChoiceInput(raw string) (string, bool) {
	s := strings.TrimSpace(raw)
	if s == "" {
		return "", true
	}
	parts := strings.FieldsFunc(s, func(r rune) bool {
		return r == ',' || r == ';' || r == ' ' || r == '\t'
	})
	if len(parts) == 0 {
		return "", true
	}
	seen := [4]bool{}
	for _, p := range parts {
		switch strings.ToUpper(strings.TrimSpace(p)) {
		case "A":
			seen[0] = true
		case "B":
			seen[1] = true
		case "C":
			seen[2] = true
		case "D":
			seen[3] = true
		default:
			return "", false
		}
	}
	labels := [4]string{"A", "B", "C", "D"}
	out := make([]string, 0, 4)
	for i, ok := range seen {
		if ok {
			out = append(out, labels[i])
		}
	}
	if len(out) == 0 {
		return "", false
	}
	return strings.Join(out, ","), true
}

// NormalizeOptionSelection validates and canonicalizes a non-empty option selection
// according to questionType ('single', 'multiple', or 'true_false').
func NormalizeOptionSelection(qType, raw string) (string, bool) {
	normType, ok := NormalizeQuestionType(qType)
	if !ok {
		return "", false
	}
	canon, ok := CanonicalizeChoiceInput(raw)
	if !ok || canon == "" {
		return "", false
	}
	tokens := strings.Split(canon, ",")
	switch normType {
	case QuestionTypeSingle:
		if len(tokens) != 1 {
			return "", false
		}
		return canon, true
	case QuestionTypeTrueFalse:
		if len(tokens) != 1 || (tokens[0] != "A" && tokens[0] != "B") {
			return "", false
		}
		return canon, true
	case QuestionTypeMultiple:
		return canon, true
	case QuestionTypeShortAnswer:
		norm := NormalizeShortAnswer(raw)
		if norm == "" {
			return "", false
		}
		return norm, true
	default:
		return "", false
	}
}

// NormalizeOptionSelection validates and canonicalizes a non-empty option selection
// or short answer according to questionType.
func NormalizeAnswerInput(qType, raw string) (string, bool) {
	normType, ok := NormalizeQuestionType(qType)
	if !ok {
		return "", false
	}
	if normType == QuestionTypeShortAnswer {
		norm := NormalizeShortAnswer(raw)
		if norm == "" {
			return "", false
		}
		return norm, true
	}
	return NormalizeOptionSelection(qType, raw)
}

// ValidateMediaFields validates optional media_url and media_type pairs for questions.
func ValidateMediaFields(rawURL, rawType string) (string, string, bool) {
	u := strings.TrimSpace(rawURL)
	t := strings.ToLower(strings.TrimSpace(rawType))
	if u == "" {
		return "", "", true
	}
	if len(u) > 500 || strings.Contains(u, "..") || strings.ContainsAny(u, " \t\r\n") {
		return "", "", false
	}
	lower := strings.ToLower(u)
	validScheme := strings.HasPrefix(lower, "/api/media/") ||
		strings.HasPrefix(lower, "/brand/") ||
		strings.HasPrefix(lower, "http://") ||
		strings.HasPrefix(lower, "https://")
	if !validScheme {
		return "", "", false
	}
	if t == "" {
		switch {
		case strings.HasSuffix(lower, ".mp3") || strings.HasSuffix(lower, ".wav") ||
			strings.HasSuffix(lower, ".ogg") || strings.HasSuffix(lower, ".m4a"):
			t = MediaTypeAudio
		default:
			t = MediaTypeImage
		}
	}
	if t != MediaTypeImage && t != MediaTypeAudio {
		return "", "", false
	}
	return u, t, true
}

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
	MustChangePassword bool           `gorm:"not null;default:false" json:"must_change_password"`
	AuthProvider       string         `gorm:"size:32;default:'local'" json:"auth_provider,omitempty"`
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
	Status               string         `gorm:"not null;default:'draft';size:20" json:"status"`
	ExamMode             string         `gorm:"not null;default:'official';size:20;index" json:"exam_mode"`
	MaxAttempts          int            `gorm:"not null;default:1" json:"max_attempts"`
	ShuffleQuestions     bool           `gorm:"not null;default:true" json:"shuffle_questions"`
	ShuffleOptions       bool           `gorm:"not null;default:false" json:"shuffle_options"`
	PartialCredit        bool           `gorm:"not null;default:false" json:"partial_credit"`
	DynamicQuestionCount int            `gorm:"not null;default:0" json:"dynamic_question_count"`
	DynamicEasyCount     int            `gorm:"not null;default:0" json:"dynamic_easy_count"`
	DynamicMediumCount   int            `gorm:"not null;default:0" json:"dynamic_medium_count"`
	DynamicHardCount     int            `gorm:"not null;default:0" json:"dynamic_hard_count"`
	IsShared             bool           `gorm:"not null;default:false;index" json:"is_shared"`
	AccessPassword   string         `gorm:"size:100;default:''" json:"-"`
	RequiresPassword bool           `gorm:"-" json:"requires_password"`
	RoomPassword     string         `gorm:"-" json:"access_password,omitempty"`
	AttemptCount     int64          `gorm:"-" json:"attempt_count"`
	QuestionCount    int64          `gorm:"-" json:"question_count,omitempty"`
	OwnerName        string         `gorm:"-" json:"owner_name,omitempty"`
	OwnerDepartment  string         `gorm:"-" json:"owner_department,omitempty"`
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

// AttemptDeadline returns the earlier of (startedAt + durationMinutes) and the exam's hard endTime.
func AttemptDeadline(startedAt time.Time, durationMinutes int, endTime time.Time) time.Time {
	durationDeadline := startedAt.Add(time.Duration(durationMinutes) * time.Minute)
	if durationDeadline.Before(endTime) {
		return durationDeadline
	}
	return endTime
}

// AttemptDeadlineWithExtra returns the effective attempt deadline including any teacher-granted
// extra minutes. When extraMinutes <= 0 it behaves identically to AttemptDeadline; when positive,
// extra minutes extend past the base deadline (even near exam.EndTime) to rescue affected students.
func AttemptDeadlineWithExtra(startedAt time.Time, durationMinutes, extraMinutes int, endTime time.Time) time.Time {
	base := AttemptDeadline(startedAt, durationMinutes, endTime)
	if extraMinutes <= 0 {
		return base
	}
	return base.Add(time.Duration(extraMinutes) * time.Minute)
}

type Question struct {
	ID            uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	ExamID        uint      `gorm:"not null;index" json:"exam_id"`
	SortOrder     int       `gorm:"not null;default:0" json:"sort_order"`
	Difficulty    string    `gorm:"size:20;not null;default:'medium';index" json:"difficulty"`
	QuestionType  string    `gorm:"not null;default:'single';size:20" json:"question_type"`
	GroupKey      string    `gorm:"size:64;default:'';index" json:"group_key,omitempty"`
	PassageText   string    `gorm:"type:text;default:''" json:"passage_text,omitempty"`
	Prompt        string    `gorm:"not null;type:text" json:"prompt"`
	OptionA       string    `gorm:"not null;default:'';type:text" json:"option_a"`
	OptionB       string    `gorm:"not null;default:'';type:text" json:"option_b"`
	OptionC       string    `gorm:"not null;default:'';type:text" json:"option_c"`
	OptionD       string    `gorm:"not null;default:'';type:text" json:"option_d"`
	CorrectOption string    `gorm:"not null;type:text" json:"correct_option"`
	Explanation   string    `gorm:"type:text;default:''" json:"explanation"`
	MediaURL      string    `gorm:"size:500;default:''" json:"media_url"`
	MediaType     string    `gorm:"size:20;default:''" json:"media_type"`
	Points        float64   `gorm:"not null;default:1.0;type:decimal(5,2)" json:"points"`
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
}

type QuestionBankItem struct {
	ID              uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	TeacherID       uint      `gorm:"not null;index" json:"teacher_id"`
	Category        string    `gorm:"size:120;index;default:''" json:"category"`
	Difficulty      string    `gorm:"size:20;not null;default:'medium';index;check:chk_question_bank_difficulty,difficulty IN ('easy','medium','hard')" json:"difficulty"`
	QuestionType    string    `gorm:"not null;default:'single';size:20" json:"question_type"`
	GroupKey        string    `gorm:"size:64;default:'';index" json:"group_key,omitempty"`
	PassageText     string    `gorm:"type:text;default:''" json:"passage_text,omitempty"`
	Prompt          string    `gorm:"not null;type:text" json:"prompt"`
	OptionA         string    `gorm:"not null;default:'';type:text" json:"option_a"`
	OptionB         string    `gorm:"not null;default:'';type:text" json:"option_b"`
	OptionC         string    `gorm:"not null;default:'';type:text" json:"option_c"`
	OptionD         string    `gorm:"not null;default:'';type:text" json:"option_d"`
	CorrectOption   string    `gorm:"not null;type:text" json:"correct_option"`
	Explanation     string    `gorm:"type:text;default:''" json:"explanation"`
	MediaURL        string    `gorm:"size:500;default:''" json:"media_url"`
	MediaType       string    `gorm:"size:20;default:''" json:"media_type"`
	Points          float64   `gorm:"not null;default:1.0;type:decimal(5,2)" json:"points"`
	IsShared        bool      `gorm:"not null;default:false;index" json:"is_shared"`
	OwnerName       string    `gorm:"-" json:"owner_name,omitempty"`
	OwnerDepartment string    `gorm:"-" json:"owner_department,omitempty"`
	CreatedAt       time.Time `json:"created_at"`
	UpdatedAt       time.Time `json:"updated_at"`

	Teacher User `gorm:"foreignKey:TeacherID" json:"-"`
}

type QuestionSafe struct {
	ID           uint     `json:"id"`
	ExamID       uint     `json:"exam_id"`
	SortOrder    int      `json:"sort_order"`
	Difficulty   string   `json:"difficulty,omitempty"`
	QuestionType string   `json:"question_type"`
	GroupKey     string   `json:"group_key,omitempty"`
	PassageText  string   `json:"passage_text,omitempty"`
	Prompt       string   `json:"prompt"`
	OptionA      string   `json:"option_a"`
	OptionB      string   `json:"option_b"`
	OptionC      string   `json:"option_c"`
	OptionD      string   `json:"option_d"`
	OptionOrder  []string `json:"option_order,omitempty"`
	MediaURL     string   `json:"media_url,omitempty"`
	MediaType    string   `json:"media_type,omitempty"`
	Points       float64  `json:"points"`
}

func ToQuestionSafe(q Question) QuestionSafe {
	qType := SafeQuestionType(q.QuestionType)
	return QuestionSafe{
		ID:           q.ID,
		ExamID:       q.ExamID,
		SortOrder:    q.SortOrder,
		Difficulty:   NormalizeDifficultyLevel(q.Difficulty),
		QuestionType: qType,
		GroupKey:     q.GroupKey,
		PassageText:  q.PassageText,
		Prompt:       q.Prompt,
		OptionA:      q.OptionA,
		OptionB:      q.OptionB,
		OptionC:      q.OptionC,
		OptionD:      q.OptionD,
		MediaURL:     q.MediaURL,
		MediaType:    q.MediaType,
		Points:       q.Points,
	}
}

type ExamAttempt struct {
	ID                  uint       `gorm:"primaryKey;autoIncrement" json:"id"`
	ExamID              uint       `gorm:"not null;index" json:"exam_id"`
	UserID              uint       `gorm:"not null;index" json:"user_id"`
	AttemptNumber       int        `gorm:"not null;default:1" json:"attempt_number"`
	AssignedQuestionIDs string     `gorm:"type:text;default:''" json:"-"`
	Status              string     `gorm:"not null;default:'in_progress';size:20;index" json:"status"`
	Score          float64    `gorm:"not null;default:0;type:decimal(8,2)" json:"score"`
	TeacherNote    string     `gorm:"type:text" json:"teacher_note"`
	ViolationCount int        `gorm:"not null;default:0" json:"violation_count"`
	ExtraMinutes   int        `gorm:"not null;default:0" json:"extra_minutes"`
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
	ChosenOption  *string   `gorm:"type:text" json:"chosen_option"`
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
	InviteToken        string         `gorm:"size:36;default:''" json:"invite_token"`
	Description        string         `gorm:"type:text" json:"description"`
	TeacherID          uint           `gorm:"not null;index" json:"teacher_id"`
	SemesterID         *uint          `gorm:"index" json:"semester_id,omitempty"`
	IsEnrollmentLocked bool           `gorm:"not null;default:false" json:"is_enrollment_locked"`
	RequireApproval    bool           `gorm:"not null;default:false" json:"require_approval"`
	IsArchived         bool           `gorm:"not null;default:false;index" json:"is_archived"`
	CreatedAt          time.Time      `json:"created_at"`
	UpdatedAt          time.Time      `json:"updated_at"`
	DeletedAt          gorm.DeletedAt `gorm:"index" json:"-"`

	Teacher       User                `gorm:"foreignKey:TeacherID" json:"teacher,omitempty"`
	Semester      *Semester           `gorm:"foreignKey:SemesterID" json:"semester,omitempty"`
	Members       []ClassroomMember   `gorm:"foreignKey:ClassroomID;constraint:OnDelete:CASCADE" json:"members,omitempty"`
	Exams         []Exam              `gorm:"foreignKey:ClassroomID" json:"exams,omitempty"`
	Announcements []ClassAnnouncement `gorm:"foreignKey:ClassroomID;constraint:OnDelete:CASCADE" json:"announcements,omitempty"`
}

// BeforeCreate guarantees every classroom receives a unique time-ordered RFC 9562 UUID v7 invite token.
func (c *Classroom) BeforeCreate(_ *gorm.DB) error {
	if strings.TrimSpace(c.InviteToken) == "" {
		c.InviteToken = utils.GenerateUUIDv7()
	}
	return nil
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
	ID                 uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	ClassroomID        uint      `gorm:"not null;index" json:"classroom_id"`
	TeacherID          uint      `gorm:"not null;index" json:"teacher_id"`
	Title              string    `gorm:"not null;size:255" json:"title"`
	Content            string    `gorm:"not null;type:text" json:"content"`
	AttachmentURL      string    `gorm:"size:500;default:''" json:"attachment_url"`
	AttachmentFilePath string    `gorm:"size:255;default:''" json:"-"`
	AttachmentFileName string    `gorm:"size:255;default:''" json:"attachment_file_name"`
	AttachmentFileSize int64     `gorm:"not null;default:0" json:"attachment_file_size"`
	IsPinned           bool      `gorm:"not null;default:false;index" json:"is_pinned"`
	CreatedAt          time.Time `json:"created_at"`
	UpdatedAt          time.Time `json:"updated_at"`

	Classroom Classroom `gorm:"foreignKey:ClassroomID" json:"-"`
	Teacher   User      `gorm:"foreignKey:TeacherID" json:"teacher,omitempty"`
}

// UploadedFile tracks server-side upload ownership to enforce authorization and prevent cross-teacher attachment hijacking.
type UploadedFile struct {
	StoredName   string    `gorm:"primaryKey;size:160" json:"stored_name"`
	OwnerID      uint      `gorm:"not null;index" json:"owner_id"`
	Purpose      string    `gorm:"not null;size:32;index" json:"purpose"` // "question_media" | "class_attachment"
	OriginalName string    `gorm:"size:255" json:"original_name"`
	Size         int64     `gorm:"not null;default:0" json:"size"`
	CreatedAt    time.Time `json:"created_at"`
}

// Department stores normalized university faculties/departments managed by Admins.
type Department struct {
	ID          uint      `gorm:"primaryKey;autoIncrement" json:"id"`
	Code        string    `gorm:"uniqueIndex;not null;size:32" json:"code"`
	Name        string    `gorm:"uniqueIndex;not null;size:255" json:"name"`
	Description string    `gorm:"type:text;default:''" json:"description"`
	IsActive    bool      `gorm:"not null;default:true;index" json:"is_active"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

// Semester stores academic terms so classrooms can be grouped and archived cleanly across semesters.
type Semester struct {
	ID         uint       `gorm:"primaryKey;autoIncrement" json:"id"`
	Code       string     `gorm:"uniqueIndex;not null;size:32" json:"code"`
	Name       string     `gorm:"not null;size:255" json:"name"`
	StartDate  *time.Time `json:"start_date,omitempty"`
	EndDate    *time.Time `json:"end_date,omitempty"`
	IsCurrent  bool       `gorm:"not null;default:false;index" json:"is_current"`
	IsArchived bool       `gorm:"not null;default:false;index" json:"is_archived"`
	CreatedAt  time.Time  `json:"created_at"`
	UpdatedAt  time.Time  `json:"updated_at"`
}

// PasswordResetToken stores hashed one-time verification codes for self-service forgot-password flows.
type PasswordResetToken struct {
	ID        uint       `gorm:"primaryKey;autoIncrement" json:"id"`
	UserID    uint       `gorm:"not null;index" json:"user_id"`
	CodeHash  string     `gorm:"not null;size:255" json:"-"`
	ExpiresAt time.Time  `gorm:"not null;index" json:"expires_at"`
	UsedAt    *time.Time `json:"used_at,omitempty"`
	CreatedAt time.Time  `json:"created_at"`

	User User `gorm:"foreignKey:UserID;constraint:OnDelete:CASCADE" json:"-"`
}

// RefreshToken stores SHA-256 hashed rotating refresh tokens bound to HttpOnly cookies and active sessions.
type RefreshToken struct {
	ID        uint       `gorm:"primaryKey;autoIncrement" json:"id"`
	UserID    uint       `gorm:"not null;index" json:"user_id"`
	TokenHash string     `gorm:"uniqueIndex;not null;size:128" json:"-"`
	SessionID string     `gorm:"not null;size:64;index" json:"-"`
	ExpiresAt time.Time  `gorm:"not null;index" json:"expires_at"`
	RevokedAt *time.Time `json:"revoked_at,omitempty"`
	ClientIP  string     `gorm:"size:64;default:''" json:"client_ip,omitempty"`
	UserAgent string     `gorm:"size:255;default:''" json:"user_agent,omitempty"`
	CreatedAt time.Time  `json:"created_at"`

	User User `gorm:"foreignKey:UserID;constraint:OnDelete:CASCADE" json:"-"`
}

// SchemaMigration tracks applied versioned SQL migrations in the schema_migrations ledger.
type SchemaMigration struct {
	Version   string    `gorm:"primaryKey;size:32" json:"version"`
	Name      string    `gorm:"not null;size:255" json:"name"`
	AppliedAt time.Time `gorm:"not null" json:"applied_at"`
}
